import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { AppConfig } from '../config';
import { logger } from '../logger';
import { AuthTokenClaims } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { IUserRepository, UserRecord } from '../repositories/userRepository';
import { LoginThrottle } from './loginThrottle';

export const BCRYPT_ROUNDS = 10;
export const TOKEN_TTL_SECONDS = 8 * 60 * 60;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'STUDENT';
  mustChangePassword: boolean;
}

function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword
  };
}

export class AuthService {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly config: AppConfig,
    private readonly throttle: LoginThrottle
  ) {}

  async bootstrapAdmin(): Promise<void> {
    if (!this.config.adminEmail || !this.config.adminPassword) {
      logger.warn('ADMIN_EMAIL or ADMIN_PASSWORD not set; skipping admin bootstrap');
      return;
    }
    const adminCount = await this.userRepo.countByRole('ADMIN');
    if (adminCount > 0) return;
    const existing = await this.userRepo.findByEmail(this.config.adminEmail);
    if (existing) return;

    const passwordHash = await bcrypt.hash(this.config.adminPassword, BCRYPT_ROUNDS);
    await this.userRepo.create({
      id: crypto.randomUUID(),
      name: 'System Admin',
      email: this.config.adminEmail,
      passwordHash,
      role: 'ADMIN',
      active: true,
      mustChangePassword: false
    });
    logger.info({ email: this.config.adminEmail }, 'Initial admin account created');
  }

  async login(email: string, password: string): Promise<{ token: string; user: PublicUser }> {
    const normalizedEmail = email.trim().toLowerCase();
    if (this.throttle.isBlocked(normalizedEmail)) {
      throw new AppError(
        429,
        'TOO_MANY_LOGIN_ATTEMPTS',
        'Too many failed login attempts for this account. Please try again later.'
      );
    }

    const user = await this.userRepo.findByEmail(normalizedEmail);
    if (!user) {
      this.throttle.recordFailure(normalizedEmail);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    if (!user.active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      this.throttle.recordFailure(normalizedEmail);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    this.throttle.reset(normalizedEmail);
    const claims: AuthTokenClaims = {
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    const token = jwt.sign(claims, this.config.jwtSecret, { expiresIn: TOKEN_TTL_SECONDS });
    return { token, user: toPublicUser(user) };
  }

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const user = await this.userRepo.findById(userId);
    if (!user) throw new AppError(401, 'UNAUTHORIZED', 'User not found');
    if (!user.active) throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
    return toPublicUser(user);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    if (!user.active) throw new AppError(403, 'ACCOUNT_DISABLED', 'Account is deactivated');

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw new AppError(422, 'PASSWORD_UNCHANGED', 'New password must be different from current password');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.userRepo.update(user.id, { passwordHash, mustChangePassword: false });
  }
}
