// Shared by the background script, the search pages, the popup and the tests.
// A config comes from the app: { word: "go", open: "https://links.example.net/open/", engines: ["google"] }
globalThis.SlashLinks = (() => {
  const engines = [
    { id: 'google', host: 'www.google.com', path: '/search', parameter: 'q' },
    { id: 'bing', host: 'www.bing.com', path: '/search', parameter: 'q' },
    { id: 'duckduckgo', host: 'duckduckgo.com', path: '/', parameter: 'q' },
    { id: 'yahoo', host: 'search.yahoo.com', path: '/search', parameter: 'p' },
    { id: 'ecosia', host: 'www.ecosia.org', path: '/search', parameter: 'q' },
    { id: 'brave', host: 'search.brave.com', path: '/search', parameter: 'q' }
  ];
  const escape = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\\\//g, '/');
  // Safari matches patterns by case, so a letter has to be listed both ways.
  const anyCase = text => escape(text).replace(/[a-z]/gi, letter => `[${letter.toLowerCase()}${letter.toUpperCase()}]`);
  const usable = config => Boolean(config?.word && config.open && Array.isArray(config.engines));

  // Safari skips a rule, without an error, if its pattern has alternatives or repeat counts.
  // That is why an encoded slash and a plain slash each get their own rule.
  function rules(config) {
    if (!usable(config)) return [];
    return engines.filter(engine => config.engines.includes(engine.id))
      .flatMap(engine => ['%2[fF]', '/'].map(slash => ({ engine, slash })))
      .map(({ engine, slash }, index) => ({
        id: index + 1,
        priority: 1,
        action: { type: 'redirect', redirect: { regexSubstitution: `${config.open}\\1` } },
        condition: {
          regexFilter: `^https://${escape(engine.host + engine.path)}\\?(?:[^#]*&)?${engine.parameter}=${anyCase(config.word)}${slash}([a-zA-Z0-9-]+)(?:&[^#]*)?$`,
          resourceTypes: ['main_frame'],
          isUrlFilterCaseSensitive: true
        }
      }));
  }

  const isAlias = text => /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/i.test(text);

  // Returns the address to open when a search page was really a shortcut.
  function resolve(address, config) {
    if (!usable(config)) return null;
    let url;
    try { url = new URL(address); } catch { return null; }
    const engine = engines.find(item => config.engines.includes(item.id) && item.host === url.hostname && item.path === url.pathname);
    if (!engine || url.protocol !== 'https:') return null;
    const query = (url.searchParams.get(engine.parameter) || '').trim();
    const start = `${config.word}/`.toLowerCase();
    if (!query.toLowerCase().startsWith(start)) return null;
    const alias = query.slice(start.length);
    return isAlias(alias) ? config.open + alias.toLowerCase() : null;
  }

  return Object.freeze({ engines, rules, resolve, isAlias });
})();
