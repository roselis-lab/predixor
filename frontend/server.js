/**
 * Fastify server: serves static frontend + GET /model.json with validated threat model JSON.
 */
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import open from 'open';

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function startServer(modelData, distPkgDir, _yamlPath, options = {}) {
  const port = options.port ?? 5174;
  const host = options.host ?? '127.0.0.1';
  const validationErrors = options.validationErrors || [];

  const fastify = Fastify({ logger: false });

  fastify.get('/model.json', (_req, reply) => {
    const payload = validationErrors.length ? { model: modelData, validationErrors } : modelData;
    reply.type('application/json').send(payload);
  });

  await fastify.register(fastifyStatic, {
    root: distPkgDir,
    prefix: '/',
  });

  fastify.setNotFoundHandler((_req, reply) => {
    reply.sendFile('index.html');
  });

  await fastify.listen({ port, host });
  const url = `http://${host}:${port}`;
  console.log(`Threat model visualizer: ${url}`);
  try {
    await open(url);
  } catch (_) {
    // open() may fail in headless env
  }
  return fastify;
}
