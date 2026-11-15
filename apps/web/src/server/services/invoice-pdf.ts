/**
 * A deliberately small PDF writer for invoices: one or more US-Letter pages of Helvetica text, no dependencies (a PDF library
 * was avoided: the maintained options need font files at runtime and the pure-JS one is unmaintained). It renders the FROZEN
 * snapshot taken at issue, never live client data. Text is limited to Latin-1; other characters print as "?".
 */
interface Snapshot {
  corporation?: {
    legal_name?: string;
    operating_name?: string | null;
    business_number?: string | null;
    gst_hst_number?: string | null;
    address_line1?: string | null;
    city?: string | null;
    postal_code?: string | null;
    province?: string | null;
  };
  client?: {
    name?: string;
    company_name?: string | null;
    address_line1?: string | null;
    city?: string | null;
    region?: string | null;
    postal_code?: string | null;
    tax_identifier?: string | null;
  };
}
export interface InvoicePdfInput {
  invoice: {
    invoice_number: string;
    status: string;
    issue_date: string;
    due_date: string;
    subtotal: string;
    tax_total: string;
    total: string;
    notes: string | null;
    issued_snapshot: Snapshot | null;
    place_of_supply_province: string | null;
  };
  lines: {
    line_no: number;
    description: string;
    quantity: string;
    unit_price: string;
    line_total: string;
    tax_code: string;
    tax_rate: string;
    tax_amount: string;
  }[];
}

const latin1 = (s: string) =>
  s
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
const money = (s: string) => {
  const [i = '0', d] = s.split('.');
  return '$' + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d !== undefined ? '.' + d : '');
};
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 3) + '...' : s);

export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Uint8Array> {
  const { invoice, lines } = input;
  const snap = invoice.issued_snapshot ?? {};
  const pages: string[][] = [[]];
  let y = 740;
  const cur = () => pages[pages.length - 1]!;
  const text = (x: number, yy: number, s: string, size = 10, bold = false) =>
    cur().push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${yy} Td (${latin1(s)}) Tj ET`);
  const right = (xr: number, yy: number, s: string, size = 10, bold = false) =>
    text(xr - s.length * size * 0.5, yy, s, size, bold);
  const newPage = () => {
    pages.push([]);
    y = 740;
  };

  const corp = snap.corporation ?? {};
  text(50, y, corp.operating_name || corp.legal_name || '', 16, true);
  y -= 16;
  for (const l of [
    corp.legal_name !== (corp.operating_name || corp.legal_name) ? corp.legal_name : null,
    corp.address_line1,
    [corp.city, corp.province, corp.postal_code].filter(Boolean).join(' '),
    corp.gst_hst_number ? `GST/HST number: ${corp.gst_hst_number}` : null,
    corp.business_number ? `Business number: ${corp.business_number}` : null,
  ]) {
    if (l) {
      text(50, y, l, 9);
      y -= 12;
    }
  }
  const status = invoice.status === 'void' ? 'INVOICE (VOID)' : 'INVOICE';
  text(400, 740, status, 18, true);
  text(400, 720, `Number: ${invoice.invoice_number}`, 10, true);
  text(400, 706, `Issue date: ${invoice.issue_date}`, 10);
  text(400, 692, `Due date: ${invoice.due_date}`, 10);
  y = Math.min(y, 660) - 10;
  text(50, y, 'Bill to', 9, true);
  y -= 13;
  const cl = snap.client ?? {};
  for (const l of [
    cl.name,
    cl.company_name,
    cl.address_line1,
    [cl.city, cl.region, cl.postal_code].filter(Boolean).join(' '),
    cl.tax_identifier ? `Tax ID: ${cl.tax_identifier}` : null,
  ]) {
    if (l) {
      text(50, y, String(l), 10);
      y -= 12;
    }
  }
  y -= 14;
  const header = () => {
    text(50, y, 'Description', 9, true);
    right(370, y, 'Qty', 9, true);
    right(440, y, 'Price', 9, true);
    right(520, y, 'Amount', 9, true);
    y -= 4;
    cur().push(`50 ${y} m 562 ${y} l S`);
    y -= 13;
  };
  header();
  for (const l of lines) {
    if (y < 120) {
      newPage();
      header();
    }
    text(50, y, trunc(l.description, 62), 9);
    right(370, y, String(Number(l.quantity)), 9);
    right(440, y, money(l.unit_price), 9);
    right(520, y, money(l.line_total), 9);
    y -= 13;
    if (l.tax_code !== 'gst_hst' && l.tax_code !== 'none') {
      text(60, y + 1, l.tax_code === 'zero_rated' ? 'zero-rated' : 'exempt', 7);
    }
  }
  if (y < 130) newPage();
  y -= 8;
  cur().push(`330 ${y} m 562 ${y} l S`);
  y -= 14;
  right(440, y, 'Subtotal', 10);
  right(562, y, money(invoice.subtotal), 10);
  y -= 14;
  right(440, y, 'GST/HST', 10);
  right(562, y, money(invoice.tax_total), 10);
  y -= 16;
  right(440, y, 'Total (CAD)', 11, true);
  right(562, y, money(invoice.total), 11, true);
  y -= 24;
  if (invoice.notes) {
    text(50, y, 'Notes', 9, true);
    y -= 12;
    for (const part of invoice.notes.split(/\r?\n/).slice(0, 8)) {
      text(50, y, trunc(part, 100), 9);
      y -= 11;
    }
  }

  // assemble: 1 catalog, 2 pages, 3 F1, 4 F2, then page and content objects
  const objs: string[] = [];
  const n = pages.length;
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[1] = `<< /Type /Pages /Kids [${pages.map((_p, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[3] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const stream = p.join('\n');
    objs[4 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[5 + i * 2] =
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out +=
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}
