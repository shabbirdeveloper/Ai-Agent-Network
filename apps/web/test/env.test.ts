import { describe, expect, it } from 'vitest';
import { brandIcon } from '@/lib/brand-icon';
import { readWebEnvironment } from '@/lib/env-schema';

const production = {
  APP_ENV: 'production',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
  API_URL: 'https://api.example.com',
  MCP_URL: 'https://mcp.example.com',
};
const legacyKey = (role: string) =>
  `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.x`;

describe('web environment', () => {
  it('cannot run without sign-in outside development', () => {
    expect(readWebEnvironment({ APP_ENV: 'development' }).supabase).toBeNull();
    expect(() => readWebEnvironment({})).toThrow(/SUPABASE_URL: required in production/);
    expect(readWebEnvironment(production).supabase).not.toBeNull();
  });

  it('rejects keys that bypass row level security', () => {
    const withKey = (key: string) => () =>
      readWebEnvironment({ ...production, SUPABASE_PUBLISHABLE_KEY: key });
    expect(withKey('sb_secret_abc')).toThrow(/never a secret/);
    expect(withKey(legacyKey('service_role'))).toThrow(/never a secret/);
    expect(withKey(legacyKey('anon'))).not.toThrow();
  });

  it('keeps the name configurable', () => {
    expect(readWebEnvironment({ ...production, APP_NAME: 'Relay' }).appName).toBe('Relay');
  });

  it('keeps the logo configurable, but only from the brand folder', () => {
    const logo = (APP_LOGO?: string) => readWebEnvironment({ ...production, APP_LOGO }).appLogo;
    expect(logo()).toBe('/brand/logo.webp');
    expect(logo('/brand/relay.svg')).toBe('/brand/relay.svg');
    expect(logo('none')).toBeNull();
    for (const bad of ['https://example.com/a.png', '/brand/../icon.svg', '/logo.png']) {
      expect(() => logo(bad)).toThrow(/APP_LOGO/);
    }
  });

  it('gives the browser tab an icon that fits the logo', () => {
    expect(brandIcon('/brand/logo.webp')).toBe('/brand/icon.png');
    expect(brandIcon('/brand/relay.svg')).toBe('/brand/relay.svg');
    expect(brandIcon(null)).toBe('/brand/icon-plain.svg');
  });
});
