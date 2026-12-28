import fs from 'node:fs';
import { parseEnv } from 'node:util';
import { loadConfig, readVariable } from '../src/config.mjs';
import { ConfigError } from '../src/errors.mjs';

const WAIT = 30_000;

// Talks to a running Slash-Links through the same API as its pages.
export class Client {
  constructor(env = process.env) {
    const file = env.SLASH_LINKS_ENV_FILE?.trim();
    let saved = {};
    if (file) {
      try { saved = parseEnv(fs.readFileSync(file, 'utf8')); }
      catch { throw new ConfigError('SLASH_LINKS_ENV_FILE could not be read.'); }
    }
    const url = readVariable(env, 'SLASH_LINKS_URL') ?? readVariable(saved, 'SLASH_LINKS_URL');
    // API_KEY only counts in the chosen file. Among the variables of this program it could belong to something else.
    this.key = readVariable(env, 'SLASH_LINKS_API_KEY') ?? readVariable(saved, 'SLASH_LINKS_API_KEY') ?? readVariable(saved, 'API_KEY');
    try { this.origin = url && loadConfig({ BASE_URL: url }).origin; }
    catch (error) { throw new ConfigError(error.message.replace('BASE_URL', 'SLASH_LINKS_URL')); }
  }

  async fetch(url, options = {}) {
    // A redirect is never followed, so the key cannot end up at another address.
    try { return await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(WAIT), ...options }); }
    catch (error) {
      const reason = error.name === 'TimeoutError' ? 'it did not answer in time' : error.cause?.code ?? error.message;
      throw new Error(`Could not reach ${new URL(url).origin}: ${reason}.`);
    }
  }

  async call(method, path, body, type = 'application/json') {
    if (!this.origin) throw new Error('No Slash-Links is connected yet. Set SLASH_LINKS_URL to its manager address in the settings of this MCP server. prepare_install works without one.');
    const response = await this.fetch(this.origin + path, {
      method,
      headers: {
        accept: 'application/json', origin: this.origin,
        ...(this.key ? { authorization: `Bearer ${this.key}` } : {}),
        ...(body === undefined ? {} : { 'content-type': type })
      },
      ...(body === undefined ? {} : { body: type === 'application/json' ? JSON.stringify(body) : body })
    });
    let data = null;
    try { data = JSON.parse(await response.text()); } catch { /* Not from Slash-Links. */ }
    if (response.ok && data) return data;
    const failure = message => Object.assign(new Error(message), { status: response.status });
    if (typeof data?.error !== 'string') {
      const location = response.headers.get('location');
      const target = location && URL.canParse(location, this.origin) ? ` It sent this request on to ${new URL(location, this.origin).origin}.` : '';
      throw failure(`${this.origin} answered with status ${response.status}, but not as Slash-Links.${target} Check SLASH_LINKS_URL, and whether a proxy in front of it asks for its own sign-in.`);
    }
    if (response.status === 401) {
      throw failure(this.key
        ? 'Slash-Links did not accept the API key. It may have been replaced or removed under Settings, Sign-in, or API_KEY on the container is different. Version 1.0.0 has no API keys.'
        : 'This Slash-Links needs a sign-in. The person who runs it can create an API key under Settings, Sign-in, and save it as SLASH_LINKS_API_KEY in the env file of this MCP server.');
    }
    throw failure(data.error);
  }

  async customCode() {
    try { return await this.call('GET', '/api/custom'); }
    catch (error) {
      if (error.status !== 404) throw error;
      // Version 1.0.0 only has the files that the page loads.
      const [css, js] = await Promise.all(['css', 'js'].map(async kind => {
        const response = await this.fetch(`${this.origin}/custom.${kind}`);
        if (!response.ok) throw new Error(`The custom ${kind === 'css' ? 'CSS' : 'JavaScript'} could not be read.`);
        return response.text();
      }));
      return { css, js };
    }
  }
}
