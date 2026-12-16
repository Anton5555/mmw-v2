import { headers } from 'next/headers';
import { ProfileFormValues, profileFormSchema } from '../validations/users';
import { prisma } from '@/lib/db';
import { auth } from '../auth';
import { deleteFile, uploadFile } from '../utils/s3';
import { env } from '@/env';
import { getStreamingProviderOptions } from '@/lib/api/watch-availability';

export const updateUser = async (data: ProfileFormValues) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) throw new Error('No session found');

  // Validate before any upload so bad input never leaves an orphan image.
  const name = profileFormSchema.shape.name.parse(data.name);
  const watchCountry = profileFormSchema.shape.watchCountry.parse(
    data.watchCountry
  );

  const requestedProviderIds = profileFormSchema.shape.streamingProviderIds.parse(
    data.streamingProviderIds ?? []
  );

  const userId = session.user.id;

  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!currentUser) throw new Error('User not found');

  // Keep only services offered in the saved country. If TMDB's list could not be
  // loaded, an id the member already had is kept rather than wiped by an outage.
  const { options, tmdbAvailable } = await getStreamingProviderOptions(watchCountry);
  const offered = new Set(options.map((option) => option.id));
  const alreadySaved = new Set(currentUser.streamingProviderIds);
  const streamingProviderIds = [...new Set(requestedProviderIds)].filter(
    (id) => offered.has(id) || (!tmdbAvailable && alreadySaved.has(id))
  );

  let imageUrl = currentUser.image;

  if (data.image instanceof File) {
    const fileExtension = data.image.name.split('.').pop();
    const newImageKey = `${crypto.randomUUID()}.${fileExtension}`;
    const newImageUrl = `${env.STORAGE_PUBLIC_URL}/users/${newImageKey}`;

    await uploadFile({
      file: data.image,
      key: newImageKey,
      bucket: 'users',
    });

    if (currentUser.image) {
      const oldImageKey = currentUser.image.replace(
        `${env.STORAGE_PUBLIC_URL}/users/`,
        ''
      );

      await deleteFile({
        key: oldImageKey,
        bucket: 'users',
      });
    }

    imageUrl = newImageUrl;
  }

  const result = await prisma.user.update({
    where: { id: userId },
    data: {
      name,
      image: imageUrl,
      watchCountry,
      streamingProviderIds,
    },
  });

  return result;
};

/** Members an admin can pick as the owner of a list (not banned), by name. */
export const getUsersForPicker = async () => {
  return await prisma.user.findMany({
    where: { OR: [{ banned: false }, { banned: null }] },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
};
