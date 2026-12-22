import { Knex } from 'knex';
import { UserRole } from '../middleware/auth';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListUsersParams {
  page: number;
  pageSize: number;
  search?: string;
  role?: UserRole;
  active?: boolean;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  active: number | boolean;
  must_change_password: number | boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

export interface IUserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findByIds(ids: string[]): Promise<UserRecord[]>;
  countByRole(role: UserRole): Promise<number>;
  list(params: ListUsersParams): Promise<{ items: UserRecord[]; total: number }>;
  create(input: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    active: boolean;
    mustChangePassword: boolean;
  }): Promise<UserRecord>;
  update(
    id: string,
    patch: Partial<{
      name: string;
      active: boolean;
      passwordHash: string;
      mustChangePassword: boolean;
    }>
  ): Promise<UserRecord | null>;
}

export class KnexUserRepository implements IUserRepository {
  constructor(private readonly db: Knex) {}

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db<UserRow>('users').where({ id }).first();
    return row ? mapRow(row) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db<UserRow>('users').where({ email: email.toLowerCase() }).first();
    return row ? mapRow(row) : null;
  }

  async findByIds(ids: string[]): Promise<UserRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.db<UserRow>('users').whereIn('id', ids);
    return rows.map(mapRow);
  }

  async countByRole(role: UserRole): Promise<number> {
    const result = await this.db('users').where({ role }).count<{ count: string | number }[]>('* as count');
    return Number(result[0]?.count || 0);
  }

  async list(params: ListUsersParams): Promise<{ items: UserRecord[]; total: number }> {
    const buildQuery = () => {
      const q = this.db<UserRow>('users');
      if (params.search && params.search.trim()) {
        const like = `%${params.search.trim()}%`;
        q.where((builder) => {
          builder.where('name', 'like', like).orWhere('email', 'like', like);
        });
      }
      if (params.role) q.where('role', params.role);
      if (typeof params.active === 'boolean') q.where('active', params.active);
      return q;
    };

    const countResult = await buildQuery().count<{ count: string | number }[]>('* as count');
    const total = Number(countResult[0]?.count || 0);
    const offset = (params.page - 1) * params.pageSize;
    const rows = await buildQuery()
      .orderBy('created_at', 'desc')
      .limit(params.pageSize)
      .offset(offset);

    return { items: rows.map(mapRow), total };
  }

  async create(input: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    active: boolean;
    mustChangePassword: boolean;
  }): Promise<UserRecord> {
    const now = new Date();
    await this.db('users').insert({
      id: input.id,
      name: input.name,
      email: input.email.toLowerCase(),
      password_hash: input.passwordHash,
      role: input.role,
      active: input.active,
      must_change_password: input.mustChangePassword,
      created_at: now,
      updated_at: now
    });
    const created = await this.findById(input.id);
    if (!created) throw new Error('Failed to retrieve created user');
    return created;
  }

  async update(
    id: string,
    patch: Partial<{
      name: string;
      active: boolean;
      passwordHash: string;
      mustChangePassword: boolean;
    }>
  ): Promise<UserRecord | null> {
    const updateData: Record<string, unknown> = { updated_at: new Date() };
    if (patch.name !== undefined) updateData.name = patch.name;
    if (patch.active !== undefined) updateData.active = patch.active;
    if (patch.passwordHash !== undefined) updateData.password_hash = patch.passwordHash;
    if (patch.mustChangePassword !== undefined) {
      updateData.must_change_password = patch.mustChangePassword;
    }
    const affected = await this.db('users').where({ id }).update(updateData);
    if (affected === 0) return null;
    return this.findById(id);
  }
}
