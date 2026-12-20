import { S3Client } from '@aws-sdk/client-s3';
import { env } from '@/env';
import { assertPreviewStorage } from '../../../scripts/db/db-projects.mjs';

const getS3Client = () => {
  const { STORAGE_ENDPOINT, REGION, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY } =
    env;

  assertPreviewStorage(process.env.VERCEL_ENV, {
    storageEndpoint: STORAGE_ENDPOINT,
    storagePublicUrl: env.STORAGE_PUBLIC_URL,
  });

  return new S3Client({
    forcePathStyle: true,
    endpoint: STORAGE_ENDPOINT,
    region: REGION,
    credentials: {
      accessKeyId: STORAGE_ACCESS_KEY as string,
      secretAccessKey: STORAGE_SECRET_KEY as string,
    },
  });
};

type UploadFileProps = {
  body: Buffer;
  contentType: string;
  key: string;
  bucket: string;
};

export const uploadFile = async ({
  body,
  contentType,
  key,
  bucket,
}: UploadFileProps) => {
  const client = getS3Client();
  const { PutObjectCommand } = await import('@aws-sdk/client-s3');

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
    ACL: 'public-read',
  });

  return client.send(command);
};

type DeleteFileProps = {
  key: string;
  bucket: string;
};

export const deleteFile = async ({ key, bucket }: DeleteFileProps) => {
  try {
    const client = getS3Client();
    const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');

    const command = new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return await client.send(command);
  } catch (error) {
    console.error('Error deleting file from S3:', error);
    throw new Error(
      `Failed to delete file ${key}: ${
        error instanceof Error ? error.message : 'Unknown error'
      }`
    );
  }
};
