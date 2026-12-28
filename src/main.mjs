import fs from 'node:fs';
import { Auth } from './auth.mjs';
import { loadConfig } from './config.mjs';
import { Discovery } from './discovery.mjs';
import { ConfigError } from './errors.mjs';
import { LinkStore } from './links.mjs';
import { Oidc } from './oidc.mjs';
import { createServer } from './server.mjs';
import { Settings } from './settings.mjs';

export async function build(env, log = console.error, network = {}) {
  const config = loadConfig(env);
  try { fs.mkdirSync(config.dataDir, { recursive: true }); fs.accessSync(config.dataDir, fs.constants.W_OK); }
  catch { throw new ConfigError(`The data folder ${config.dataDir} is not writable by user ${process.getuid?.() ?? ''}.`.replace(' .', '.')); }
  const settings = new Settings(config, env);
  const links = new LinkStore(config, settings);
  const auth = await new Auth(config, settings).start();
  const oidc = new Oidc(config, settings, auth, log);
  const discovery = new Discovery(config, settings, links, { log, ...network });
  return { config, settings, links, auth, discovery, server: createServer({ config, settings, links, auth, oidc, discovery, log }) };
}

if (import.meta.main) {
  try {
    const { config, auth, server } = await build(process.env);
    server.listen(config.port, () => {
      console.log(`Slash-Links is listening on port ${server.address().port}. Open ${config.origin}`);
      if (auth.needsSetup) console.log('There is no account yet. Open the page now and create one.');
    });
    for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
  } catch (error) {
    console.error(error instanceof ConfigError ? `Configuration problem: ${error.message}` : error);
    process.exitCode = 1;
  }
}
