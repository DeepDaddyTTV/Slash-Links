import { DEFAULT_PORTS, SETTINGS } from './settings.mjs';
import { DEFAULTS, baseScheme, palette } from './theme.mjs';

class Html { constructor(text) { this.text = text; } toString() { return this.text; } }
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const part = value => value instanceof Html ? value.text : Array.isArray(value) ? value.map(part).join('') : value === null || value === undefined || value === false ? '' : escape(value);
// Everything placed in a template is escaped unless it is itself a template.
export const html = (strings, ...values) => new Html(strings.reduce((text, string, index) => text + part(values[index - 1]) + string));

const themeSwitch = html`<button class="theme-switch" type="button" id="theme-switch" aria-label="Switch between light and dark" title="Switch between light and dark"><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg></button>`;

function layout({ values, scheme, title, script, body, custom = null, bodyClass = '' }) {
  return html`<!doctype html>
<html lang="en" ${scheme && html`data-theme="${scheme}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="same-origin">
<title>${title} | ${values.appName}</title>
<link rel="icon" href="/logo">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/assets/app.css">
${custom?.css && html`<link rel="stylesheet" href="/custom.css">`}
${script && html`<script type="module" src="/assets/${script}"></script>`}
${custom?.js && html`<script src="/custom.js" defer></script>`}
</head>
<body class="${bodyClass}">
${body}
</body>
</html>
`.text;
}

const brand = (values, size = 36) => html`<img class="brand-logo" src="/logo" alt="" width="${size}" height="${size}"><span class="brand-name">${values.appName}</span>`;

function masthead(values, user, current) {
  const link = (name, href) => html`<a class="nav-link" href="${href}" ${name === current ? html`aria-current="page"` : ''}>${name}</a>`;
  return html`<header class="masthead"><div class="masthead-inner">
<a class="brand" href="/">${brand(values)}</a>
<nav class="nav" aria-label="Main">${link('Links', '/')}${user?.admin && link('Settings', '/settings/general')}</nav>
<div class="account">${user
    ? user.via === 'password' || user.via === 'oauth'
      ? html`<span>Signed in as ${user.name}</span><button class="text-button" type="button" id="sign-out">Sign out</button>`
      : ''
    : html`<a class="text-button" href="/login">Sign in</a>`}${themeSwitch}</div>
</div></header>`;
}

export function linksPage({ values, scheme, user, custom, serverAddress }) {
  const finds = Boolean(user?.admin && values.discovery);
  return layout({
    values, scheme, custom, title: 'Links', script: 'links.js', bodyClass: 'page-links', body: html`<a class="skip" href="#links">Skip to links</a>
${masthead(values, user, 'Links')}
<main class="shell" id="app" data-short="${values.shortHost}" ${user ? html`data-editable` : ''}>
<div class="page-head"><div><h1>Links</h1><p class="lede">Type <span class="code">${values.shortHost}/name</span> in your browser to open any of these.</p></div>${user && (finds ? html`<div class="menu-wrap"><button class="button button-primary" type="button" id="add" aria-haspopup="true" aria-expanded="false" aria-controls="add-menu">Add link</button><div class="menu" id="add-menu" hidden><button type="button" id="add-typed"><strong>Type it in</strong><span class="hint">Enter a name and an address yourself.</span></button><button type="button" id="add-found"><strong>Find apps</strong><span class="hint">Search a device and pick from a list.</span></button></div></div>` : html`<button class="button button-primary" type="button" id="add">Add link</button>`)}</div>
<p class="notice notice-error" id="message" role="alert" hidden></p>
${finds && html`<p class="notice" id="added" role="status" hidden></p>`}
<section class="panel link-list" id="links" aria-label="Links">
<div class="search"><label for="search">Search</label><input id="search" type="search" placeholder="Name, shortcut or address" autocomplete="off"><output id="count" for="search"></output></div>
<table><thead><tr>${[['name', 'Name'], ['alias', 'Shortcut'], ['target', 'Opens']].map(([key, label]) => html`<th scope="col" aria-sort="${key === 'name' ? 'ascending' : 'none'}"><button type="button" class="sort" data-sort="${key}">${label}</button></th>`)}${user && html`<th scope="col" class="link-actions">Actions</th>`}</tr></thead><tbody id="rows"></tbody></table>
<p class="empty" id="empty" hidden></p>
</section>
</main>
${user && html`<dialog id="editor" aria-labelledby="editor-title"><form id="editor-form" method="dialog">
<h2 id="editor-title">Add link</h2>
<div class="field"><label for="name">Name</label><input id="name" required maxlength="120" autocomplete="off"></div>
<div class="field"><label for="alias">Shortcut</label><div class="prefixed"><span aria-hidden="true">${values.shortHost}/</span><input id="alias" required maxlength="50" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="alias-hint"></div><p class="hint" id="alias-hint">Letters, numbers and hyphens.</p></div>
<div class="field"><label for="target">Address</label><input id="target" type="text" inputmode="url" required maxlength="2000" placeholder="https://" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
<p class="form-error" id="editor-error" role="alert"></p>
<div class="form-actions"><button class="button" type="button" data-close>Cancel</button><button class="button button-primary" type="submit">Save link</button></div>
</form></dialog>
<dialog id="remover" aria-labelledby="remover-title"><h2 id="remover-title">Delete this link?</h2><p id="remover-text"></p><p class="form-error" id="remover-error" role="alert"></p>
<div class="form-actions"><button class="button" type="button" data-close>Cancel</button><button class="button button-danger" type="button" id="remove">Delete link</button></div></dialog>`}
${finds && html`<dialog class="finder" id="finder" aria-labelledby="finder-title"><h2 id="finder-title">Find apps</h2>
<form class="field" id="finder-form" novalidate>${serverAddress && html`<label for="finder-device">Device to search</label>`}
<div class="finder-device">${serverAddress
    ? html`<input id="finder-device" class="code" value="${serverAddress}" maxlength="45" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="finder-refused finder-hint">`
    : html`<p class="hint">This reads the names from your reverse proxy. To search a device too, add the address of this server under Settings, Find apps.</p>`}<button class="button" type="submit" id="finder-search">Search</button></div>
<p class="form-error" id="finder-refused" role="alert"></p>
${serverAddress && html`<p class="hint" id="finder-hint">This is your server. To search another device on the same network, enter its address.</p>`}</form>
<div id="finder-progress"><p id="finder-status" role="status"></p><progress id="finder-bar" max="1" value="0" aria-labelledby="finder-status" hidden></progress></div>
<div class="notice notice-error" id="finder-problems" role="alert" hidden></div>
<ul class="found" id="found" aria-label="Apps found" hidden></ul>
<div id="found-saved" hidden><p class="hint"><span id="saved-count"></span> <button class="text-button" type="button" id="saved-show" aria-expanded="false" aria-controls="saved-list">Show them</button></p><ul class="found" id="saved-list" aria-label="Already in your links" hidden></ul></div>
<p class="form-error" id="finder-error" role="alert"></p>
<div class="form-actions" id="finder-searching" hidden><button class="button" type="button" id="finder-stop">Stop and use these</button></div>
<div class="form-actions" id="finder-done"><button class="button" type="button" id="finder-close" data-close>Cancel</button><button class="button button-primary" type="button" id="finder-add" hidden>Add links</button></div></dialog>`}`
  });
}

const signPage = ({ values, scheme }, title, body) => layout({
  values, scheme, title, script: 'sign.js', bodyClass: 'page-sign', body: html`${themeSwitch}<main class="sign"><div class="sign-brand">${brand(values, 44)}</div>${values.tagline && html`<p class="tagline">${values.tagline}</p>`}${body}</main>`
});

const passwordField = (id, label, complete, hint) => html`<div class="field"><label for="${id}">${label}</label><input id="${id}" type="password" required maxlength="1000" autocomplete="${complete}" ${complete === 'new-password' ? html`minlength="12"` : ''}>${hint && html`<p class="hint">${hint}</p>`}</div>`;

export function loginPage({ values, scheme, next, problem, hasAccount }) {
  const oauth = values.authMethod === 'oidc';
  return signPage({ values, scheme }, 'Sign in', html`<form class="panel sign-form" id="login" data-next="${next}"><h1>Sign in</h1>
<p class="form-error" id="error" role="alert">${problem}</p>
${hasAccount && html`<div class="field"><label for="username">Username</label><input id="username" required maxlength="100" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus></div>
${passwordField('password', 'Password', 'current-password')}
<label class="check"><input id="remember" type="checkbox"><span>Keep me signed in</span></label>
<button class="button button-primary" type="submit">Sign in</button>`}
${hasAccount && oauth && html`<p class="divider">or</p>`}
${oauth && html`<a class="button" href="/auth/start?next=${encodeURIComponent(next)}">Continue with ${values.oidcName}</a>`}
</form>`);
}

export function setupPage({ values, scheme }) {
  return signPage({ values, scheme }, 'Create your account', html`<form class="panel sign-form" id="setup"><div><h1>Create your account</h1><p class="lede">This is the first start, so there is no account yet. The one you make here manages everything.</p></div>
<div class="field"><label for="username">Username</label><input id="username" required maxlength="100" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus></div>
${passwordField('password', 'Password', 'new-password', 'At least 12 characters.')}
${passwordField('repeat', 'Repeat password', 'new-password')}
<p class="form-error" id="error" role="alert"></p>
<button class="button button-primary" type="submit">Create account</button></form>`);
}

// Shown on the short address, which serves nothing else. The styles are in the page, and the logo and fonts come from the manager address.
export function notFoundPage({ values, alias, origin }) {
  const colors = palette(values, baseScheme(values));
  const font = (family, file, weight) => html`@font-face{font-family:${family};src:url(${origin}/assets/fonts/${file}.woff2) format(woff2);font-weight:${weight};font-display:swap}`;
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shortcut not found</title><style>${font('Plex', 'plex-sans-400', 400)}${font('Plex', 'plex-sans-700', 700)}${font('PlexMono', 'plex-mono-500', '400 700')}:root{color-scheme:${baseScheme(values)}}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 Plex,system-ui,sans-serif;background:${colors.Background};color:${colors.Text}}main{padding:24px;max-width:480px}img{display:block;object-fit:contain}h1{margin:24px 0 8px;font-size:26px;line-height:1.2;overflow-wrap:anywhere}h1 span{font-family:PlexMono,ui-monospace,monospace}p{margin:0}a{color:${colors.Accent}}:focus-visible{outline:3px solid ${colors.Accent};outline-offset:2px}</style></head><body><main><img src="${origin}/logo" alt="" width="44" height="44"><h1><span>${values.shortHost}/${alias}</span> does not exist</h1><p>Check the spelling, or <a href="${origin}/">see all links</a>.</p></main></body></html>`.text;
}

function field(settings, key, { hint, type = 'text', mono, wide, placeholder } = {}) {
  const { value, locked, variable, isSet } = settings[key];
  const id = `setting-${key}`;
  return html`<div class="field ${wide ? 'field-wide' : ''}"><label for="${id}">${SETTINGS[key].label}</label><input id="${id}" class="${mono ? 'code' : ''}" type="${type}" data-setting="${key}" value="${value}" placeholder="${isSet ? 'Saved. Type to replace it.' : placeholder ?? ''}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" spellcheck="false" ${locked ? html`disabled` : ''}>${note(locked, variable, hint)}</div>`;
}
const note = (locked, variable, hint) => locked ? html`<p class="hint">Locked. The container sets this with <span class="code">${variable}</span>.</p>` : hint && html`<p class="hint">${hint}</p>`;

function select(settings, key, options, hint) {
  const { value, locked, variable } = settings[key];
  return html`<div class="field"><label for="setting-${key}">${SETTINGS[key].label}</label><select id="setting-${key}" data-setting="${key}" ${locked ? html`disabled` : ''}>${options.map(([option, label]) => html`<option value="${option}" ${option === value ? html`selected` : ''}>${label}</option>`)}</select>${note(locked, variable, hint)}</div>`;
}
function check(settings, key, label, on = true, off = false, hint = '') {
  const { value, locked, variable } = settings[key];
  return html`<div><label class="check"><input type="checkbox" data-setting="${key}" data-on="${on}" data-off="${off}" ${value === on ? html`checked` : ''} ${locked ? html`disabled` : ''}><span>${label}</span></label>${note(locked, variable, hint)}</div>`;
}
const card = (title, intro, body) => html`<section class="panel card"><div><h2>${title}</h2>${intro && html`<p class="muted">${intro}</p>`}</div>${body}</section>`;

const day = iso => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));
export const KEY_ACCESS = { links: 'Links', admin: 'Links and settings' };
function keyCard(key, isOpen, origin) {
  const facts = [['Key', html`Ends in <span class="code" id="key-ending">${key?.ending}</span>`], ['Created', html`<span id="key-created">${key?.created && day(key.created)}</span>`], ['May manage', html`<span id="key-access">${KEY_ACCESS[key?.access]}</span>`]];
  const option = (value, title, text) => html`<label class="option"><input type="radio" name="key-access" value="${value}" ${value === 'links' ? html`checked` : ''}><span><strong>${title}</strong><span class="muted">${text}</span></span></label>`;
  return card('API key', 'Lets a program use Slash-Links without your password, such as an agent through the MCP server.', key?.locked
    ? html`<p class="hint">Locked. The container sets this with <span class="code">API_KEY</span>. This key may manage ${KEY_ACCESS[key.access].toLowerCase()}. To replace or remove it, change it where the container is set up and start the container again.</p>`
    : html`${isOpen && html`<p class="notice">This copy has no sign-in for some or all visitors, so agents can already use it without a key. To limit an agent, set <span class="code">API_KEY</span> where the container is set up.</p>`}
${!isOpen && html`<div class="stack" id="key-none" ${key ? html`hidden` : ''}><fieldset class="options bare"><legend class="label">What the key may do</legend>
${option('links', 'Manage links', 'See, add, change and delete links.')}${option('admin', 'Manage links and settings', 'Also the look, logo, custom CSS and JavaScript, Find apps, import and export. Never the sign-in or your account.')}</fieldset>
<div class="buttons"><button class="button" type="button" id="key-create">Create API key</button></div></div>
<div class="stack" id="key-new" data-origin="${origin}" hidden><p class="notice" role="status">Copy the key now. Slash-Links does not keep a readable copy, so you cannot see it again.</p>
<div class="field"><label for="key-env">For your env file</label><textarea id="key-env" class="code" rows="5" readonly spellcheck="false" aria-describedby="key-env-hint"></textarea><p class="hint" id="key-env-hint">Save these lines as <span class="code">slash-links.env</span> on the computer with your agent. Keep the file out of Git and out of chats.</p></div>
<div class="buttons"><button class="button button-primary" type="button" id="key-copy">Copy</button><button class="button" type="button" id="key-done">Done</button></div></div>`}
${(key || !isOpen) && html`<div class="stack" id="key-saved" ${key ? '' : html`hidden`}><dl class="facts">${facts.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>
<div class="buttons">${!isOpen && html`<button class="button" type="button" id="key-replace">Replace key</button>`}<button class="button" type="button" id="key-remove">Remove key</button></div></div>`}
<p class="form-error" id="key-error" role="alert"></p>
<dialog id="key-confirm" aria-labelledby="key-confirm-title"><h2 id="key-confirm-title"></h2><p id="key-confirm-text"></p><div class="form-actions"><button class="button" type="button" data-close>Cancel</button><button class="button button-danger" type="button" id="key-confirm-yes"></button></div></dialog>`);
}

const SECTIONS = {
  general: ({ settings, values, origin }) => html`
${card('Addresses', '', html`<div class="grid">
<div class="field"><label for="base-url">Manager address</label><input id="base-url" value="${origin}" disabled>${note(true, 'BASE_URL')}</div>
${field(settings, 'shortHost', { mono: true, hint: 'People type this, then a slash and the shortcut name. It also needs a DNS entry.' })}
${field(settings, 'dashboardAlias', { mono: true, hint: `${values.shortHost}/${values.dashboardAlias} opens the link list.` })}
${select(settings, 'notFound', [['offer', 'Offer to create it'], ['page', 'Show a not found page']])}</div>`)}
${card('Backup', 'Your links and settings live in the folder you mounted as /data.', html`<div class="buttons"><a class="button" href="/api/export" download>Export links</a><button class="button" type="button" id="import">Import links</button><input id="import-file" type="file" accept=".json,application/json" hidden></div>
<div id="import-review" class="import-review" hidden><p id="import-summary" role="status"></p><ul id="import-problems"></ul><div class="buttons"><button class="button button-primary" type="button" data-import="skip">Import new links</button><button class="button" type="button" data-import="replace">Import and replace existing</button><button class="button" type="button" id="import-cancel">Cancel</button></div></div>`)}`,

  login: ({ settings, account, apiKey, isOpen, origin, redirectUri }) => {
    const method = settings.authMethod;
    const option = (value, title, text) => html`<label class="option"><input type="radio" name="authMethod" data-setting="authMethod" value="${value}" ${method.value === value ? html`checked` : ''} ${method.locked ? html`disabled` : ''}><span><strong>${title}</strong><span class="muted">${text}</span></span></label>`;
    return html`
${card('How people sign in', '', html`<div class="options">${option('forms', 'Username and password', 'A sign-in page with an account stored in this container.')}${option('oidc', 'Username and password, plus OAuth', 'Adds a button for your own identity provider.')}${option('external', 'Handled by my proxy', "Turns off this app's sign-in. Only use it behind Authelia, Authentik or similar.")}</div>${note(method.locked, method.variable)}`)}
<div id="oauth">${card('OAuth provider', 'Works with OpenID Connect providers such as Authentik, Authelia, Keycloak, Pocket ID or Google.', html`<div class="grid">
<div class="field field-wide"><label for="redirect-uri">Redirect address</label><input id="redirect-uri" class="code" value="${redirectUri}" readonly><p class="hint">Enter this at your provider.</p></div>
${field(settings, 'oidcName', { hint: 'The button says "Continue with" and this name.' })}
${field(settings, 'oidcIssuer', { placeholder: 'https://' })}
${field(settings, 'oidcClientId')}
${field(settings, 'oidcClientSecret', { type: 'password' })}
${field(settings, 'oidcAllowedGroups', { hint: 'Separate groups with commas.' })}
${field(settings, 'oidcAllowedEmails', { hint: 'Separate addresses with commas. The provider must mark them as verified.' })}
${field(settings, 'oidcAdminGroup', { hint: 'Only these people can change settings.' })}
${field(settings, 'oidcGroupsClaim', { hint: 'Where your provider lists groups. Usually groups.' })}
${field(settings, 'oidcScopes', { wide: true })}</div>
<p class="notice" id="open-warning" hidden>With no allowed groups or email addresses, everyone the provider accepts can sign in and edit links. With Google, that is anyone with a Google account.</p>`)}</div>
${card('What needs a sign-in', '', html`<div>${check(settings, 'listRequiresLogin', 'Seeing the list of links')}${check(settings, 'redirectsRequireLogin', 'Following a shortcut')}${check(settings, 'authRequired', 'Skip the sign-in for devices on my local network', 'disabled_for_local', 'enabled')}</div>
<p class="muted">Changing links always needs a sign-in, unless your proxy handles it or local devices skip it. Skipping gives every local device full access, including these settings.</p>`)}
${keyCard(apiKey, isOpen, origin)}
${card('Your account', account?.locked ? 'The container sets this with ADMIN_USERNAME and ADMIN_PASSWORD.' : 'The username and password stored in this container.', !account?.locked && html`<form id="account" class="grid">
<div class="field"><label for="account-name">Username</label><input id="account-name" value="${account?.username ?? ''}" required maxlength="100" autocomplete="username"></div>
${account ? passwordField('account-current', 'Current password', 'current-password') : html`<div></div>`}
${passwordField('account-new', 'New password', 'new-password', 'At least 12 characters.')}
${passwordField('account-repeat', 'Repeat new password', 'new-password')}
<p class="form-error field-wide" id="account-error" role="alert"></p>
<div class="field-wide"><button class="button" type="submit">Update account</button></div></form>`)}`;
  },

  discovery: ({ settings, values, isOpen }) => html`
${card('Find apps', 'Searches one device at a time and lists its apps under Add link.', html`${isOpen && html`<p class="notice">${values.authMethod === 'external' ? 'This copy has no sign-in of its own, so everyone who can open it' : 'Devices on your local network skip the sign-in, so everyone using one'} can search any single device on the same network as this server, and see the results. These settings can only be changed where the container is set up.</p>`}
${check(settings, 'discovery', 'Turn on Find apps', true, false, 'Only admins can search. Nothing is searched until an admin starts it, and results are not saved.')}`)}
${card('Your server', 'Finds the apps running on it by IP address.', html`<div class="grid">
${field(settings, 'discoveryHost', { mono: true, wide: true, placeholder: settings.discoveryHost.locked ? 'Not set' : '10.0.0.2', hint: 'Every search starts with this device. You can enter another one on the same network when you search.' })}
${field(settings, 'discoveryPorts', { mono: true, wide: true, placeholder: DEFAULT_PORTS.join(', '), hint: 'Up to 50. Leave this empty to use the usual app ports.' })}</div>`)}
${card('Names from your reverse proxy', html`Finds apps by subdomain, such as <span class="code">books.example.net</span>. Slash-Links only reads the list of names.`, html`<div class="grid">
${select(settings, 'discoveryProxy', [['none', 'None'], ['traefik', 'Traefik']])}
${field(settings, 'discoveryProxyUrl', { mono: true, placeholder: 'http://10.0.0.2:8080', hint: 'Use an address this container can reach. If you change it, enter the password again.' })}
${field(settings, 'discoveryProxyUsername', { hint: 'Only if your proxy asks for one.' })}
${field(settings, 'discoveryProxyPassword', { type: 'password' })}</div>
${!isOpen && html`<div class="buttons" id="proxy-test"><button class="button" type="button" id="test-proxy">Test connection</button><span class="muted" id="test-result" role="status"></span></div>`}`)}`,

  appearance: ({ settings, values, code }) => {
    const colors = scheme => html`<fieldset class="scheme" data-scheme="${scheme}" ${scheme === baseScheme(values) ? '' : html`hidden`}><legend class="sr-only">${scheme === 'dark' ? 'Dark' : 'Light'} colors</legend>
<div><p class="label">Accent presets</p><div class="buttons">${Object.entries(PRESETS[scheme]).map(([name, value]) => html`<button class="swatch" type="button" data-preset="${value}"><svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="${value}"/></svg>${name}</button>`)}</div></div>
<div class="grid">${Object.entries(DEFAULTS[scheme]).map(([name, initial]) => {
      const key = `${scheme}${name}`;
      const { value, locked, variable } = settings[key];
      return html`<div class="field"><label for="setting-${key}">${name}</label><div class="color"><input type="color" aria-label="Pick ${name.toLowerCase()} color" value="${(value || initial).toLowerCase()}" ${locked ? html`disabled` : ''}><input id="setting-${key}" class="code" data-setting="${key}" data-color="${name}" data-default="${initial}" value="${value}" placeholder="${initial}" maxlength="7" spellcheck="false" autocomplete="off" ${locked ? html`disabled` : ''}></div>${note(locked, variable)}</div>`;
    })}</div></fieldset>`;
    return html`
${card('Branding', '', html`<div class="grid">${field(settings, 'appName')}${field(settings, 'tagline', { hint: 'Shown under the name on the sign-in page.' })}</div>
<div class="buttons"><img id="logo" src="/logo" alt="Current logo" width="56" height="56"><button class="button" type="button" id="logo-choose">Upload a logo</button><button class="button" type="button" id="logo-reset">Use the default</button><span class="muted">SVG or PNG, up to 512 KB. Also used for the app icon.</span><input id="logo-file" type="file" accept="image/png,image/svg+xml" hidden></div>`)}
${card('Colors', 'Leave a color empty to use the default.', html`<div class="grid">${select(settings, 'theme', [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match the device']], 'People can switch with the button at the top right.')}
<div class="field"><label for="scheme">Colors to edit</label><select id="scheme">${['dark', 'light'].map(name => html`<option value="${name}" ${name === baseScheme(values) ? html`selected` : ''}>${name === 'dark' ? 'Dark' : 'Light'} theme</option>`)}</select></div></div>
${colors('light')}${colors('dark')}
<div><p class="label">Preview</p><div class="preview" id="preview"><div class="preview-panel"><img src="/logo" alt="" width="36" height="36"><strong id="preview-name"></strong><span class="code preview-link">${settings.shortHost.value}/photos</span><span class="preview-button">Add link</span></div></div></div>
<p class="notice" id="contrast" role="status" hidden></p>`)}
${card('Custom code', 'Applies only to this container. It is left off the sign-in and settings pages, so a mistake here can never lock you out.', html`
<div class="field"><label for="custom-css">CSS</label><textarea id="custom-css" class="code" rows="8" spellcheck="false">${code.css}</textarea></div>
<div class="field"><label for="custom-js">JavaScript</label><textarea id="custom-js" class="code" rows="8" spellcheck="false">${code.js}</textarea></div>
<p class="muted">These are saved as <span class="code">custom.css</span> and <span class="code">custom.js</span> in the data folder, so you can also edit or mount the files yourself.</p>`)}`;
  }
};
const PRESETS = {
  light: { Green: '#0A6E52', Blue: '#1D4FD7', Plum: '#8A2A6B', Rust: '#A8441A', Slate: '#3A4A56' },
  dark: { Green: '#5CCBA1', Blue: '#8FB0FF', Plum: '#EFA0D3', Amber: '#FFB454', Slate: '#B4C4D0' }
};
export const settingsSections = Object.keys(SECTIONS);
const TITLES = { login: 'Sign-in', discovery: 'Find apps' };
const sectionTitle = name => TITLES[name] ?? name[0].toUpperCase() + name.slice(1);

export function settingsPage(context) {
  const { values, scheme, user, section } = context;
  const title = sectionTitle(section);
  return layout({
    values, scheme, title: `${title} settings`, script: 'settings.js', bodyClass: 'page-settings', body: html`${masthead(values, user, 'Settings')}
<main class="shell"><h1>Settings</h1><div class="settings"><nav class="settings-nav" aria-label="Settings">${settingsSections.map(name => html`<a class="nav-link" href="/settings/${name}" ${name === section ? html`aria-current="page"` : ''}>${sectionTitle(name)}</a>`)}</nav>
<div class="settings-body" id="settings" data-section="${section}">${SECTIONS[section](context)}
<p class="notice" id="status" role="status" hidden></p>
<div class="form-actions"><button class="button" type="button" id="discard">Discard</button><button class="button button-primary" type="button" id="save">Save changes</button></div></div></div></main>`
  });
}

export const errorPage = ({ values, scheme, message, origin }) => layout({
  values, scheme, title: 'Problem', bodyClass: 'page-sign', body: html`<main class="sign"><div class="panel sign-form"><h1>${message}</h1><a class="button" href="${origin}/">Go to the links</a></div></main>`
});
