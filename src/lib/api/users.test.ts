import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  user: { findUnique: vi.fn(), update: vi.fn() },
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
  getStreamingProviderOptions: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('../auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({ prisma: { user: mocks.user } }));
vi.mock('@/lib/api/watch-availability', () => ({
  getStreamingProviderOptions: mocks.getStreamingProviderOptions,
}));
vi.mock('../utils/s3', () => ({ uploadFile: mocks.uploadFile, deleteFile: mocks.deleteFile }));
vi.spyOn(crypto, 'randomUUID').mockReturnValue('fixed-uuid' as ReturnType<typeof crypto.randomUUID>);

import { updateUser } from './users';
import { AVATAR_MAX_BYTES, AvatarValidationError } from '@/lib/uploads/avatar';

const PUBLIC_URL = 'http://localhost:9000/public';
const profile = (image: File | string | null) => ({
  name: 'Ana',
  email: 'ana@example.com',
  image,
  watchCountry: 'ES' as const,
  streamingProviderIds: [] as number[],
});
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const pngFile = (name = 'me.png', type = 'image/png') =>
  new File([new Uint8Array(PNG_HEAD)], name, { type });
const option = (id: number) => ({ id, name: `P${id}`, logoPath: null, movieCount: 0 });

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: null, streamingProviderIds: [] });
  mocks.getStreamingProviderOptions.mockResolvedValue({ options: [], tmdbAvailable: true });
  mocks.user.update.mockImplementation(async ({ data }) => ({ id: 'u1', ...data }));
});

describe('updateUser', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(updateUser(profile(null))).rejects.toThrow('No session found');
  });

  it('fails if the user row is missing', async () => {
    mocks.user.findUnique.mockResolvedValue(null);
    await expect(updateUser(profile(null))).rejects.toThrow('User not found');
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('updates only the session user, keeping the current image when none is uploaded', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: 'https://cdn/old.png' });

    await updateUser(profile('https://cdn/old.png'));

    expect(mocks.uploadFile).not.toHaveBeenCalled();
    expect(mocks.deleteFile).not.toHaveBeenCalled();
    expect(mocks.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { name: 'Ana', image: 'https://cdn/old.png', watchCountry: 'ES', streamingProviderIds: [] },
    });
  });

  it('rejects a country outside the picker list', async () => {
    await expect(
      updateUser({ ...profile(null), watchCountry: 'XX' as never })
    ).rejects.toThrow();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('rejects an empty name before uploading anything', async () => {
    const file = pngFile();

    await expect(updateUser({ ...profile(file), name: '' })).rejects.toThrow();

    expect(mocks.uploadFile).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('uploads a valid PNG with the detected content type and a .png key', async () => {
    const file = pngFile('me.photo.JPG', 'image/jpeg'); // name and type lie; bytes win

    const result = await updateUser(profile(file));

    expect(mocks.uploadFile).toHaveBeenCalledWith({
      body: expect.any(Buffer),
      contentType: 'image/png',
      key: 'u1/fixed-uuid.png',
      bucket: 'users',
    });
    expect(mocks.deleteFile).not.toHaveBeenCalled(); // nothing to clean up
    expect(result.image).toBe(`${PUBLIC_URL}/users/u1/fixed-uuid.png`);
  });

  it('refuses an HTML file named avatar.png and uploads nothing', async () => {
    const html = new File(['<html><script>alert(1)</script></html>'], 'avatar.png', {
      type: 'image/png',
    });

    await expect(updateUser(profile(html))).rejects.toBeInstanceOf(AvatarValidationError);

    expect(mocks.uploadFile).not.toHaveBeenCalled();
    expect(mocks.deleteFile).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('refuses a file over 4 MB and uploads nothing', async () => {
    const big = new File([new Uint8Array(AVATAR_MAX_BYTES + 1)], 'big.png', { type: 'image/png' });

    await expect(updateUser(profile(big))).rejects.toMatchObject({
      message: 'La imagen no puede pesar más de 4 MB.',
    });

    expect(mocks.uploadFile).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('does not delete a planted URL pointing at another member\'s object', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: `${PUBLIC_URL}/users/u2/theirs.png` });

    await updateUser(profile(pngFile()));

    expect(mocks.deleteFile).not.toHaveBeenCalled();
  });

  it('does not delete an old flat-key image', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: `${PUBLIC_URL}/users/old-key.jpg` });

    await updateUser(profile(pngFile()));

    expect(mocks.deleteFile).not.toHaveBeenCalled();
  });

  it('does not pass a Google avatar URL to deleteFile', async () => {
    mocks.user.findUnique.mockResolvedValue({
      id: 'u1',
      image: 'https://lh3.googleusercontent.com/a/abc',
    });

    await updateUser(profile(pngFile()));

    expect(mocks.uploadFile).toHaveBeenCalled();
    expect(mocks.deleteFile).not.toHaveBeenCalled();
  });

  it('deletes the previous image (by its storage key) after uploading the new one', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: `${PUBLIC_URL}/users/u1/old-key.jpg` });
    const order: string[] = [];
    mocks.uploadFile.mockImplementation(async () => order.push('upload'));
    mocks.deleteFile.mockImplementation(async () => order.push('delete'));

    await updateUser(profile(pngFile('new.png')));

    expect(mocks.deleteFile).toHaveBeenCalledWith({ key: 'u1/old-key.jpg', bucket: 'users' });
    expect(order).toEqual(['upload', 'delete']);
  });

  it('does not save anything if the upload fails', async () => {
    mocks.uploadFile.mockRejectedValue(new Error('s3 down'));
    await expect(updateUser(profile(pngFile('new.png')))).rejects.toThrow('s3 down');
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('drops provider ids that are not offered in the saved country', async () => {
    mocks.getStreamingProviderOptions.mockResolvedValue({
      options: [option(8), option(337)],
      tmdbAvailable: true,
    });

    await updateUser({ ...profile(null), streamingProviderIds: [8, 999, 337] });

    expect(mocks.getStreamingProviderOptions).toHaveBeenCalledWith('ES');
    expect(mocks.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ streamingProviderIds: [8, 337] }),
      })
    );
  });

  it('an already-saved id survives a save made while TMDB is down', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: null, streamingProviderIds: [8, 11] });
    mocks.getStreamingProviderOptions.mockResolvedValue({
      options: [option(8)],
      tmdbAvailable: false,
    });

    // 11 is saved but missing only because TMDB failed; 999 is new and unknown.
    await updateUser({ ...profile(null), streamingProviderIds: [8, 11, 999] });

    expect(mocks.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ streamingProviderIds: [8, 11] }),
      })
    );
  });

  it('an unknown saved id is dropped when TMDB answered', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: null, streamingProviderIds: [11] });
    mocks.getStreamingProviderOptions.mockResolvedValue({
      options: [option(8)],
      tmdbAvailable: true,
    });

    await updateUser({ ...profile(null), streamingProviderIds: [8, 11] });

    expect(mocks.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ streamingProviderIds: [8] }),
      })
    );
  });
});
