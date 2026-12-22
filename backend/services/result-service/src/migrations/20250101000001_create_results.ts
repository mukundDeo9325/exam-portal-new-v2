import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('results'))) {
    await knex.schema.createTable('results', (table) => {
      table.string('id', 36).primary();
      table.string('attempt_id', 36).notNullable().unique();
      table.string('exam_id', 36).notNullable();
      table.string('exam_title', 200).notNullable();
      table.string('student_id', 36).notNullable();
      table.string('student_name', 150).notNullable();
      table.string('student_email', 255).notNullable();
      table.integer('total_questions').notNullable();
      table.integer('attempted_count').notNullable();
      table.integer('correct_count').notNullable();
      table.integer('wrong_count').notNullable();
      table.integer('unanswered_count').notNullable();
      table.decimal('score', 10, 2).notNullable();
      table.decimal('max_score', 10, 2).notNullable();
      table.decimal('percentage', 6, 2).notNullable();
      table.boolean('passed').notNullable();
      table.decimal('pass_percentage', 6, 2).notNullable();
      table.decimal('marks_per_question', 8, 2).notNullable();
      table.decimal('negative_marks', 8, 2).notNullable();
      table.boolean('published').notNullable().defaultTo(false);
      table.timestamp('published_at', { precision: 3 }).nullable();
      table.boolean('show_result_to_student').notNullable().defaultTo(true);
      table.timestamp('submitted_at', { precision: 3 }).notNullable();
      table.json('details_json').notNullable();
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.index(['exam_id'], 'idx_results_exam');
      table.index(['student_id', 'published'], 'idx_results_student_pub');
    });
  }

  if (!(await knex.schema.hasTable('regrade_audits'))) {
    await knex.schema.createTable('regrade_audits', (table) => {
      table.string('id', 36).primary();
      table.string('exam_id', 36).notNullable();
      table.string('triggered_by', 36).notNullable();
      table.integer('affected_attempts').notNullable();
      table.integer('changed_scores').notNullable();
      table.json('details_json').notNullable();
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.index(['exam_id'], 'idx_regrade_exam');
    });
  }

  if (!(await knex.schema.hasTable('sync_state'))) {
    await knex.schema.createTable('sync_state', (table) => {
      table.string('key_name', 64).primary();
      table.string('value_text', 255).notNullable();
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('sync_state');
  await knex.schema.dropTableIfExists('regrade_audits');
  await knex.schema.dropTableIfExists('results');
}
