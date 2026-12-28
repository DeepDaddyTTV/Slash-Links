// Safari stops this script when it is idle and runs it again for each event, so nothing is kept in memory.
async function refresh() {
  const { config = null } = await browser.runtime.sendNativeMessage('application.id', { type: 'config' }) ?? {};
  const wanted = SlashLinks.rules(config);
  const current = await browser.declarativeNetRequest.getDynamicRules();
  const describe = list => JSON.stringify(list.map(rule => [rule.condition.regexFilter, rule.action.redirect.regexSubstitution]).sort());
  if (describe(current) !== describe(wanted)) {
    await browser.declarativeNetRequest.updateDynamicRules({ removeRuleIds: current.map(rule => rule.id), addRules: wanted });
  }
  await browser.storage.local.set({ config });
  return config;
}

let running = null;
const refreshOnce = () => running ??= refresh().finally(() => { running = null; });

browser.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'refresh') return false;
  refreshOnce().then(respond, () => respond(null));
  return true;
});
// The app cannot wake this script, so it looks for a changed server or short word while Safari is in use.
browser.alarms.onAlarm.addListener(() => { refreshOnce().catch(() => {}); });
browser.runtime.onInstalled.addListener(() => {});
browser.runtime.onStartup.addListener(() => {});
browser.alarms.create('refresh', { periodInMinutes: 1 });
refreshOnce().catch(() => {});
