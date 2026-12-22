import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AppConfig } from '../config';
import { logger } from '../logger';

export interface IS3Uploader {
  uploadIfConfigured(key: string, body: Buffer, contentType: string): Promise<void>;
}

export class S3Service implements IS3Uploader {
  private readonly client: S3Client | null;

  constructor(private readonly config: AppConfig) {
    this.client = config.s3Bucket ? new S3Client({ region: config.awsRegion }) : null;
  }

  async uploadIfConfigured(key: string, body: Buffer, contentType: string): Promise<void> {
    if (!this.client || !this.config.s3Bucket) return;
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.s3Bucket,
          Key: key,
          Body: body,
          ContentType: contentType
        })
      );
      logger.info({ bucket: this.config.s3Bucket, key }, 'Uploaded import archive to S3');
    } catch (err) {
      logger.error(
        { key, err: err instanceof Error ? err.message : String(err) },
        'Failed to upload file to S3; continuing without failing request'
      );
    }
  }
}
