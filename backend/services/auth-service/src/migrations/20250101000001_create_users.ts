import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const exists = await knex.schema.hasTable('users');
  if (!exists) {
    await knex.schema.createTable('users', (table) => {
      table.string('id', 36).primary();
      table.string('name', 150).notNullable();
      table.string('email', 255).notNullable().unique();
      table.string('password_hash', 255).notNullable();
      table.enum('role', ['ADMIN', 'STUDENT']).notNullable().defaultTo('STUDENT');
      table.boolean('active').notNullable().defaultTo(true);
      table.boolean('must_change_password').notNullable().defaultTo(false);
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.index(['role'], 'idx_users_role');
      table.index(['active'], 'idx_users_active');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('users');
}
