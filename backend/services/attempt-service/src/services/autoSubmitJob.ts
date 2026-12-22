import { logger } from '../logger';
import { IAttemptRepository } from '../repositories/attemptRepository';

export class AutoSubmitJob {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly attemptRepo: IAttemptRepository,
    private readonly intervalMs = 15_000,
    private readonly nowFn: () => Date = () => new Date()
  ) {}

  async runOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const count = await this.attemptRepo.autoSubmitExpired(this.nowFn());
      if (count > 0) {
        logger.info({ count }, 'Auto-submitted expired exam attempts');
      }
      return count;
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'Auto-submit background job failed'
      );
      return 0;
    } finally {
      this.running = false;
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
