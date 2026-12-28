#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ConfigError } from '../src/errors.mjs';
import { Client } from './client.mjs';
import { createServer } from './server.mjs';

try {
  const client = new Client(process.env);
  serveStdio(() => createServer(client));
} catch (error) {
  console.error(error instanceof ConfigError ? `Configuration problem: ${error.message}` : error);
  process.exitCode = 1;
}
