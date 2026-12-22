import archiver from 'archiver';
import { stringify } from 'csv-stringify/sync';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { PassThrough } from 'stream';
import { IResultRepository, ResultRecord } from '../repositories/resultRepository';
import { IAwsNotifier } from './awsService';
import { buildExamSummary } from './resultService';

export function sanitizeSpreadsheetCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function buildResultsCsv(results: ResultRecord[]): string {
  const rows = results.map((r, idx) => ({
    rank: idx + 1,
    studentName: sanitizeSpreadsheetCell(r.studentName),
    studentEmail: sanitizeSpreadsheetCell(r.studentEmail),
    score: r.score,
    maxScore: r.maxScore,
    percentage: r.percentage,
    passed: r.passed ? 'PASS' : 'FAIL',
    correctCount: r.correctCount,
    wrongCount: r.wrongCount,
    unansweredCount: r.unansweredCount,
    submittedAt: r.submittedAt
  }));

  return stringify(rows, {
    header: true,
    columns: [
      'rank',
      'studentName',
      'studentEmail',
      'score',
      'maxScore',
      'percentage',
      'passed',
      'correctCount',
      'wrongCount',
      'unansweredCount',
      'submittedAt'
    ]
  });
}

async function buildResultsXlsx(examId: string, results: ResultRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Results');

  sheet.columns = [
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Student Name', key: 'studentName', width: 28 },
    { header: 'Student Email', key: 'studentEmail', width: 32 },
    { header: 'Score', key: 'score', width: 12 },
    { header: 'Max Score', key: 'maxScore', width: 12 },
    { header: 'Percentage (%)', key: 'percentage', width: 16 },
    { header: 'Status', key: 'passed', width: 10 },
    { header: 'Correct', key: 'correctCount', width: 10 },
    { header: 'Wrong', key: 'wrongCount', width: 10 },
    { header: 'Unanswered', key: 'unansweredCount', width: 12 },
    { header: 'Submitted At (UTC)', key: 'submittedAt', width: 26 }
  ];

  results.forEach((r, idx) => {
    sheet.addRow({
      rank: idx + 1,
      studentName: sanitizeSpreadsheetCell(r.studentName),
      studentEmail: sanitizeSpreadsheetCell(r.studentEmail),
      score: r.score,
      maxScore: r.maxScore,
      percentage: r.percentage,
      passed: r.passed ? 'PASS' : 'FAIL',
      correctCount: r.correctCount,
      wrongCount: r.wrongCount,
      unansweredCount: r.unansweredCount,
      submittedAt: r.submittedAt
    });
  });

  const summarySheet = workbook.addWorksheet('Summary');
  const summary = buildExamSummary(examId, results);
  summarySheet.addRow(['Exam ID', sanitizeSpreadsheetCell(summary.examId)]);
  summarySheet.addRow(['Exam Title', sanitizeSpreadsheetCell(summary.examTitle)]);
  summarySheet.addRow(['Attempted', summary.attempted]);
  summarySheet.addRow(['Average Score', summary.average]);
  summarySheet.addRow(['Highest Score', summary.highest]);
  summarySheet.addRow(['Lowest Score', summary.lowest]);
  summarySheet.addRow(['Pass Count', summary.passCount]);
  summarySheet.addRow(['Pass Rate (%)', summary.passRate]);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

async function buildResultsPdf(examId: string, results: ResultRecord[]): Promise<Buffer> {
  const summary = buildExamSummary(examId, results);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).text(`Exam Results Report`, { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(12).text(`Exam: ${summary.examTitle || examId}`);
    doc.fontSize(10).text(`Generated (UTC): ${new Date().toISOString()}`);
    doc.moveDown(0.8);

    doc.fontSize(11).text(
      `Attempted: ${summary.attempted} | Average: ${summary.average} | Highest: ${summary.highest} | Lowest: ${summary.lowest} | Passed: ${summary.passCount} (${summary.passRate}%)`
    );
    doc.moveDown(1);

    doc.fontSize(12).text('Rank List', { underline: true });
    doc.moveDown(0.4);
    for (const item of summary.rankList) {
      doc
        .fontSize(9.5)
        .text(
          `#${item.rank}  ${item.studentName} (${item.studentEmail}) — ${item.score}/${item.maxScore} (${item.percentage}%) [${
            item.passed ? 'PASS' : 'FAIL'
          }]`
        );
    }

    doc.end();
  });
}

export class ExportService {
  constructor(
    private readonly resultRepo: IResultRepository,
    private readonly awsNotifier: IAwsNotifier
  ) {}

  async exportExam(
    examId: string,
    format: 'csv' | 'xlsx' | 'pdf'
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const results = await this.resultRepo.listAllByExam(examId);
    let buffer: Buffer;
    let contentType: string;
    let filename: string;

    if (format === 'csv') {
      buffer = Buffer.from(buildResultsCsv(results), 'utf8');
      contentType = 'text/csv; charset=utf-8';
      filename = `results-${examId}.csv`;
    } else if (format === 'xlsx') {
      buffer = await buildResultsXlsx(examId, results);
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      filename = `results-${examId}.xlsx`;
    } else {
      buffer = await buildResultsPdf(examId, results);
      contentType = 'application/pdf';
      filename = `results-${examId}.pdf`;
    }

    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    await this.awsNotifier.uploadExportToS3(`exports/${examId}/${ts}-${filename}`, buffer, contentType);
    return { buffer, contentType, filename };
  }

  async exportAllZip(): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const allResults = await this.resultRepo.listAll();
    const byExam = new Map<string, ResultRecord[]>();
    for (const r of allResults) {
      const list = byExam.get(r.examId) || [];
      list.push(r);
      byExam.set(r.examId, list);
    }

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const archive = archiver('zip', { zlib: { level: 9 } });
      const stream = new PassThrough();
      const chunks: Buffer[] = [];

      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
      archive.on('error', reject);
      archive.pipe(stream);

      const overallSummaries = [];

      for (const [examId, examResults] of byExam.entries()) {
        const summary = buildExamSummary(examId, examResults);
        overallSummaries.push({
          examId: summary.examId,
          examTitle: summary.examTitle,
          attempted: summary.attempted,
          average: summary.average,
          highest: summary.highest,
          lowest: summary.lowest,
          passCount: summary.passCount,
          passRate: summary.passRate
        });

        archive.append(buildResultsCsv(examResults), { name: `exams/${examId}/results.csv` });
        archive.append(JSON.stringify(summary, null, 2), { name: `exams/${examId}/summary.json` });
        archive.append(JSON.stringify(examResults, null, 2), { name: `exams/${examId}/answers.json` });
      }

      archive.append(
        JSON.stringify({ exportedAt: new Date().toISOString(), exams: overallSummaries }, null, 2),
        { name: 'summary.json' }
      );

      const summaryCsv = stringify(
        overallSummaries.map((s) => ({
          examId: sanitizeSpreadsheetCell(s.examId),
          examTitle: sanitizeSpreadsheetCell(s.examTitle),
          attempted: s.attempted,
          average: s.average,
          highest: s.highest,
          lowest: s.lowest,
          passCount: s.passCount,
          passRate: s.passRate
        })),
        {
          header: true,
          columns: ['examId', 'examTitle', 'attempted', 'average', 'highest', 'lowest', 'passCount', 'passRate']
        }
      );
      archive.append(summaryCsv, { name: 'summary.csv' });

      void archive.finalize();
    });

    const filename = `exam-portal-export-all-${new Date().toISOString().slice(0, 10)}.zip`;
    await this.awsNotifier.uploadExportToS3(`exports/all/${filename}`, buffer, 'application/zip');
    return { buffer, contentType: 'application/zip', filename };
  }
}
