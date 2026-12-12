#!/usr/bin/env node
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Single-process production server launcher for Render Free (0.1 CPU / 512 MB RAM).
 * Runs the pre-compiled ESM bundle dist-server/server.mjs directly inside this Node process
 * so there is zero child-process overhead, zero tsx/TypeScript runtime memory, and zero Vite load.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.DISABLE_VITE_MIDDLEWARE = process.env.DISABLE_VITE_MIDDLEWARE || 'true';
process.env.HOST = process.env.HOST || '0.0.0.0';

const rootDir = process.cwd();
const compiledEntry = path.resolve(rootDir, 'dist-server', 'server.mjs');

async function ensureCompiledBundle() {
  if (fs.existsSync(compiledEntry)) {
    return;
  }
  // Fallback for local `npm run start:server` without a prior `npm run build:server`
  const esbuild = await import('esbuild');
  fs.mkdirSync(path.dirname(compiledEntry), { recursive: true });
  await esbuild.build({
    entryPoints: [path.resolve(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    target: 'node22',
    outfile: compiledEntry,
  });
}

try {
  await ensureCompiledBundle();
  const mod = await import(pathToFileURL(compiledEntry).href);
  if (typeof mod.bootVGrandServer === 'function') {
    await mod.bootVGrandServer();
  } else if (typeof mod.startVGrandServer === 'function') {
    await mod.startVGrandServer();
  } else {
    throw new Error('Compiled server bundle missing bootVGrandServer export');
  }
} catch (err) {
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'error',
      event: 'start_server_failed',
      error: err instanceof Error ? err.message : String(err),
    })
  );
  process.exit(1);
}
