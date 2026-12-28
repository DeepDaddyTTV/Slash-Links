// Runs before the page is drawn, so the chosen theme never flashes.
const root = document.documentElement;
let saved = null;
try { saved = localStorage.getItem('slash-links-theme'); } catch { /* Storage is blocked, so the choice lasts for this page. */ }
if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;

document.addEventListener('DOMContentLoaded', () => {
  const button = document.querySelector('#theme-switch');
  button.hidden = false;
  button.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('slash-links-theme', root.dataset.theme); } catch { /* As above. */ }
  });
});
