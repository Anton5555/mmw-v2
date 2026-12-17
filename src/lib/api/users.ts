import { headers } from 'next/headers';
import { ProfileFormValues, profileFormSchema } from '../validations/users';
import { prisma } from '@/lib/db';
import { auth } from '../auth';
import { deleteFile, uploadFile } from '../utils/s3';
import { env } from '@/env';
import {
  AVATAR_MAX_BYTES,
  AvatarValidationError,
  detectImageType,
} from '@/lib/uploads/avatar';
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
    // The server decides what the file is: size first, then magic bytes. The
    // name and `file.type` come from the client and are ignored.
    if (data.image.size > AVATAR_MAX_BYTES) throw new AvatarValidationError('size');

    const bytes = new Uint8Array(await data.image.arrayBuffer());
    if (bytes.length > AVATAR_MAX_BYTES) throw new AvatarValidationError('size');

    const detected = detectImageType(bytes);
    if (!detected) throw new AvatarValidationError('type');

    const newImageKey = `${userId}/${crypto.randomUUID()}.${detected.ext}`;
    const newImageUrl = `${env.STORAGE_PUBLIC_URL}/users/${newImageKey}`;

    await uploadFile({
      body: Buffer.from(bytes),
      contentType: detected.contentType,
      key: newImageKey,
      bucket: 'users',
    });

    // Delete only objects in this member's own folder. `User.image` is a plain
    // string, so a prefix check on the bucket alone would let a planted URL
    // point at someone else's file. Old flat keys and Google URLs are left alone.
    const ownPrefix = `${env.STORAGE_PUBLIC_URL}/users/${userId}/`;
    if (currentUser.image?.startsWith(ownPrefix)) {
      await deleteFile({
        key: currentUser.image.slice(`${env.STORAGE_PUBLIC_URL}/users/`.length),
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
