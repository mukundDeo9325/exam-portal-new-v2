import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('questions'))) {
    await knex.schema.createTable('questions', (table) => {
      table.string('id', 36).primary();
      table.string('subject', 120).notNullable();
      table.string('topic', 120).notNullable();
      table.enum('difficulty', ['EASY', 'MEDIUM', 'HARD']).notNullable();
      table.enum('type', ['SINGLE', 'MULTIPLE']).notNullable();
      table.text('text').notNullable();
      table.json('options_json').notNullable();
      table.json('correct_json').notNullable();
      table.text('explanation').notNullable();
      table.integer('version').notNullable().defaultTo(1);
      table.string('fingerprint', 64).notNullable();
      table.timestamp('deleted_at', { precision: 3 }).nullable();
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.index(['subject', 'topic', 'difficulty'], 'idx_questions_filters');
      table.index(['fingerprint'], 'idx_questions_fingerprint');
      table.index(['deleted_at'], 'idx_questions_deleted');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('questions');
}
