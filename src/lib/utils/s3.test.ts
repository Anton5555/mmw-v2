import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROD_PROJECT_REF } from '../../../scripts/db/db-projects.mjs';

const send = vi.fn();
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(function () {
    return { send };
  }),
  PutObjectCommand: vi.fn(),
  DeleteObjectCommand: vi.fn(),
}));

const prodStorage = `https://${PROD_PROJECT_REF}.supabase.co/storage/v1/s3`;

const load = async (vercelEnv: string, endpoint: string, publicUrl: string) => {
  vi.resetModules();
  vi.stubEnv('VERCEL_ENV', vercelEnv);
  vi.stubEnv('STORAGE_ENDPOINT', endpoint);
  vi.stubEnv('STORAGE_PUBLIC_URL', publicUrl);
  return import('./s3');
};

const upload = (mod: typeof import('./s3')) =>
  mod.uploadFile({ body: Buffer.from('x'), contentType: 'image/png', key: 'k', bucket: 'b' });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('s3 storage guard', () => {
  it('refuses production storage on a preview', async () => {
    const mod = await load('preview', prodStorage, 'https://cdn.example.com');
    await expect(upload(mod)).rejects.toThrow(/producci/i);
    const mod2 = await load('preview', 'https://dev.example.com', prodStorage);
    await expect(upload(mod2)).rejects.toThrow(/producci/i);
    expect(send).not.toHaveBeenCalled();
  });

  it('allows production storage in production', async () => {
    const mod = await load('production', prodStorage, prodStorage);
    await upload(mod);
    expect(send).toHaveBeenCalled();
  });
});
