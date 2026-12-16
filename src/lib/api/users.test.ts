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

const PUBLIC_URL = 'http://localhost:9000/public';
const profile = (image: File | string | null) => ({
  name: 'Ana',
  email: 'ana@example.com',
  image,
  watchCountry: 'ES' as const,
  streamingProviderIds: [] as number[],
});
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
    const file = new File(['x'], 'me.png', { type: 'image/png' });

    await expect(updateUser({ ...profile(file), name: '' })).rejects.toThrow();

    expect(mocks.uploadFile).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it('uploads a new file under a uuid key keeping its extension', async () => {
    const file = new File(['x'], 'me.photo.PNG', { type: 'image/png' });

    const result = await updateUser(profile(file));

    expect(mocks.uploadFile).toHaveBeenCalledWith({ file, key: 'fixed-uuid.PNG', bucket: 'users' });
    expect(mocks.deleteFile).not.toHaveBeenCalled(); // nothing to clean up
    expect(result.image).toBe(`${PUBLIC_URL}/users/fixed-uuid.PNG`);
  });

  it('deletes the previous image (by its storage key) after uploading the new one', async () => {
    mocks.user.findUnique.mockResolvedValue({ id: 'u1', image: `${PUBLIC_URL}/users/old-key.jpg` });
    const order: string[] = [];
    mocks.uploadFile.mockImplementation(async () => order.push('upload'));
    mocks.deleteFile.mockImplementation(async () => order.push('delete'));

    await updateUser(profile(new File(['x'], 'new.jpg')));

    expect(mocks.deleteFile).toHaveBeenCalledWith({ key: 'old-key.jpg', bucket: 'users' });
    expect(order).toEqual(['upload', 'delete']);
  });

  it('does not save anything if the upload fails', async () => {
    mocks.uploadFile.mockRejectedValue(new Error('s3 down'));
    await expect(updateUser(profile(new File(['x'], 'new.jpg')))).rejects.toThrow('s3 down');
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
