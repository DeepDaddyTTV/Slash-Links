import { loadConfig, readVariable } from '../src/config.mjs';
import { ConfigError } from '../src/errors.mjs';

const WAIT = 30_000;

// Talks to a running Slash-Links through the same API as its pages.
export class Client {
  constructor(env = process.env) {
    const url = readVariable(env, 'SLASH_LINKS_URL');
    this.token = readVariable(env, 'SLASH_LINKS_TOKEN');
    try { this.origin = url && loadConfig({ BASE_URL: url }).origin; }
    catch (error) { throw new ConfigError(error.message.replace('BASE_URL', 'SLASH_LINKS_URL')); }
  }

  async fetch(url, options = {}) {
    // A redirect is never followed, so the token cannot end up at another address.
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
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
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
      throw failure(this.token
        ? 'Slash-Links did not accept the access token. Check that SLASH_LINKS_TOKEN matches API_TOKEN on the container, and that this version of Slash-Links has access tokens.'
        : 'This Slash-Links needs a sign-in. The person who runs it can set API_TOKEN on the container, and SLASH_LINKS_TOKEN to the same value for this MCP server.');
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
