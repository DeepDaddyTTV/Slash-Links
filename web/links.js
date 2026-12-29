import { $, api } from './common.js';
import { opensToTheRight } from './menu.js';

const app = $('#app');
const short = app.dataset.short;
const editable = 'editable' in app.dataset;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let links = [];
let loaded = false;
let sort = { key: 'name', direction: 1 };
let editing = null;
let removing = null;

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function row(link) {
  const outside = { target: '_blank', rel: 'noopener noreferrer' };
  const name = element('th', { className: 'link-name', scope: 'row' }, link.name);
  const cells = [name,
    element('td', { className: 'link-shortcut' }, element('a', { href: `http://${short}/${link.alias}`, ...outside }, `${short}/${link.alias}`)),
    element('td', { className: 'link-target' }, element('a', { href: link.target, ...outside }, link.target))];
  if (editable) {
    const actions = element('td', { className: 'link-actions' });
    if (!link.fixed) {
      const edit = element('button', { type: 'button', className: 'edit', onclick: () => openEditor(link) }, 'Edit');
      const remove = element('button', { type: 'button', className: 'delete', onclick: () => openRemover(link) }, 'Delete');
      edit.setAttribute('aria-label', `Edit ${link.name}`);
      remove.setAttribute('aria-label', `Delete ${link.name}`);
      actions.append(edit, remove);
    }
    cells.push(actions);
  }
  const line = element('tr', { className: 'link-row' }, ...cells);
  line.dataset.alias = link.alias;
  return line;
}

function render() {
  let term = $('#search').value.trim().toLowerCase();
  if (term.startsWith(`${short}/`)) term = term.slice(short.length + 1);
  const shown = links.filter(link => [link.name, link.alias, link.target].some(text => text.toLowerCase().includes(term)))
    .sort((a, b) => sort.direction * collator.compare(a[sort.key], b[sort.key]) || collator.compare(a.alias, b.alias));
  $('#rows').replaceChildren(...shown.map(row));
  $('#count').textContent = !loaded ? '' : term ? `${shown.length} of ${links.length} links` : `${links.length} ${links.length === 1 ? 'link' : 'links'}`;
  $('#empty').hidden = !loaded || shown.length > 0;
  $('#empty').textContent = 'No links match that search.';
  for (const button of document.querySelectorAll('[data-sort]')) {
    button.closest('th').setAttribute('aria-sort', button.dataset.sort !== sort.key ? 'none' : sort.direction === 1 ? 'ascending' : 'descending');
  }
  document.dispatchEvent(new CustomEvent('slash-links:rendered', { detail: { links: shown } }));
}

async function load() {
  try {
    links = (await api('/api/links')).links;
    loaded = true;
    $('#message').hidden = true;
  } catch (error) {
    $('#message').textContent = `${error.message} Your links have not been changed.`;
    $('#message').hidden = false;
  }
  render();
}

function openEditor(link = null, alias = '') {
  editing = link;
  if ($('#added')) $('#added').hidden = true;
  $('#editor-title').textContent = link ? 'Edit link' : 'Add link';
  $('#name').value = link?.name ?? '';
  $('#alias').value = link?.alias ?? alias;
  $('#target').value = link?.target ?? '';
  $('#editor-error').textContent = '';
  $('#editor').showModal();
  $('#name').focus();
}

function openRemover(link) {
  removing = link;
  $('#remover-text').textContent = `${short}/${link.alias} will stop working. This cannot be undone.`;
  $('#remover-error').textContent = '';
  $('#remover').showModal();
}

function setUpFinder() {
  const add = $('#add');
  const menu = $('#add-menu');
  const finder = $('#finder');
  const device = $('#finder-device');
  const server = device?.defaultValue;
  const rows = new Map();
  let search = 0;
  let timer = 0;
  let running = false;
  let added = 0;

  const showMenu = open => {
    menu.hidden = !open;
    add.setAttribute('aria-expanded', open);
    if (open) menu.classList.toggle('menu-start', opensToTheRight(add.getBoundingClientRect().right, menu.offsetWidth));
  };
  add.addEventListener('click', () => { showMenu(menu.hidden); if (!menu.hidden) $('#add-typed').focus(); });
  document.addEventListener('click', event => { if (!event.target.closest('.menu-wrap')) showMenu(false); });
  $('.menu-wrap').addEventListener('focusout', event => { if (event.relatedTarget && !event.relatedTarget.closest('.menu-wrap')) showMenu(false); });
  $('.menu-wrap').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) { showMenu(false); add.focus(); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || menu.hidden) return;
    event.preventDefault();
    const items = [...menu.querySelectorAll('button')];
    items.at((items.indexOf(document.activeElement) + step) % items.length).focus();
  });
  $('#add-typed').addEventListener('click', () => { showMenu(false); openEditor(); });
  $('#add-found').addEventListener('click', () => { showMenu(false); clear(); if (device) device.value = server; ready(); finder.showModal(); });

  const chosen = () => [...rows.values()].filter(row => row.check.checked);
  function count() {
    const { length } = chosen();
    $('#finder-add').disabled = !length;
    $('#finder-add').textContent = !length ? 'Add links' : length === 1 ? 'Add 1 link' : `Add ${length} links`;
  }
  const words = app => element('span', { className: 'found-text' }, element('strong', {}, app.name || 'No name given'), element('span', { className: 'code' }, app.address));

  function addRow(app) {
    const check = element('input', { type: 'checkbox', className: 'found-check' });
    const text = words(app);
    const source = element('span', { className: 'found-source' }, app.source === 'proxy' ? 'Reverse proxy' : 'This device');
    const id = `found-${rows.size}`;
    const name = element('input', { id: `${id}-name`, value: app.name, maxLength: 120, autocomplete: 'off' });
    const alias = element('input', { id: `${id}-alias`, value: app.alias, maxLength: 50, autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
    const prefix = element('span', {}, `${short}/`);
    prefix.setAttribute('aria-hidden', 'true');
    const fields = element('div', { className: 'found-fields', hidden: true },
      element('div', { className: 'field' }, element('label', { htmlFor: name.id }, 'Name'), name),
      element('div', { className: 'field' }, element('label', { htmlFor: alias.id }, 'Shortcut'), element('div', { className: 'prefixed' }, prefix, alias)));
    const node = element('li', { className: 'found-app' }, element('label', { className: 'found-pick' }, check, text, source), fields);
    check.addEventListener('change', () => { fields.hidden = !check.checked; $('#finder-error').textContent = ''; count(); });
    rows.set(app.address, { app, node, check, text, name, alias });
    $('#found').append(node);
  }

  // The buttons and the field follow what the search is doing.
  function ready() {
    const wasStopping = $('#finder-searching').contains(document.activeElement);
    const wasSearching = $('#finder-form').contains(document.activeElement);
    if (device) { device.disabled = running; $('#finder-hint').hidden = device.value.trim() !== server; }
    $('#finder-search').disabled = running;
    $('#finder-search').classList.toggle('button-primary', !running && !rows.size);
    $('#finder-bar').hidden = !running;
    $('#finder-searching').hidden = !running;
    $('#finder-done').hidden = running;
    $('#finder-add').hidden = !rows.size;
    count();
    // A button that goes away would take the keyboard focus with it.
    if (running && wasSearching) $('#finder-stop').focus();
    if (!running && wasStopping) ($('#found input') ?? $('#finder-search')).focus();
  }

  function show(state) {
    running = state.running;
    const fresh = state.apps.filter(app => !app.existing);
    const saved = state.apps.filter(app => app.existing);
    for (const app of fresh) {
      const row = rows.get(app.address);
      if (!row) { addRow(app); continue; }
      // The page of an app can give a better name later in the search. Leave rows alone once they are ticked.
      if (row.check.checked || row.app.name === app.name) continue;
      row.app = app;
      row.name.value = app.name;
      const text = words(app);
      row.text.replaceWith(text);
      row.text = text;
    }
    $('#found').hidden = !rows.size;
    $('#found-saved').hidden = !saved.length;
    $('#saved-count').textContent = `${saved.length} ${rows.size ? 'more ' : ''}${saved.length === 1 ? 'is' : 'are'} already in your links.`;
    $('#saved-list').replaceChildren(...saved.map(app => element('li', { className: 'found-app' }, element('div', { className: 'found-pick' }, words(app), element('span', { className: 'code' }, `${short}/${app.existing}`)))));
    $('#finder-problems').hidden = !state.problems.length;
    if ($('#finder-problems').childElementCount !== state.problems.length) $('#finder-problems').replaceChildren(...state.problems.map(text => element('p', {}, text)));
    const total = state.apps.length;
    $('#finder-bar').value = state.total ? state.checked / state.total : 0;
    if (running) {
      const progress = state.total ? `Checked ${state.checked} of ${state.total} ports. ` : '';
      say(`${progress}${total ? `${total} ${total === 1 ? 'app' : 'apps'} found so far.` : 'Searching.'}`);
    } else if (rows.size) say('Tick the apps you want. You can change the name and shortcut before adding them.');
    else say(saved.length ? 'No new apps found.' : state.problems.length ? '' : 'No apps found.');
    $('#finder-close').textContent = running || rows.size ? 'Cancel' : 'Close';
    ready();
  }

  function say(text) {
    $('#finder-progress').hidden = !text;
    $('#finder-status').classList.toggle('muted', !running);
    if ($('#finder-status').textContent !== text) $('#finder-status').textContent = text;
  }

  function clear() {
    clearTimeout(timer);
    search++;
    rows.clear();
    added = 0;
    running = false;
    for (const id of ['found', 'saved-list', 'finder-problems']) $(`#${id}`).replaceChildren();
    for (const id of ['found', 'found-saved', 'saved-list', 'finder-problems']) $(`#${id}`).hidden = true;
    $('#finder-error').textContent = '';
    $('#finder-refused').textContent = '';
    $('#saved-show').textContent = 'Show them';
    $('#saved-show').setAttribute('aria-expanded', 'false');
    $('#finder-close').textContent = 'Cancel';
    say('');
  }

  // Each search has its own number, so a late answer to an old one is ignored.
  async function follow(number, method, body) {
    try {
      const state = await api('/api/discovery', { method, body });
      if (number !== search) return;
      show(state);
      if (state.running) timer = setTimeout(() => follow(number, 'GET'), 700);
    } catch (error) {
      if (number !== search) return;
      running = false;
      if (method === 'POST') { clear(); $('#finder-refused').textContent = error.message; }
      else { $('#finder-error').textContent = error.message; say(''); }
      ready();
      if (method === 'POST') (device ?? $('#finder-search')).focus();
    }
  }
  function begin() {
    clear();
    show({ running: true, checked: 0, total: 0, apps: [], problems: [] });
    follow(++search, 'POST', device ? { address: device.value.trim() } : {});
  }
  function stop() { clearTimeout(timer); follow(++search, 'DELETE'); }

  $('#finder-form').addEventListener('submit', event => { event.preventDefault(); if (!running) begin(); });
  device?.addEventListener('input', () => { $('#finder-refused').textContent = ''; $('#finder-hint').hidden = device.value.trim() !== server; });
  $('#finder-stop').addEventListener('click', stop);
  finder.addEventListener('close', () => { if (running) stop(); });
  $('#saved-show').addEventListener('click', event => {
    const list = $('#saved-list');
    list.hidden = !list.hidden;
    event.target.textContent = list.hidden ? 'Show them' : 'Hide them';
    event.target.setAttribute('aria-expanded', !list.hidden);
  });
  $('#finder-add').addEventListener('click', async () => {
    const picked = chosen();
    const before = added;
    $('#finder-add').disabled = true;
    $('#finder-error').textContent = '';
    try {
      for (const row of picked) {
        try { await api('/api/links', { method: 'POST', body: { name: row.name.value, alias: row.alias.value, target: row.app.address } }); }
        catch (error) { row.alias.focus(); throw new Error(`${row.name.value.trim() || row.app.address}: ${error.message}`); }
        // Links that were saved leave the list, so trying again never adds them twice.
        added++;
        row.node.remove();
        rows.delete(row.app.address);
      }
      finder.close();
      await load();
      $('#added').textContent = added === 1 ? '1 link added.' : `${added} links added.`;
      $('#added').hidden = false;
    } catch (error) {
      $('#finder-error').textContent = added ? `${added} added. ${error.message}` : error.message;
      count();
      if (added > before) await load();
    }
  });
}

if (editable) {
  $('#add-typed') ? setUpFinder() : $('#add').addEventListener('click', () => openEditor());
  $('#editor-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter ?? $('#editor-form [type=submit]');
    button.disabled = true;
    try {
      await api(editing ? `/api/links/${editing.alias}` : '/api/links', {
        method: editing ? 'PUT' : 'POST', body: { name: $('#name').value, alias: $('#alias').value, target: $('#target').value }
      });
      $('#editor').close();
      await load();
    } catch (error) { $('#editor-error').textContent = error.message; }
    finally { button.disabled = false; }
  });
  // People often paste the whole shortcut, and the field already shows the first part.
  $('#alias').addEventListener('input', event => {
    if (event.target.value.toLowerCase().startsWith(`${short}/`)) event.target.value = event.target.value.slice(short.length + 1);
  });
  $('#remove').addEventListener('click', async () => {
    $('#remove').disabled = true;
    try { await api(`/api/links/${removing.alias}`, { method: 'DELETE' }); $('#remover').close(); await load(); }
    catch (error) { $('#remover-error').textContent = error.message; }
    finally { $('#remove').disabled = false; }
  });
}

$('#search').addEventListener('input', render);
for (const button of document.querySelectorAll('[data-sort]')) {
  button.addEventListener('click', () => {
    const { sort: key } = button.dataset;
    sort = { key, direction: sort.key === key ? -sort.direction : 1 };
    render();
  });
}
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]') || event.target.closest?.('input,textarea,select')) return;
  event.preventDefault();
  $('#search').focus();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.querySelector('dialog[open]')) load(); });

await load();
const wanted = new URLSearchParams(location.search).get('create');
if (wanted) {
  history.replaceState(null, '', '/');
  if (editable && /^[a-z0-9-]{1,50}$/.test(wanted) && !links.some(link => link.alias === wanted)) {
    openEditor(null, wanted);
    $('#editor-title').textContent = `${short}/${wanted} does not exist yet`;
  }
}
