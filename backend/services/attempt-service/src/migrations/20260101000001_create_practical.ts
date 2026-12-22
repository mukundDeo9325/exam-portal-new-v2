import { Knex } from 'knex';

// Additive only: creates new tables and leaves existing ones untouched.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('practical_configs'))) {
    await knex.schema.createTable('practical_configs', (table) => {
      table.string('exam_id', 36).primary();
      table.boolean('enabled').notNullable().defaultTo(false);
      table.json('questions_json').notNullable();
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
    });
  }

  if (!(await knex.schema.hasTable('practical_assignments'))) {
    await knex.schema.createTable('practical_assignments', (table) => {
      table.string('attempt_id', 36).primary().references('id').inTable('attempts').onDelete('CASCADE');
      table.string('exam_id', 36).notNullable();
      table.integer('question_number').notNullable();
      table.text('question_text').notNullable();
      table.string('file_name', 255).nullable();
      table.string('s3_key', 700).nullable();
      table.string('s3_version_id', 255).nullable();
      table.bigInteger('file_size').nullable();
      table.timestamp('uploaded_at', { precision: 3 }).nullable();

      table.index(['exam_id'], 'idx_practical_exam');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('practical_assignments');
  await knex.schema.dropTableIfExists('practical_configs');
}
