export class LoginThrottle {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly maxAttempts = 5,
    private readonly windowMs = 15 * 60 * 1000
  ) {}

  private prune(email: string, now: number): number[] {
    const key = email.toLowerCase();
    const list = this.attempts.get(key) || [];
    const cutoff = now - this.windowMs;
    const valid = list.filter((ts) => ts > cutoff);
    if (valid.length === 0) {
      this.attempts.delete(key);
    } else {
      this.attempts.set(key, valid);
    }
    return valid;
  }

  isBlocked(email: string, now = Date.now()): boolean {
    return this.prune(email, now).length >= this.maxAttempts;
  }

  recordFailure(email: string, now = Date.now()): void {
    const key = email.toLowerCase();
    const recent = this.prune(key, now);
    recent.push(now);
    this.attempts.set(key, recent);
  }

  reset(email: string): void {
    this.attempts.delete(email.toLowerCase());
  }
}
