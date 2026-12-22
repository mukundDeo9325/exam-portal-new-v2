import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('attempts'))) {
    await knex.schema.createTable('attempts', (table) => {
      table.string('id', 36).primary();
      table.string('exam_id', 36).notNullable();
      table.string('student_id', 36).notNullable();
      table.string('student_name', 150).notNullable();
      table.string('student_email', 255).notNullable();
      table.string('exam_title', 200).notNullable();
      table.enum('status', ['IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED']).notNullable().defaultTo('IN_PROGRESS');
      table.timestamp('started_at', { precision: 3 }).notNullable();
      table.timestamp('deadline_at', { precision: 3 }).notNullable();
      table.timestamp('submitted_at', { precision: 3 }).nullable();
      table.json('paper_snapshot').notNullable();
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.unique(['exam_id', 'student_id'], 'uq_attempts_exam_student');
      table.index(['exam_id', 'status'], 'idx_attempts_exam_status');
      table.index(['status', 'deadline_at'], 'idx_attempts_expiry');
      table.index(['submitted_at'], 'idx_attempts_submitted_at');
    });
  }

  if (!(await knex.schema.hasTable('attempt_answers'))) {
    await knex.schema.createTable('attempt_answers', (table) => {
      table.string('attempt_id', 36).notNullable().references('id').inTable('attempts').onDelete('CASCADE');
      table.string('question_id', 36).notNullable();
      table.json('selected_json').notNullable();
      table.boolean('marked_for_review').notNullable().defaultTo(false);
      table.bigInteger('seq').notNullable().defaultTo(0);
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.primary(['attempt_id', 'question_id']);
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('attempt_answers');
  await knex.schema.dropTableIfExists('attempts');
}
