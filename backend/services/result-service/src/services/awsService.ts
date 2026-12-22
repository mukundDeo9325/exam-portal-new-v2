import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { AppConfig } from '../config';
import { logger } from '../logger';

export interface IAwsNotifier {
  uploadExportToS3(key: string, body: Buffer, contentType: string): Promise<void>;
  publishAdminAlert(subject: string, message: string): Promise<void>;
}

export class AwsService implements IAwsNotifier {
  private readonly s3Client: S3Client | null;
  private readonly snsClient: SNSClient | null;

  constructor(private readonly config: AppConfig) {
    this.s3Client = config.s3Bucket ? new S3Client({ region: config.awsRegion }) : null;
    this.snsClient = config.snsTopicArn ? new SNSClient({ region: config.awsRegion }) : null;
  }

  async uploadExportToS3(key: string, body: Buffer, contentType: string): Promise<void> {
    if (!this.s3Client || !this.config.s3Bucket) return;
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.config.s3Bucket,
          Key: key,
          Body: body,
          ContentType: contentType
        })
      );
      logger.info({ bucket: this.config.s3Bucket, key }, 'Export copied to S3');
    } catch (err) {
      logger.error(
        { key, err: err instanceof Error ? err.message : String(err) },
        'S3 export upload failed; continuing without failing request'
      );
    }
  }

  async publishAdminAlert(subject: string, message: string): Promise<void> {
    if (!this.snsClient || !this.config.snsTopicArn) return;
    try {
      await this.snsClient.send(
        new PublishCommand({
          TopicArn: this.config.snsTopicArn,
          Subject: subject.slice(0, 100),
          Message: message
        })
      );
      logger.info({ topic: this.config.snsTopicArn, subject }, 'Published SNS notification');
    } catch (err) {
      logger.error(
        { subject, err: err instanceof Error ? err.message : String(err) },
        'SNS publish failed; continuing without failing request'
      );
    }
  }
}
