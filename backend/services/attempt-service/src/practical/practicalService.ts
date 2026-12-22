import crypto from 'crypto';
import { AuthTokenClaims } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { AttemptRecord, IAttemptRepository } from '../repositories/attemptRepository';
import { IPracticalRepository, PracticalAssignment } from './practicalRepository';
import { IVideoStorage, MAX_VIDEO_BYTES } from './videoStorage';

// Lets an upload that was still running when the timer hit zero finish and be recorded.
export const UPLOAD_GRACE_MS = 2 * 60_000;

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo'
};

function extensionOf(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (!fileName.includes('.') || !VIDEO_TYPES[ext]) {
    throw new AppError(422, 'UNSUPPORTED_VIDEO_TYPE', 'Upload an MP4, MOV, WEBM, MKV or AVI video');
  }
  return ext;
}

/** "Rahul Kumar Sharma" + mp4 -> "Rahul_Sharma.mp4" (first name and surname). */
export function buildVideoFileName(studentName: string, ext: string): string {
  const parts = studentName
    .normalize('NFC')
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}\p{M}\p{N}-]/gu, ''))
    .filter(Boolean);
  const chosen = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return `${chosen.join('_') || 'student'}.${ext}`;
}

function publicView(assignment: PracticalAssignment, open: boolean) {
  return {
    enabled: true as const,
    questionText: assignment.questionText,
    maxBytes: MAX_VIDEO_BYTES,
    open,
    upload: assignment.upload
      ? {
          fileName: assignment.upload.fileName,
          fileSize: assignment.upload.fileSize,
          uploadedAt: assignment.upload.uploadedAt
        }
      : null
  };
}

export class PracticalService {
  constructor(
    private readonly repo: IPracticalRepository,
    private readonly attemptRepo: IAttemptRepository,
    private readonly storage: IVideoStorage | null,
    private readonly nowFn: () => Date = () => new Date()
  ) {}

  private async ownAttempt(attemptId: string, user: AuthTokenClaims): Promise<AttemptRecord> {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
    if (attempt.studentId !== user.sub) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own attempt');
    }
    return attempt;
  }

  private requireStorage(): IVideoStorage {
    if (!this.storage) {
      throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Video storage is not configured. Set S3_BUCKET.');
    }
    return this.storage;
  }

  private isOpen(attempt: AttemptRecord): boolean {
    return attempt.status === 'IN_PROGRESS' && this.nowFn().getTime() <= new Date(attempt.deadlineAt).getTime();
  }

  async getForStudent(attemptId: string, user: AuthTokenClaims) {
    const attempt = await this.ownAttempt(attemptId, user);
    let assignment = await this.repo.getAssignment(attemptId);

    if (!assignment) {
      const config = await this.repo.getConfig(attempt.examId);
      if (!config?.enabled || !this.isOpen(attempt)) return { enabled: false as const };
      const index = crypto.randomInt(0, config.questions.length);
      await this.repo.createAssignment({
        attemptId,
        examId: attempt.examId,
        questionNumber: index + 1,
        questionText: config.questions[index]
      });
      assignment = (await this.repo.getAssignment(attemptId))!;
    }

    return publicView(assignment, this.isOpen(attempt));
  }

  async requestUpload(attemptId: string, user: AuthTokenClaims, input: { fileName: string; fileSize: number }) {
    const attempt = await this.ownAttempt(attemptId, user);
    if (!this.isOpen(attempt)) {
      throw new AppError(409, 'ATTEMPT_CLOSED', 'The exam is over; videos can no longer be uploaded');
    }
    if (!(await this.repo.getAssignment(attemptId))) {
      throw new AppError(404, 'NO_PRACTICAL_QUESTION', 'This attempt has no practical question');
    }
    if (input.fileSize > MAX_VIDEO_BYTES) {
      throw new AppError(422, 'VIDEO_TOO_LARGE', 'The video must be 300 MB or smaller');
    }
    const ext = extensionOf(input.fileName);
    const fileName = buildVideoFileName(attempt.studentName, ext);
    // Folders keep two students with the same name (and repeat uploads) from overwriting each other.
    const key = `${this.prefix(attempt)}${crypto.randomUUID()}/${fileName}`;
    const upload = await this.requireStorage().createUpload(key, VIDEO_TYPES[ext]);
    return { ...upload, key };
  }

  private prefix(attempt: AttemptRecord): string {
    return `practical/${attempt.examId}/${attempt.studentId}/`;
  }

  async confirmUpload(attemptId: string, user: AuthTokenClaims, key: string) {
    const attempt = await this.ownAttempt(attemptId, user);
    const deadline = new Date(attempt.deadlineAt).getTime();
    // A student who submitted early is finished; a timer-driven submit still gets the grace period.
    const submittedEarly =
      attempt.submittedAt !== null && new Date(attempt.submittedAt).getTime() < deadline - 5000;
    if (submittedEarly || this.nowFn().getTime() > deadline + UPLOAD_GRACE_MS) {
      throw new AppError(409, 'ATTEMPT_CLOSED', 'The exam is over; this upload was not accepted');
    }
    if (!key.startsWith(this.prefix(attempt))) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid upload key');
    }
    const stored = await this.requireStorage().stat(key);
    if (!stored) throw new AppError(422, 'UPLOAD_NOT_FOUND', 'The video did not reach storage. Please retry.');
    if (stored.size > MAX_VIDEO_BYTES) {
      throw new AppError(422, 'VIDEO_TOO_LARGE', 'The video must be 300 MB or smaller');
    }
    await this.repo.saveUpload(attemptId, {
      fileName: key.split('/').pop()!,
      s3Key: key,
      s3VersionId: stored.versionId,
      fileSize: stored.size,
      uploadedAt: this.nowFn().toISOString()
    });
    return publicView((await this.repo.getAssignment(attemptId))!, this.isOpen(attempt));
  }

  async getConfig(examId: string) {
    return (await this.repo.getConfig(examId)) || { examId, enabled: false, questions: [] };
  }

  async saveConfig(examId: string, input: { enabled: boolean; questions: string[] }) {
    await this.repo.saveConfig({ examId, ...input });
    return this.getConfig(examId);
  }

  async listSubmissions(examId: string) {
    const assignments = await this.repo.listAssignments(examId);
    const rows = await Promise.all(
      assignments.map(async (a) => {
        const attempt = await this.attemptRepo.findById(a.attemptId);
        return {
          attemptId: a.attemptId,
          studentName: attempt?.studentName || '',
          studentEmail: attempt?.studentEmail || '',
          status: attempt?.status || '',
          questionNumber: a.questionNumber,
          questionText: a.questionText,
          fileName: a.upload?.fileName || null,
          fileSize: a.upload?.fileSize || null,
          uploadedAt: a.upload?.uploadedAt || null
        };
      })
    );
    return rows.sort((x, y) => x.studentName.localeCompare(y.studentName));
  }

  async getVideoUrl(attemptId: string, download: boolean) {
    const upload = (await this.repo.getAssignment(attemptId))?.upload;
    if (!upload) throw new AppError(404, 'VIDEO_NOT_FOUND', 'No video has been uploaded');
    const url = await this.requireStorage().createViewUrl(
      upload.s3Key,
      upload.s3VersionId,
      upload.fileName,
      download
    );
    return { url };
  }
}
