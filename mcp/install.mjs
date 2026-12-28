import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { SETTINGS, Settings } from '../src/settings.mjs';

const CONTAINER = ['TRUSTED_PROXIES', 'OIDC_ALLOW_HTTP'];
const allowed = Object.values(SETTINGS).filter(setting => setting.page !== 'discovery' && !setting.secret).map(setting => setting.env);
export const INSTALL_VARIABLES = [...allowed, ...CONTAINER];

// A dollar sign would start a variable in a Compose file.
const quote = value => JSON.stringify(value).replaceAll('$', '$$$$');

// Checks the values with the code that the container runs, so a file from here starts without a configuration problem.
export function prepareInstall({ address, version = 'latest', port = 8787, variables = {}, proxyNetwork, token = 'none' }) {
  for (const name of Object.keys(variables)) {
    if (/SECRET|PASSWORD|TOKEN/.test(name)) throw new Error(`${name} is a secret. Leave it out here. The person puts it in the .env file on the server.`);
    if (name.startsWith('DISCOVERY')) throw new Error('Find apps is set up by a person, on the settings page or in the Compose file.');
    if (!INSTALL_VARIABLES.includes(name)) throw new Error(`${name} is not a setting that can be used here.`);
  }
  const oauth = variables.AUTH_METHOD === 'oidc';
  const env = { ...variables, BASE_URL: address, ...(oauth ? { OIDC_CLIENT_SECRET: 'set-in-the-env-file' } : {}) };
  const config = loadConfig(env);
  const { values } = new Settings({ ...config, dataDir: path.join(os.tmpdir(), crypto.randomUUID()) }, env);

  const open = values.authMethod === 'external';
  const secrets = [...(oauth ? ['OIDC_CLIENT_SECRET'] : []), ...(token === 'none' ? [] : ['API_TOKEN'])];
  const environment = [
    ['BASE_URL', quote(config.origin)],
    ...Object.entries(variables).filter(([, value]) => value.trim()).map(([name, value]) => [name, quote(value.trim())]),
    ...secrets.map(name => [name, `"\${${name}:?Set ${name} in the .env file}"`]),
    ...(token === 'none' ? [] : [['API_TOKEN_ACCESS', token]])
  ];
  const compose = [
    'services:',
    '  slash-links:',
    `    image: ghcr.io/deepdaddyttv/slash-links:${version}`,
    '    container_name: slash-links',
    '    restart: unless-stopped',
    // Never a new network without a range: Docker could pick one that covers the home network.
    ...(proxyNetwork ? ['    networks:', '      - proxy'] : ['    network_mode: bridge', '    ports:', `      - "${open ? '127.0.0.1:' : ''}${port}:8787"`]),
    '    environment:',
    ...environment.map(([name, value]) => `      ${name}: ${value}`),
    '    volumes:',
    '      - slash-links:/data',
    '',
    'volumes:',
    '  slash-links:',
    ...(proxyNetwork ? ['', 'networks:', '  proxy:', '    external: true', `    name: ${quote(proxyNetwork)}`] : []),
    ''
  ].join('\n');

  const warnings = [];
  if (open) warnings.push(`AUTH_METHOD=external turns off the sign-in of Slash-Links. Anyone who can reach the container has full access, so the proxy must ask people to sign in.${proxyNetwork ? '' : ' The port is only open on the server itself.'} Check with the person that this is what they want.`);
  if (values.authRequired === 'disabled_for_local') warnings.push('AUTH_REQUIRED=disabled_for_local gives every device with a private network address full access. Check with the person that this is what they want.');
  if (oauth && !values.oidcAllowedGroups && !values.oidcAllowedEmails) warnings.push('Everyone the OAuth provider accepts can sign in and edit links. Set OIDC_ALLOWED_GROUPS or OIDC_ALLOWED_EMAILS to limit that.');
  if (token === 'admin') warnings.push('The access token can change the look, the short address and the custom JavaScript, and replace all links. JavaScript runs with the sign-in of everyone who opens the list, so only give this token to a program that the person trusts.');

  const steps = [
    'Save the file as compose.yaml in its own folder on the server.',
    ...(oauth ? [`The person adds OIDC_CLIENT_SECRET=... to a .env file next to it, and enters this redirect address at the provider: ${config.origin}/auth/callback`] : []),
    ...(token === 'none' ? [] : ['The person makes the access token on the server with: echo "API_TOKEN=$(openssl rand -hex 32)" >> .env. They put the same value in SLASH_LINKS_TOKEN in the settings of this MCP server, not in the chat. Access tokens need a version newer than 1.0.0.']),
    'Run docker compose up -d in that folder.',
    ...(proxyNetwork ? [`Point the proxy at http://slash-links:8787 for ${config.managerHost} and ${values.shortHost}.`] : []),
    ...(open || (oauth && values.oidcAdminGroup) ? [] : [`The person opens ${config.origin} right away and creates the account. Until then, anyone who can reach the page could do it. Do not choose or ask for their password.`]),
    `Give the name ${values.shortHost} a DNS entry that leads to the server, so ${values.shortHost}/name works. See https://deepdaddyttv.github.io/Slash-Links/network.html`,
    `Set SLASH_LINKS_URL to ${config.origin} in the settings of this MCP server, then use check_connection.`
  ];
  return { compose, warnings, steps };
}
