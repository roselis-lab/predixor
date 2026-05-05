#!/usr/bin/env node
/**
 * CLI: predixor serve <model.yaml> | predixor build <model.yaml>
 */
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';
import { loadYamlFromPath } from '../src/load.js';
import { loadAndValidate } from '../src/validate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distPkgDir = join(rootDir, 'dist-pkg');

function printValidationErrors(schemaError, validationErrors) {
  if (schemaError) {
    console.error('Schema validation failed:');
    console.error(schemaError.format?.() || schemaError.message);
    if (schemaError.errors) {
      schemaError.errors.forEach((e) => console.error('  -', e.path?.join?.('.') || e.path, e.message));
    }
    return;
  }
  if (validationErrors?.length) {
    console.error('Validation errors:');
    validationErrors.forEach(({ path: p, message }) => console.error(`  ${p}: ${message}`));
  }
}

function ensureDistPkg() {
  if (existsSync(join(distPkgDir, 'index.html'))) return Promise.resolve();
  console.log('Building frontend (first time)...');
  return new Promise((res, rej) => {
    const child = spawn('npx', ['vite', 'build', '--config', 'vite.config.pkg.cjs'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
    });
    child.on('exit', (code) => (code === 0 ? res() : rej(new Error(`vite build exited ${code}`))));
  });
}

async function serve(modelPath) {
  const pathResolved = resolve(process.cwd(), modelPath);
  if (!existsSync(pathResolved)) {
    console.error('File not found:', pathResolved);
    process.exit(1);
  }

  let raw;
  try {
    raw = loadYamlFromPath(pathResolved);
  } catch (e) {
    console.error('Failed to read/parse YAML:', e.message);
    process.exit(1);
  }

  const result = loadAndValidate(raw);
  const validationErrors = result.schemaError
    ? [{ path: 'schema', message: result.schemaError.message }]
    : (result.validationErrors || []);

  if (!result.success) {
    printValidationErrors(result.schemaError, result.validationErrors);
    if (!result.data) process.exit(1);
  }

  await ensureDistPkg().catch((e) => {
    console.error('Frontend build failed:', e.message);
    process.exit(1);
  });

  const { startServer } = await import('../server.js');
  await startServer(result.data || raw, distPkgDir, pathResolved, { validationErrors });
}

async function build(modelPath) {
  const pathResolved = resolve(process.cwd(), modelPath);
  if (!existsSync(pathResolved)) {
    console.error('File not found:', pathResolved);
    process.exit(1);
  }

  let raw;
  try {
    raw = loadYamlFromPath(pathResolved);
  } catch (e) {
    console.error('Failed to read/parse YAML:', e.message);
    process.exit(1);
  }

  const result = loadAndValidate(raw);
  if (!result.success) {
    printValidationErrors(result.schemaError, result.validationErrors);
    process.exit(1);
  }

  await ensureDistPkg().catch((e) => {
    console.error('Frontend build failed:', e.message);
    process.exit(1);
  });

  const { buildStatic } = await import('../build.js');
  await buildStatic(result.data, rootDir);
  console.log('Static site written to dist/');
}

const [cmd, modelPath] = process.argv.slice(2);
if (cmd === 'serve') {
  if (!modelPath) {
    console.error('Usage: predixor serve <model.yaml>');
    process.exit(1);
  }
  serve(modelPath).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else if (cmd === 'build') {
  if (!modelPath) {
    console.error('Usage: predixor build <model.yaml>');
    process.exit(1);
  }
  build(modelPath).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  console.error('Usage: predixor serve <model.yaml>  |  predixor build <model.yaml>');
  process.exit(1);
}
