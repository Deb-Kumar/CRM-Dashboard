import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const exportService = {
  toCsvBuffer(columns: string[], rows: Array<Record<string, string | number>>): Buffer {
    const header = columns.map(escapeCsvCell).join(',');
    const body = rows.map((row) => columns.map((c) => escapeCsvCell(row[c])).join(','));
    return Buffer.from([header, ...body].join('\r\n'), 'utf8');
  },

  async toExcelBuffer(
    title: string,
    columns: string[],
    rows: Array<Record<string, string | number>>
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'NEED82 CRM';
    const sheet = workbook.addWorksheet(title.slice(0, 31));

    sheet.addRow([title]);
    sheet.getRow(1).font = { bold: true, size: 14 };
    sheet.addRow([`Generated: ${new Date().toISOString()}`]);
    sheet.addRow([]);

    const headerRow = sheet.addRow(columns);
    headerRow.font = { bold: true };
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' }
      };
    });

    for (const row of rows) {
      sheet.addRow(columns.map((c) => row[c] ?? ''));
    }

    sheet.columns.forEach((col) => {
      col.width = 20;
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  },

  toPdfBuffer(
    title: string,
    columns: string[],
    rows: Array<Record<string, string | number>>
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).font('Helvetica-Bold').text(title);
      doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toISOString()}`);
      doc.moveDown(1);

      const pageWidth = doc.page.width - 72;
      const colWidth = Math.max(60, Math.floor(pageWidth / Math.max(1, columns.length)));

      const drawRow = (values: string[], isHeader = false) => {
        if (doc.y > doc.page.height - 60) {
          doc.addPage();
        }
        const y = doc.y;
        doc.font(isHeader ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        values.forEach((val, idx) => {
          doc.text(val.slice(0, 28), 36 + idx * colWidth, y, {
            width: colWidth - 6,
            lineBreak: false
          });
        });
        doc.y = y + 16;
      };

      drawRow(columns, true);
      doc.moveTo(36, doc.y - 3).lineTo(doc.page.width - 36, doc.y - 3).stroke();

      for (const row of rows.slice(0, 300)) {
        drawRow(columns.map((c) => String(row[c] ?? '')));
      }

      doc.end();
    });
  }
};
