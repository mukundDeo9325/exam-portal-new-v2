import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { UserRole } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { IUserRepository, UserRecord } from '../repositories/userRepository';
import { BCRYPT_ROUNDS } from './authService';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

function toDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

const csvRowSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(150),
  email: z.string().trim().email('Valid email is required').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128)
});

function generateTemporaryPassword(): string {
  const bytes = crypto.randomBytes(9).toString('base64url');
  return `${bytes}A1!`;
}

export class UserService {
  constructor(private readonly userRepo: IUserRepository) {}

  async listUsers(params: {
    page: number;
    pageSize: number;
    search?: string;
    role?: UserRole;
    active?: boolean;
  }): Promise<{ data: UserDto[]; meta: { page: number; pageSize: number; total: number } }> {
    const { items, total } = await this.userRepo.list(params);
    return {
      data: items.map(toDto),
      meta: { page: params.page, pageSize: params.pageSize, total }
    };
  }

  async createUser(input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<UserDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail(normalizedEmail);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists');
    }
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const created = await this.userRepo.create({
      id: crypto.randomUUID(),
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: input.role,
      active: true,
      mustChangePassword: input.role === 'STUDENT'
    });
    return toDto(created);
  }

  async updateUser(
    id: string,
    actorId: string,
    patch: { name?: string; active?: boolean }
  ): Promise<UserDto> {
    if (id === actorId && patch.active === false) {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account');
    }
    const updated = await this.userRepo.update(id, {
      name: patch.name?.trim(),
      active: patch.active
    });
    if (!updated) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    return toDto(updated);
  }

  async resetPassword(
    id: string,
    newPassword?: string
  ): Promise<{ id: string; temporaryPassword: string; mustChangePassword: boolean }> {
    const existing = await this.userRepo.findById(id);
    if (!existing) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

    const temporaryPassword = newPassword || generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
    await this.userRepo.update(id, { passwordHash, mustChangePassword: true });

    return { id, temporaryPassword, mustChangePassword: true };
  }

  async importStudentsCsv(
    buffer: Buffer
  ): Promise<{ created: number; skipped: number; errors: { row: number; message: string }[] }> {
    let records: Record<string, string>[];
    try {
      records = parse(buffer.toString('utf8'), {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true
      });
    } catch {
      throw new AppError(400, 'INVALID_CSV', 'Failed to parse CSV file');
    }

    const errors: { row: number; message: string }[] = [];
    const seenEmails = new Set<string>();
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < records.length; i++) {
      const rowNum = i + 2;
      const parsed = csvRowSchema.safeParse(records[i]);
      if (!parsed.success) {
        skipped++;
        errors.push({
          row: rowNum,
          message: parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; ')
        });
        continue;
      }

      const email = parsed.data.email.toLowerCase();
      if (seenEmails.has(email)) {
        skipped++;
        errors.push({ row: rowNum, message: `Duplicate email in file: ${email}` });
        continue;
      }
      seenEmails.add(email);

      const existing = await this.userRepo.findByEmail(email);
      if (existing) {
        skipped++;
        errors.push({ row: rowNum, message: `User already exists: ${email}` });
        continue;
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, BCRYPT_ROUNDS);
      await this.userRepo.create({
        id: crypto.randomUUID(),
        name: parsed.data.name,
        email,
        passwordHash,
        role: 'STUDENT',
        active: true,
        mustChangePassword: true
      });
      created++;
    }

    return { created, skipped, errors };
  }

  async getInternalUsers(ids: string[]): Promise<
    { id: string; name: string; email: string; role: UserRole; active: boolean }[]
  > {
    const uniqueIds = Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
    const users = await this.userRepo.findByIds(uniqueIds);
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      active: u.active
    }));
  }
}
