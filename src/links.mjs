import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './errors.mjs';
import { readJson, writeJson } from './files.mjs';
import { ALIAS } from './settings.mjs';

const invalid = message => new UserError(400, message);

export class LinkStore {
  constructor(config, settings) {
    this.origin = config.origin;
    this.settings = settings;
    this.file = path.join(config.dataDir, 'links.json');
    if (!fs.existsSync(this.file)) writeJson(this.file, []);
  }

  get shortHost() { return this.settings.values.shortHost; }
  get dashboardAlias() { return this.settings.values.dashboardAlias; }
  get dashboard() {
    return { name: 'Dashboard', alias: this.dashboardAlias, target: `${this.origin}/`, fixed: true };
  }

  #strip(value) {
    const prefix = `${this.shortHost}/`;
    return value.startsWith(prefix) ? value.slice(prefix.length) : value;
  }

  // Checks that do not depend on settings, so changing a setting can never make saved links unreadable.
  #parse(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('A link must be an object.');
    for (const key of ['name', 'alias', 'target']) {
      if (typeof value[key] !== 'string') throw invalid(`The link needs a ${key}.`);
    }
    const name = value.name.trim();
    if (!name || name.length > 120) throw invalid('Enter a name of up to 120 characters.');
    const alias = this.#strip(value.alias.trim().toLowerCase());
    if (!ALIAS.test(alias)) throw invalid('Use 1 to 50 letters, numbers or hyphens for the shortcut.');
    const raw = value.target.trim();
    if (raw.length > 2000 || /[\x00-\x1f\x7f]/.test(raw)) throw invalid('That address is not valid.');
    // new URL() accepts http:example.com and http:\\example.com, which browsers resolve differently.
    if (!/^https?:\/\/[^/\\]/i.test(raw)) throw invalid('Enter a full address that starts with http:// or https://');
    let url;
    try { url = new URL(raw); } catch { throw invalid('That address is not valid.'); }
    if (url.username || url.password) throw invalid('Leave user names and passwords out of the address.');
    // Header values must be ASCII. Keep ASCII addresses exactly as typed and encode the rest.
    return { name, alias, target: /^[\x21-\x7e]+$/.test(raw) ? raw : url.href };
  }

  validate(value) {
    const link = this.#parse(value);
    if (new URL(link.target).hostname.replace(/\.$/, '') === this.shortHost) throw invalid('A shortcut cannot point to another shortcut.');
    return link;
  }

  // Damaged data throws, so a broken file is never mistaken for an empty list.
  #load() {
    const value = readJson(this.file);
    if (!Array.isArray(value)) throw new Error('links.json is missing or is not a list');
    const seen = new Set();
    return value.map(item => {
      let link;
      try { link = this.#parse(item); }
      catch (error) { throw new Error(`links.json has an invalid entry: ${error.message}`); }
      if (seen.has(link.alias)) throw new Error('links.json has a duplicate shortcut');
      seen.add(link.alias);
      return link;
    });
  }

  #save(links) { writeJson(this.file, links); }
  check() { this.#load(); }
  has(alias) { return this.#load().some(link => link.alias === alias); }

  list(query = '') {
    const term = this.#strip(query.trim().toLowerCase());
    return [...this.#load().filter(link => link.alias !== this.dashboardAlias), this.dashboard]
      .filter(link => [link.name, link.alias, link.target].some(text => text.toLowerCase().includes(term)))
      .sort((a, b) => a.name.localeCompare(b.name) || a.alias.localeCompare(b.alias));
  }

  find(alias) {
    if (alias === this.dashboardAlias) return this.dashboard;
    return this.#load().find(link => link.alias === alias);
  }

  #assertFree(links, alias, except) {
    if (alias === this.dashboardAlias) throw new UserError(409, 'That shortcut is reserved for the dashboard.');
    if (links.some(link => link.alias === alias && alias !== except)) throw new UserError(409, 'That shortcut already exists.');
  }

  create(value) {
    const link = this.validate(value);
    const links = this.#load();
    this.#assertFree(links, link.alias);
    this.#save([...links, link]);
    return link;
  }

  update(alias, value) {
    if (alias === this.dashboardAlias) throw new UserError(409, 'The dashboard shortcut cannot be changed.');
    const link = this.validate(value);
    const links = this.#load();
    if (!links.some(item => item.alias === alias)) throw new UserError(404, 'Shortcut not found.');
    this.#assertFree(links, link.alias, alias);
    this.#save(links.map(item => item.alias === alias ? link : item));
    return link;
  }

  remove(alias) {
    if (alias === this.dashboardAlias) throw new UserError(409, 'The dashboard shortcut cannot be deleted.');
    const links = this.#load();
    if (!links.some(item => item.alias === alias)) throw new UserError(404, 'Shortcut not found.');
    this.#save(links.filter(item => item.alias !== alias));
  }

  export() {
    return { version: 1, links: this.#load().filter(link => link.alias !== this.dashboardAlias) };
  }

  // Accepts an export, or a plain list of links. mode: preview, skip or replace.
  import(data, mode) {
    if (!['preview', 'skip', 'replace'].includes(mode)) throw invalid('Choose what to do with shortcuts that already exist.');
    const items = Array.isArray(data) ? data : data?.links;
    if (!Array.isArray(items)) throw invalid('That file does not contain a list of links.');
    if (items.length > 10_000) throw invalid('That file has too many links.');
    const current = new Map(this.#load().map(link => [link.alias, link]));
    const incoming = new Map();
    const result = { added: 0, existing: [], unchanged: 0, invalid: [] };
    items.forEach((item, index) => {
      let link;
      try { link = this.validate(item); }
      catch (error) {
        const label = typeof item?.alias === 'string' ? item.alias.slice(0, 60) : `Entry ${index + 1}`;
        return result.invalid.push({ alias: label, reason: error.message });
      }
      if (link.alias === this.dashboardAlias) return;
      if (incoming.has(link.alias)) return result.invalid.push({ alias: link.alias, reason: 'It is in the file twice.' });
      incoming.set(link.alias, link);
      const present = current.get(link.alias);
      if (!present) result.added++;
      else if (present.name === link.name && present.target === link.target) result.unchanged++;
      else result.existing.push(link.alias);
    });
    if (mode !== 'preview') {
      for (const [alias, link] of incoming) if (mode === 'replace' || !current.has(alias)) current.set(alias, link);
      this.#save([...current.values()]);
    }
    return result;
  }
}
