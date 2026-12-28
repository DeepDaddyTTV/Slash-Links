// A local proxy that answers every site itself, so no test request leaves this Mac.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import tls from 'node:tls';
import os from 'node:os';
import path from 'node:path';

export async function startProxy() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-proxy-'));
  const key = path.join(folder, 'key.pem'), cert = path.join(folder, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const secureContext = tls.createSecureContext({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  fs.rmSync(folder, { recursive: true });

  const requests = [];
  const site = http.createServer((request, response) => {
    requests.push(`${request.socket.encrypted ? 'https' : 'http'}://${request.headers.host}${request.url}`);
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<!doctype html><title>test</title><p>test</p>');
  });
  const proxy = http.createServer((request, response) => site.emit('request', request, response));
  proxy.on('connect', (request, socket) => {
    socket.on('error', () => {});
    socket.write('HTTP/1.1 200 OK\r\n\r\n');
    if (request.url.endsWith(':443')) {
      const secure = new tls.TLSSocket(socket, { isServer: true, secureContext });
      secure.on('error', () => {});
      site.emit('connection', secure);
    } else site.emit('connection', socket);
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  return { port: proxy.address().port, requests, close: () => { proxy.closeAllConnections(); proxy.close(); } };
}
