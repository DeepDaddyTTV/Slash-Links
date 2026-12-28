// The redirect rules normally act before a search page loads. This covers the moments when they are not set yet.
(async () => {
  const go = config => {
    const address = SlashLinks.resolve(location.href, config);
    if (address) location.replace(address);
    return Boolean(address);
  };
  const { config } = await browser.storage.local.get('config');
  if (!go(config)) go(await browser.runtime.sendMessage({ type: 'refresh' }));
})();
