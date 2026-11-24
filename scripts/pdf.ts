/** Minimal single-page PDF writer (Helvetica text lines) — enough for realistic demo bills with a real text layer. */
export function makePdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const content = ["BT", "/F1 11 Tf", "14 TL", "50 790 Td", ...lines.map((l, i) => `${i ? "T* " : ""}(${esc(l)}) Tj`), "ET"].join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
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
