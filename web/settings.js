import { $, api } from './common.js';

const root = $('#settings');
const inputs = [...root.querySelectorAll('[data-setting]:not(:disabled)')];

const read = input => {
  if (input.type !== 'checkbox') return input.value;
  const value = input.checked ? input.dataset.on : input.dataset.off;
  return value === 'true' ? true : value === 'false' ? false : value;
};
function collect() {
  const values = {};
  for (const input of inputs) if (input.type !== 'radio' || input.checked) values[input.dataset.setting] = read(input);
  return values;
}
const initial = collect();

function say(message, error = false) {
  $('#status').textContent = message;
  $('#status').className = error ? 'notice notice-error' : 'notice';
  $('#status').hidden = false;
  $('#status').scrollIntoView({ block: 'nearest' });
}
// Survives the reload that shows the new look.
if (sessionStorage.getItem('saved')) { sessionStorage.removeItem('saved'); say('Saved.'); }

$('#discard').addEventListener('click', () => location.reload());
$('#save').addEventListener('click', async () => {
  const values = collect();
  const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== initial[key]));
  if (changes.authMethod === 'external' && !confirm('Turn off this app\'s sign-in? Anyone who can reach it directly will have full access.')) return;
  if (changes.authRequired === 'disabled_for_local' && !confirm('Skip the sign-in for local devices? Every device on your local network will have full access.')) return;
  $('#save').disabled = true;
  try {
    if (Object.keys(changes).length) await api('/api/settings', { method: 'PUT', body: changes });
    if (codeChanged()) await api('/api/custom', { method: 'PUT', body: { css: $('#custom-css').value, js: $('#custom-js').value } });
    sessionStorage.setItem('saved', '1');
    location.reload();
  } catch (error) { say(error.message, true); $('#save').disabled = false; }
});
const code = () => $('#custom-css') && JSON.stringify([$('#custom-css').value, $('#custom-js').value]);
const initialCode = code();
const codeChanged = () => code() !== initialCode;

if (root.dataset.section === 'general') {
  let file = null;
  const review = $('#import-review');
  $('#import').addEventListener('click', () => $('#import-file').click());
  $('#import-cancel').addEventListener('click', () => { review.hidden = true; });
  $('#import-file').addEventListener('change', async event => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    try {
      try { file = JSON.parse(await chosen.text()); } catch { throw new Error('That file is not valid JSON.'); }
      const result = await api('/api/import', { method: 'POST', body: { data: file, mode: 'preview' } });
      const { added, existing, unchanged, invalid } = result;
      $('#import-summary').textContent = `${added} new, ${existing.length} already exist with a different name or address, ${unchanged} unchanged, ${invalid.length} cannot be imported.`;
      $('#import-problems').replaceChildren(...[...existing.map(alias => `${alias}: already exists`), ...invalid.map(item => `${item.alias}: ${item.reason}`)]
        .map(text => Object.assign(document.createElement('li'), { textContent: text })));
      root.querySelector('[data-import=skip]').disabled = !added;
      root.querySelector('[data-import=replace]').hidden = !existing.length;
      review.hidden = false;
      $('#status').hidden = true;
    } catch (error) { review.hidden = true; say(error.message, true); }
  });
  for (const button of root.querySelectorAll('[data-import]')) {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const mode = button.dataset.import;
        const { added, existing } = await api('/api/import', { method: 'POST', body: { data: file, mode } });
        review.hidden = true;
        say(`Imported ${added} new links${mode === 'replace' ? ` and replaced ${existing.length}` : ''}.`);
      } catch (error) { say(error.message, true); }
      finally { button.disabled = false; }
    });
  }
}

if (root.dataset.section === 'login') {
  const value = key => root.querySelector(`[data-setting=${key}]`).value.trim();
  const update = () => {
    $('#oauth').hidden = root.querySelector('[data-setting=authMethod]:checked').value !== 'oidc';
    $('#open-warning').hidden = Boolean(value('oidcAllowedGroups') || value('oidcAllowedEmails'));
  };
  root.addEventListener('input', update);
  update();
  $('#redirect-uri').addEventListener('focus', event => event.target.select());
  const failKey = error => { $('#key-error').textContent = error?.message ?? ''; };
  const showKey = state => { for (const name of ['none', 'new', 'saved']) if ($(`#key-${name}`)) $(`#key-${name}`).hidden = name !== state; };
  const createKey = async access => {
    failKey();
    try {
      const { key, ending, created } = await api('/api/key', { method: 'POST', body: { access } });
      $('#key-env').value = `SLASH_LINKS_URL=${$('#key-new').dataset.origin}\nSLASH_LINKS_API_KEY=${key}`;
      $('#key-ending').textContent = ending;
      $('#key-created').textContent = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(created));
      $('#key-access').textContent = access === 'admin' ? 'Links and settings' : 'Links';
      $('#key-copy').textContent = 'Copy';
      showKey('new');
      $('#key-copy').focus();
    } catch (error) { failKey(error); }
  };
  let confirmed;
  const askKey = (title, text, run) => {
    $('#key-confirm-title').textContent = `${title} the API key?`;
    $('#key-confirm-text').textContent = text;
    $('#key-confirm-yes').textContent = `${title} key`;
    confirmed = run;
    $('#key-confirm').showModal();
  };
  $('#key-confirm-yes')?.addEventListener('click', () => { $('#key-confirm').close(); confirmed(); });
  $('#key-create')?.addEventListener('click', () => createKey(root.querySelector('[name=key-access]:checked').value));
  $('#key-done')?.addEventListener('click', () => { $('#key-env').value = ''; showKey('saved'); });
  $('#key-copy')?.addEventListener('click', async () => {
    // Browsers only offer the clipboard on https pages, so select the text for the rest.
    try { await navigator.clipboard.writeText($('#key-env').value); $('#key-copy').textContent = 'Copied'; }
    catch { $('#key-env').select(); $('#key-copy').textContent = 'Selected. Copy it with your keyboard.'; }
  });
  $('#key-replace')?.addEventListener('click', () => askKey('Replace', 'The current key stops working right away. Programs that use it need the new one.',
    () => createKey($('#key-access').textContent === 'Links' ? 'links' : 'admin')));
  $('#key-remove')?.addEventListener('click', () => askKey('Remove', 'Programs that use it lose access right away. You can create a new key later.', async () => {
    failKey();
    try { await api('/api/key', { method: 'DELETE' }); if ($('#key-none')) showKey('none'); else location.reload(); } catch (error) { failKey(error); }
  }));
  $('#account')?.addEventListener('submit', async event => {
    event.preventDefault();
    const fail = message => { $('#account-error').textContent = message; };
    fail('');
    if ($('#account-new').value !== $('#account-repeat').value) return fail('The two new passwords are different.');
    try {
      await api('/api/account', { method: 'PUT', body: { username: $('#account-name').value, password: $('#account-new').value, currentPassword: $('#account-current')?.value } });
      sessionStorage.setItem('saved', '1');
      location.reload();
    } catch (error) { fail(error.message); }
  });
}

if (root.dataset.section === 'appearance') {
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const valid = text => /^#[0-9a-f]{6}$/i.test(text);
  const update = () => {
    const scheme = $('#scheme').value;
    const colors = {};
    for (const set of root.querySelectorAll('.scheme')) set.hidden = set.dataset.scheme !== scheme;
    const active = root.querySelector(`.scheme[data-scheme=${scheme}]`);
    for (const input of active.querySelectorAll('[data-color]')) {
      const color = valid(input.value.trim()) ? input.value.trim() : input.dataset.default;
      colors[input.dataset.color] = color;
      input.previousElementSibling.value = color.toLowerCase();
      $('#preview').style.setProperty(`--${input.dataset.color.toLowerCase()}`, color);
    }
    $('#preview').style.setProperty('--on-accent', luminance(colors.Accent) > 0.179 ? '#000000' : '#FFFFFF');
    $('#preview-name').textContent = $('#setting-appName').value;
    for (const swatch of active.querySelectorAll('[data-preset]')) swatch.setAttribute('aria-pressed', swatch.dataset.preset.toLowerCase() === colors.Accent.toLowerCase());
    const weak = [['Text', 'Panel'], ['Text', 'Background'], ['Accent', 'Panel']].filter(([a, b]) => contrast(colors[a], colors[b]) < 4.5).map(([a, b]) => `${a.toLowerCase()} on ${b.toLowerCase()}`);
    $('#contrast').hidden = !weak.length;
    $('#contrast').textContent = `Hard to read: ${weak.join(', ')}. Pick colors that differ more.`;
  };
  root.addEventListener('input', event => {
    if (event.target.type === 'color') event.target.nextElementSibling.value = event.target.value.toUpperCase();
    update();
  });
  for (const swatch of root.querySelectorAll('[data-preset]')) {
    swatch.addEventListener('click', () => {
      const input = swatch.closest('.scheme').querySelector('[data-color=Accent]');
      if (!input.disabled) { input.value = swatch.dataset.preset; update(); }
    });
  }
  update();
  const reloadLogo = () => { for (const image of document.querySelectorAll('img[src^="/logo"]')) image.src = `/logo?${Date.now()}`; };
  $('#logo-choose').addEventListener('click', () => $('#logo-file').click());
  $('#logo-file').addEventListener('change', async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try { await api('/api/logo', { method: 'PUT', body: file, headers: { 'content-type': file.type } }); reloadLogo(); say('Logo saved.'); }
    catch (error) { say(error.message, true); }
  });
  $('#logo-reset').addEventListener('click', async () => {
    try { await api('/api/logo', { method: 'DELETE' }); reloadLogo(); say('The default logo is back.'); }
    catch (error) { say(error.message, true); }
  });
}

if (root.dataset.section === 'discovery') {
  $('#test-proxy')?.addEventListener('click', async event => {
    const value = key => root.querySelector(`[data-setting=${key}]`).value;
    event.target.disabled = true;
    $('#test-result').textContent = 'Connecting.';
    try {
      const { names } = await api('/api/discovery/test', { method: 'POST', body: { url: value('discoveryProxyUrl'), username: value('discoveryProxyUsername'), password: value('discoveryProxyPassword') } });
      $('#test-result').textContent = `Connected. ${names} ${names === 1 ? 'name' : 'names'} found.`;
    } catch (error) { $('#test-result').textContent = error.message; }
    finally { event.target.disabled = false; }
  });
}
