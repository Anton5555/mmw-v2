import { describe, expect, it } from 'vitest';
import {
  DEV_PROJECT_REF,
  PROD_PROJECT_REF,
  assertPreviewDatabase,
  assertPreviewStorage,
  decideMigration,
} from '../../scripts/db/db-projects.mjs';

const dbUrl = (ref: string) =>
  `postgresql://postgres.${ref}:pw@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;
const prod = dbUrl(PROD_PROJECT_REF);
const dev = dbUrl(DEV_PROJECT_REF);
const local = 'postgresql://postgres:pw@localhost:5433/mmw_dev';

describe('assertPreviewDatabase (db guard)', () => {
  it('db guard refuses the production database on a preview', () => {
    expect(() => assertPreviewDatabase('preview', prod)).toThrow(/producci/i);
  });

  it('db guard allows it in production', () => {
    expect(() => assertPreviewDatabase('production', prod)).not.toThrow();
  });

  it('allows the dev database on a preview and any database locally', () => {
    expect(() => assertPreviewDatabase('preview', dev)).not.toThrow();
    expect(() => assertPreviewDatabase(undefined, local)).not.toThrow();
  });
});

describe('decideMigration (vercel-migrate)', () => {
  it('runs migrate deploy in production', () => {
    expect(
      decideMigration({ vercelEnv: 'production', databaseUrl: prod, directUrl: prod }).action
    ).toBe('migrate');
  });

  it('on preview refuses a production URL', () => {
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: prod, directUrl: prod }).action).toBe('refuse');
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: dev, directUrl: prod }).action).toBe('refuse');
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: prod, directUrl: dev }).action).toBe('refuse');
  });

  it('on preview refuses an unknown host', () => {
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: local, directUrl: local }).action).toBe('refuse');
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: dev, directUrl: undefined }).action).toBe('refuse');
  });

  it('on preview migrates the dev ref', () => {
    expect(decideMigration({ vercelEnv: 'preview', databaseUrl: dev, directUrl: dev }).action).toBe('migrate');
  });

  it('does nothing elsewhere', () => {
    expect(decideMigration({ vercelEnv: undefined, databaseUrl: prod, directUrl: prod }).action).toBe('skip');
    expect(decideMigration({ vercelEnv: 'development', databaseUrl: local, directUrl: local }).action).toBe('skip');
  });
});

describe('assertPreviewStorage (storage guard)', () => {
  const prodStorage = `https://${PROD_PROJECT_REF}.supabase.co/storage/v1/s3`;
  const devStorage = `https://${DEV_PROJECT_REF}.supabase.co/storage/v1/s3`;

  it.each([
    { storageEndpoint: prodStorage, storagePublicUrl: devStorage },
    { storageEndpoint: devStorage, storagePublicUrl: prodStorage },
  ])('refuses production storage on a preview %#', (urls) => {
    expect(() => assertPreviewStorage('preview', urls)).toThrow(/producci/i);
  });

  it('allows production storage in production and dev storage on a preview', () => {
    const urls = { storageEndpoint: prodStorage, storagePublicUrl: prodStorage };
    expect(() => assertPreviewStorage('production', urls)).not.toThrow();
    expect(() =>
      assertPreviewStorage('preview', { storageEndpoint: devStorage, storagePublicUrl: devStorage })
    ).not.toThrow();
  });
});

describe('decideMigration refuses production storage on a preview', () => {
  const ok = { vercelEnv: 'preview', databaseUrl: dev, directUrl: dev };
  const prodUrl = `https://${PROD_PROJECT_REF}.supabase.co`;

  it.each(['storageEndpoint', 'storagePublicUrl', 'supabaseUrl'])('refuses %s pointing at production', (key) => {
    expect(decideMigration({ ...ok, [key]: prodUrl }).action).toBe('refuse');
  });

  it('migrates when the storage vars point at the dev project', () => {
    const devUrl = `https://${DEV_PROJECT_REF}.supabase.co`;
    expect(
      decideMigration({ ...ok, storageEndpoint: devUrl, storagePublicUrl: devUrl, supabaseUrl: devUrl }).action
    ).toBe('migrate');
  });
});
