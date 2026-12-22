import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('exams'))) {
    await knex.schema.createTable('exams', (table) => {
      table.string('id', 36).primary();
      table.string('title', 200).notNullable();
      table.text('instructions').notNullable();
      table.integer('duration_minutes').notNullable();
      table.timestamp('starts_at', { precision: 3 }).notNullable();
      table.timestamp('ends_at', { precision: 3 }).notNullable();
      table.decimal('marks_per_question', 8, 2).notNullable().defaultTo(1);
      table.decimal('negative_marks', 8, 2).notNullable().defaultTo(0);
      table.decimal('pass_percentage', 6, 2).notNullable().defaultTo(40);
      table.boolean('shuffle_questions').notNullable().defaultTo(false);
      table.boolean('shuffle_options').notNullable().defaultTo(false);
      table.enum('status', ['DRAFT', 'PUBLISHED', 'CLOSED']).notNullable().defaultTo('DRAFT');
      table.boolean('show_result_to_student').notNullable().defaultTo(true);
      table.timestamp('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.timestamp('updated_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

      table.index(['status'], 'idx_exams_status');
      table.index(['starts_at', 'ends_at'], 'idx_exams_window');
    });
  }

  if (!(await knex.schema.hasTable('exam_questions'))) {
    await knex.schema.createTable('exam_questions', (table) => {
      table.string('exam_id', 36).notNullable().references('id').inTable('exams').onDelete('CASCADE');
      table.string('question_id', 36).notNullable().references('id').inTable('questions');
      table.integer('position').notNullable();
      table.primary(['exam_id', 'question_id']);
      table.index(['exam_id', 'position'], 'idx_exam_questions_pos');
    });
  }

  if (!(await knex.schema.hasTable('exam_assignments'))) {
    await knex.schema.createTable('exam_assignments', (table) => {
      table.string('exam_id', 36).notNullable().references('id').inTable('exams').onDelete('CASCADE');
      table.string('student_id', 36).notNullable();
      table.timestamp('assigned_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
      table.primary(['exam_id', 'student_id']);
      table.index(['student_id'], 'idx_exam_assignments_student');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('exam_assignments');
  await knex.schema.dropTableIfExists('exam_questions');
  await knex.schema.dropTableIfExists('exams');
}
