import * as esbuild from 'esbuild';
import { chmodSync } from 'node:fs';

await esbuild.build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist/cli.js',
  external: ['playwright', 'ajv', 'js-tiktoken'],
  banner: { js: '#!/usr/bin/env node' },
  sourcemap: true,
  logLevel: 'info',
});

await esbuild.build({
  entryPoints: ['src/renderer/main.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/renderer.js',
  sourcemap: true,
  logLevel: 'info',
});

chmodSync('dist/cli.js', 0o755);
