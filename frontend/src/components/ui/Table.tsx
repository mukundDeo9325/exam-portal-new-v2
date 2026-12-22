import React from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function Table<T extends { id?: string }>({
  columns,
  rows,
  rowKey
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey?: (row: T, index: number) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-slate-200 dark:border-slate-800">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
        <thead className="bg-slate-50 dark:bg-slate-800/60">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 ${col.className || ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
          {rows.map((row, idx) => (
            <tr
              key={rowKey ? rowKey(row, idx) : row.id || String(idx)}
              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              {columns.map((col) => (
                <td key={col.key} className={`px-4 py-3 text-slate-800 dark:text-slate-200 ${col.className || ''}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
