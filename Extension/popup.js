const $ = id => document.getElementById(id);

(async () => {
  const answer = await browser.runtime.sendNativeMessage('application.id', { type: 'popup' }).catch(() => null);
  const { config = null, manager = '', links = [], theme = 'dark' } = answer ?? {};
  document.documentElement.dataset.theme = theme;
  browser.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
  if (!config) { $('connect').hidden = false; return; }

  const open = async address => { await browser.tabs.update({ url: address }); window.close(); };
  const follow = (anchor, address) => {
    anchor.href = address;
    anchor.addEventListener('click', event => { event.preventDefault(); open(address); });
  };

  const show = () => {
    const query = $('alias').value.trim().toLowerCase();
    const starts = link => link.alias.startsWith(query) ? 0 : 1;
    const matches = query ? links.filter(link => link.alias.includes(query) || link.name.toLowerCase().includes(query)).sort((a, b) => starts(a) - starts(b)).slice(0, 4) : [];
    $('matches').hidden = !matches.length;
    $('matches').replaceChildren(...matches.map(link => {
      const item = document.createElement('li'), anchor = document.createElement('a'), code = document.createElement('span');
      code.textContent = `${config.word}/${link.alias}`;
      anchor.append(link.name, code);
      follow(anchor, config.open + link.alias);
      item.append(anchor);
      return item;
    }));
  };

  document.querySelector('form').hidden = false;
  $('word').textContent = `${config.word}/`;
  $('all').hidden = false;
  follow($('all'), manager);
  $('alias').addEventListener('input', () => { $('problem').textContent = ''; show(); });
  document.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const alias = $('alias').value.trim().toLowerCase();
    if (SlashLinks.isAlias(alias)) open(config.open + alias);
    else $('problem').textContent = 'Use letters, numbers and hyphens.';
  });
  $('alias').focus();
})();
