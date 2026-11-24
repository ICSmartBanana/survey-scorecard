/** Minimal single-page PDF writer (Helvetica text lines) — enough for realistic demo bills with a real text layer. */
const pdfStr = (s: string) => "(" + s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")";
const textStream = (lines: string[]) => {
  const content = ["BT", "/F1 11 Tf", "14 TL", "50 790 Td", ...lines.map((l, i) => `${i ? "T* " : ""}${pdfStr(l)} Tj`), "ET"].join("\n");
  return `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`;
};

/** Optional document info (Producer, Creator, CreationDate "D:YYYYMMDDHHmmSS", ModDate…) — used by forensics tests. */
export function makePdf(lines: string[], opts: { info?: Record<string, string> } = {}): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    textStream(lines),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  if (opts.info) objs.push(`<< ${Object.entries(opts.info).map(([k, v]) => `/${k} ${pdfStr(v)}`).join(" ")} >>`);
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${opts.info ? " /Info 6 0 R" : ""} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

export function billLines(o: { account: string; periodEnd: string; kwh: number; renewable: number; substation: string; amount: number }) {
  return [
    "NORTHGRID POWER DISTRIBUTION LTD", "Tax invoice - Electricity", "",
    `Account holder name: ${o.account}`, "Consumer no: 4410029381",
    `Bill date: ${o.periodEnd}`, `Billing period end: ${o.periodEnd}`,
    `Substation: ${o.substation}`, "",
    `Units consumed (kWh): ${o.kwh.toLocaleString("en-US")}`,
    `Green energy units (kWh): ${o.renewable.toLocaleString("en-US")}`,
    `Total amount payable: ${o.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
  ];
}

/** Appends an incremental update (as a PDF editor's "save" does) that replaces the page text. */
export function appendIncrementalUpdate(pdf: Buffer, lines: string[]): Buffer {
  const src = pdf.toString("latin1");
  const prev = Number([...src.matchAll(/startxref\s+(\d+)/g)].at(-1)?.[1]);
  const size = Number(src.match(/\/Size (\d+)/)?.[1]);
  const hasInfo = / \/Info 6 0 R/.test(src);
  let out = src.endsWith("\n") ? "" : "\n";
  const objOffset = pdf.length + Buffer.byteLength(out, "latin1");
  out += `4 0 obj\n${textStream(lines)}\nendobj\n`;
  const xref = pdf.length + Buffer.byteLength(out, "latin1");
  out += `xref\n0 1\n0000000000 65535 f \n4 1\n${String(objOffset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${size} /Root 1 0 R${hasInfo ? " /Info 6 0 R" : ""} /Prev ${prev} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.concat([pdf, Buffer.from(out, "latin1")]);
}
