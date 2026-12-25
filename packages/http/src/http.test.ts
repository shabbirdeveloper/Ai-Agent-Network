import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createLogger,
  createServiceApp,
  errorHandler,
  healthRouter,
  limitRequests,
  notFound,
} from './index.js';

const logger = createLogger('test', 'silent');
let server: Server;
let base: string;

beforeAll(async () => {
  const app = createServiceApp(logger, 0);
  app.use(
    healthRouter({
      service: 'test',
      logger,
      dependencies: { good: () => Promise.resolve(), off: null },
    }),
  );
  app.use(
    '/broken',
    healthRouter({
      service: 'broken',
      logger,
      dependencies: { bad: () => Promise.reject(new Error('password=hunter2')) },
    }),
  );
  app.get('/boom', () => {
    throw new Error('internal detail');
  });
  app.get('/limited', limitRequests(2), (_req, res) => {
    res.json({ ok: true });
  });
  app.post('/json', express.json({ limit: '1kb' }), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(notFound, errorHandler());
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe('health', () => {
  it('reports liveness and degraded readiness', async () => {
    expect((await fetch(`${base}/health/live`)).status).toBe(200);
    const ready = await fetch(`${base}/health/ready`);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({
      status: 'degraded',
      service: 'test',
      checks: { good: 'ok', off: 'not_configured' },
    });
  });

  it('returns 503 without leaking why a dependency failed', async () => {
    const response = await fetch(`${base}/broken/health/ready`);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('hunter2');
  });
});

describe('errors', () => {
  it('hides internal messages and returns a request id', async () => {
    const response = await fetch(`${base}/boom`);
    const text = await response.text();
    expect(response.status).toBe(500);
    expect(text).not.toContain('internal detail');
    expect(text).toContain(response.headers.get('x-request-id'));
  });

  it('answers unknown paths, bad JSON, large bodies and floods with JSON errors', async () => {
    const post = (body: string) =>
      fetch(`${base}/json`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await post('{')).status).toBe(400);
    expect((await post(JSON.stringify('x'.repeat(2_000)))).status).toBe(413);
    const statuses = [];
    for (let i = 0; i < 3; i += 1) statuses.push((await fetch(`${base}/limited`)).status);
    expect(statuses).toEqual([200, 200, 429]);
  });

  it('sends security headers and hides the framework', async () => {
    const { headers } = await fetch(`${base}/health/live`);
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-powered-by')).toBeNull();
  });
});
