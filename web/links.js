import { $, api } from './common.js';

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

if (editable) {
  $('#add').addEventListener('click', () => openEditor());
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
