import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  EnvironmentError,
  parseEnvironment,
  postgresUrlForRole,
  resolveAppEnvironment,
  serviceOrigin,
} from './index.js';

describe('resolveAppEnvironment', () => {
  it('treats a missing or blank value as production', () => {
    expect(resolveAppEnvironment({})).toBe('production');
    expect(resolveAppEnvironment({ APP_ENV: ' ' })).toBe('production');
  });

  it('rejects unknown values', () => {
    expect(() => resolveAppEnvironment({ APP_ENV: 'dev' })).toThrow(EnvironmentError);
  });
});

describe('parseEnvironment', () => {
  it('names bad variables without printing their values', () => {
    const schema = z.object({ API_DATABASE_URL: postgresUrlForRole('platform_api') });
    const secret = 'postgres://postgres:hunter2@db.example.com/postgres';
    try {
      parseEnvironment('api', schema, { API_DATABASE_URL: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentError);
      expect((error as Error).message).toContain('API_DATABASE_URL');
      expect((error as Error).message).not.toContain('hunter2');
    }
  });
});

describe('fields', () => {
  it('accepts only the expected database role', () => {
    const field = postgresUrlForRole('platform_api');
    expect(field.safeParse('postgres://platform_api:x@localhost/db').success).toBe(true);
    expect(field.safeParse('postgres://platform_api.ref:x@pooler/db').success).toBe(true);
    expect(field.safeParse('postgres://postgres:x@localhost/db').success).toBe(false);
    expect(field.safeParse('postgres://platform_api_evil:x@localhost/db').success).toBe(false);
    expect(field.safeParse('not a url').success).toBe(false);
  });

  it('requires https except on loopback', () => {
    expect(serviceOrigin.parse('http://localhost:4000/')).toBe('http://localhost:4000');
    expect(serviceOrigin.safeParse('http://api.example.com').success).toBe(false);
    expect(serviceOrigin.safeParse('https://api.example.com/path').success).toBe(false);
    expect(serviceOrigin.safeParse('javascript:alert(1)').success).toBe(false);
  });
});
