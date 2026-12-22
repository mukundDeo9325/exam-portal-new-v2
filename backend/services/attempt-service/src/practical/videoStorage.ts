import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export interface PresignedUpload {
  url: string;
  fields: Record<string, string>;
}

export interface IVideoStorage {
  createUpload(key: string, contentType: string): Promise<PresignedUpload>;
  stat(key: string): Promise<{ size: number; versionId: string | null } | null>;
  createViewUrl(key: string, versionId: string | null, fileName: string, download: boolean): Promise<string>;
}

export class S3VideoStorage implements IVideoStorage {
  private readonly client: S3Client;

  constructor(
    private readonly bucket: string,
    region: string
  ) {
    this.client = new S3Client({ region });
  }

  // The browser uploads straight to S3, so large files never pass through this service.
  // S3 itself enforces the size limit and content type through the signed policy.
  async createUpload(key: string, contentType: string): Promise<PresignedUpload> {
    return createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, MAX_VIDEO_BYTES],
        ['eq', '$Content-Type', contentType]
      ],
      Fields: { 'Content-Type': contentType },
      Expires: 15 * 60
    });
  }

  async stat(key: string) {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: Number(head.ContentLength || 0), versionId: head.VersionId || null };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      // Without s3:ListBucket, S3 answers 403 (not 404) for a missing object.
      if (status === 404 || status === 403) return null;
      throw err;
    }
  }

  async createViewUrl(key: string, versionId: string | null, fileName: string, download: boolean) {
    const disposition = `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        VersionId: versionId || undefined,
        ResponseContentDisposition: disposition
      }),
      { expiresIn: 15 * 60 }
    );
  }
}
