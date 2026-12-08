type CsvCell = string | number;

/**
 * Download rows as a CSV file. Uses a semicolon separator and a UTF-8 BOM
 * so the file opens cleanly in French Excel/LibreOffice.
 */
export function downloadCsv(filename: string, headers: string[], rows: CsvCell[][]): void {
  const escape = (value: CsvCell): string => {
    const text = String(value ?? '');
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const bom = String.fromCharCode(0xfeff);
  const csv = bom + [headers, ...rows].map((row) => row.map(escape).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
