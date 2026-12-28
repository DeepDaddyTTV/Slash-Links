import { $, api } from './common.js';

const form = $('#login') ?? $('#setup');
form?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!$('#username')) return;
  const button = form.querySelector('[type=submit]');
  $('#error').textContent = '';
  if (form.id === 'setup' && $('#password').value !== $('#repeat').value) {
    $('#error').textContent = 'The two passwords are different.';
    return $('#repeat').focus();
  }
  button.disabled = true;
  try {
    const body = { username: $('#username').value, password: $('#password').value };
    if (form.id === 'login') body.remember = $('#remember').checked;
    await api(`/api/${form.id}`, { method: 'POST', body });
    location.assign(form.dataset.next || '/');
  } catch (error) {
    $('#error').textContent = error.message;
    button.disabled = false;
    $('#password').select();
  }
});
