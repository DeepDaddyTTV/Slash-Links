export const $ = selector => document.querySelector(selector);

export async function api(url, { method = 'GET', body, headers } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method, cache: 'no-store', headers: headers ?? (body === undefined ? {} : { 'content-type': 'application/json' }),
      body: body === undefined || headers ? body : JSON.stringify(body)
    });
  } catch { throw new Error('The server could not be reached. Check your connection and try again.'); }
  let data;
  try { data = await response.json(); } catch { throw new Error('The server sent an unexpected answer. Reload the page and try again.'); }
  if (response.status === 401 && !url.endsWith('/login')) location.assign(`/login?next=${encodeURIComponent(location.pathname)}`);
  if (!response.ok) throw new Error(data.error || 'That did not work. Try again.');
  return data;
}

$('#sign-out')?.addEventListener('click', async () => {
  try { await api('/api/logout', { method: 'POST' }); } finally { location.assign('/login'); }
});
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());

$('#theme-switch')?.addEventListener('click', () => {
  const theme = getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  document.cookie = `slash_links_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
});
