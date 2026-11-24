/**
 * Document forensics: cheap, local signals that a file may have been edited after it was issued.
 * Signals are for a reviewer ("look closer"), never automatic rejections, and clean documents
 * produced by billing systems, print drivers and cameras raise nothing.
 *  - PDF: Info dictionary (Producer, Creator, CreationDate, ModDate) via unpdf, and incremental
 *    saves counted from raw %%EOF / startxref markers (linearization and digital signatures allowed).
 *  - JPEG: minimal EXIF reader (IFD0 Software + DateTime, Exif DateTimeOriginal). PNG: tEXt "Software".
 * Missing metadata is recorded but not flagged — scanners, screenshots and messaging apps strip it.
 */

export interface ForensicReport {
  kind: "pdf" | "image" | "other";
  producer?: string | null;
  creator?: string | null;
  created?: string | null;
  modified?: string | null;
  incrementalUpdates?: number;
  signatures?: number;
  software?: string | null;
  exif?: boolean;
  signals: string[];
}

const DAY = 86_400_000;
/** Editing tools. Matched case-insensitively against Producer / Creator / Software. */
const EDITORS: [RegExp, string][] = [
  [/photoshop/i, "Adobe Photoshop"], [/\bgimp\b/i, "GIMP"], [/illustrator/i, "Adobe Illustrator"], [/inkscape/i, "Inkscape"],
  [/\bcanva\b/i, "Canva"], [/ilovepdf/i, "iLovePDF"], [/smallpdf/i, "Smallpdf"], [/sejda/i, "Sejda"], [/pdfescape/i, "PDFescape"],
  [/pdf-?xchange\s*(editor|pro)\b/i, "PDF-XChange Editor"], [/foxit\s*(phantompdf|pdf\s*editor)/i, "Foxit PDF Editor"],
  [/pdfelement|wondershare/i, "Wondershare PDFelement"], [/pdffiller/i, "pdfFiller"], [/soda\s*pdf/i, "Soda PDF"],
  [/pdf\s*candy/i, "PDF Candy"], [/dochub/i, "DocHub"], [/affinity\s*(photo|designer|publisher)/i, "Affinity"],
  [/pixelmator/i, "Pixelmator"], [/paint\.net/i, "Paint.NET"], [/picsart/i, "PicsArt"], [/snapseed/i, "Snapseed"],
  [/\bpdf\s*editor\b/i, "a PDF editor"], [/\bphoto\s*editor\b/i, "a photo editor"],
];

export function editingTool(name: string | null | undefined): string | null {
  if (!name) return null;
  return EDITORS.find(([re]) => re.test(name))?.[1] ?? null;
}

/** PDF date strings: D:YYYYMMDDHHmmSSOHH'mm' (every part after the year optional). */
export function parsePdfDate(s: unknown): Date | null {
  if (typeof s !== "string") return null;
  const m = s.trim().match(/^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?\s*([Zz+-])?\s*(\d{2})?'?(\d{2})?'?/);
  if (!m) return null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", sign, oh = "00", om = "00"] = m;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (sign === "+" || sign === "-") t -= (sign === "+" ? 1 : -1) * (+oh * 60 + +om) * 60_000;
  return Number.isNaN(t) ? null : new Date(t);
}

const count = (hay: string, needle: string) => { let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; };

/** Counts saves from raw bytes. A linearized file legitimately has two sections; each digital signature adds one. */
export function pdfStructure(bytes: Uint8Array): { sections: number; linearized: boolean; signatures: number; incrementalUpdates: number } {
  const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  const sections = Math.max(count(raw, "%%EOF"), count(raw, "startxref"), 1);
  const linearized = /\/Linearized\s/.test(raw.slice(0, 2048));
  const signatures = count(raw, "/ByteRange");
  return { sections, linearized, signatures, incrementalUpdates: Math.max(0, sections - 1 - (linearized ? 1 : 0)) };
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const days = (ms: number) => Math.round(ms / DAY);

export function pdfSignals(info: { Producer?: unknown; Creator?: unknown; CreationDate?: unknown; ModDate?: unknown }, s: { incrementalUpdates: number; signatures: number }): string[] {
  const out: string[] = [];
  const created = parsePdfDate(info.CreationDate), modified = parsePdfDate(info.ModDate);
  if (created && modified && modified.getTime() - created.getTime() > DAY)
    out.push(`PDF was modified ${days(modified.getTime() - created.getTime())} days after it was created (created ${day(created)}, modified ${day(modified)}).`);
  const seen = new Set<string>();
  for (const [field, v] of [["producer", info.Producer], ["creator", info.Creator]] as const) {
    const tool = editingTool(typeof v === "string" ? v : null);
    if (tool && !seen.has(tool)) { seen.add(tool); out.push(`PDF ${field} is ${tool} ("${String(v).slice(0, 60)}"), an image/PDF editing tool rather than the issuing system — check the content wasn't altered.`); }
  }
  const extra = s.incrementalUpdates - s.signatures;
  if (extra > 0)
    out.push(`PDF was saved ${extra} more time${extra === 1 ? "" : "s"} after it was first generated (incremental update${extra === 1 ? "" : "s"}${s.signatures ? ", beyond digital signatures" : ""}) — edits or annotations may have been added.`);
  return out;
}

export interface ExifInfo { software: string | null; dateTime: string | null; dateTimeOriginal: string | null }

/** Minimal JPEG EXIF reader: APP1 "Exif" segment → TIFF IFD0 (0x0131 Software, 0x0132 DateTime) → Exif IFD (0x9003). */
export function readJpegExif(buf: Uint8Array): ExifInfo | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) return null;
    const marker = b[p + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { p += 2; continue; }
    if (marker === 0xda || marker === 0xd9) return null; // start of scan: no EXIF before image data
    const len = b.readUInt16BE(p + 2);
    if (len < 2 || p + 2 + len > b.length) return null;
    if (marker === 0xe1 && b.toString("latin1", p + 4, p + 10) === "Exif\0\0") return parseTiff(b.subarray(p + 10, p + 2 + len));
    p += 2 + len;
  }
  return null;
}

function parseTiff(t: Buffer): ExifInfo | null {
  if (t.length < 8) return null;
  const le = t.toString("latin1", 0, 2) === "II";
  if (!le && t.toString("latin1", 0, 2) !== "MM") return null;
  const u16 = (o: number) => (o + 2 <= t.length ? (le ? t.readUInt16LE(o) : t.readUInt16BE(o)) : 0);
  const u32 = (o: number) => (o + 4 <= t.length ? (le ? t.readUInt32LE(o) : t.readUInt32BE(o)) : 0);
  const out: ExifInfo = { software: null, dateTime: null, dateTimeOriginal: null };
  const ascii = (entry: number) => {
    const n = u32(entry + 4);
    const off = n <= 4 ? entry + 8 : u32(entry + 8);
    if (off + n > t.length) return null;
    return t.toString("latin1", off, off + n).replace(/\0+$/, "").trim() || null;
  };
  const readIfd = (off: number, depth: number) => {
    if (!off || off + 2 > t.length || depth > 1) return;
    const n = Math.min(u16(off), 512);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (e + 12 > t.length) return;
      const tag = u16(e), type = u16(e + 2);
      if (tag === 0x0131 && type === 2) out.software = ascii(e);
      else if (tag === 0x0132 && type === 2) out.dateTime = ascii(e);
      else if (tag === 0x9003 && type === 2) out.dateTimeOriginal = ascii(e);
      else if (tag === 0x8769) readIfd(u32(e + 8), depth + 1);
    }
  };
  readIfd(u32(4), 0);
  return out;
}

/** PNG tEXt / iTXt "Software" keyword. */
export function readPngSoftware(buf: Uint8Array): string | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) return null;
  let p = 8;
  while (p + 12 <= b.length) {
    const len = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8);
    if (p + 12 + len > b.length || type === "IDAT" || type === "IEND") break;
    if (type === "tEXt" || type === "iTXt") {
      const data = b.subarray(p + 8, p + 8 + len);
      const z = data.indexOf(0);
      if (z > 0 && data.toString("latin1", 0, z) === "Software") {
        let val: string | null = null;
        if (type === "tEXt") val = data.toString("latin1", z + 1);
        else if (data[z + 1] === 0) { // iTXt, uncompressed: flag, method, language\0, translated keyword\0, text
          const lang = data.indexOf(0, z + 3), tk = lang < 0 ? -1 : data.indexOf(0, lang + 1);
          if (tk > 0) val = data.toString("utf8", tk + 1);
        }
        return val?.replace(/\0/g, "").trim() || null;
      }
    }
    p += 12 + len;
  }
  return null;
}

/** EXIF date "YYYY:MM:DD HH:MM:SS". */
export function parseExifDate(s: string | null): Date | null {
  const m = s?.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(t) ? null : new Date(t);
}

export function imageSignals(info: { software: string | null; dateTime?: string | null; dateTimeOriginal?: string | null }): string[] {
  const out: string[] = [];
  const tool = editingTool(info.software);
  if (tool) out.push(`Image was saved with ${tool} ("${info.software!.slice(0, 60)}") — check it wasn't edited.`);
  const taken = parseExifDate(info.dateTimeOriginal ?? null), saved = parseExifDate(info.dateTime ?? null);
  if (taken && saved && saved.getTime() - taken.getTime() > DAY)
    out.push(`Image was modified ${days(saved.getTime() - taken.getTime())} days after the photo was taken (taken ${day(taken)}, saved ${day(saved)}).`);
  return out;
}

const isPdf = (b: Uint8Array, name: string, mime: string) => mime === "application/pdf" || /\.pdf$/i.test(name) || Buffer.from(b.subarray(0, 5)).toString("latin1") === "%PDF-";

export async function documentForensics(data: Buffer, filename: string, mime: string): Promise<ForensicReport> {
  if (isPdf(data, filename, mime)) {
    const s = pdfStructure(data);
    let info: Record<string, unknown> = {};
    try {
      const { getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(data));
      info = ((await pdf.getMetadata()).info ?? {}) as Record<string, unknown>;
      await pdf.loadingTask.destroy().catch(() => {});
    } catch { /* unreadable / encrypted PDF: structure signals only */ }
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const created = parsePdfDate(info.CreationDate), modified = parsePdfDate(info.ModDate);
    return {
      kind: "pdf", producer: str(info.Producer), creator: str(info.Creator),
      created: created?.toISOString() ?? null, modified: modified?.toISOString() ?? null,
      incrementalUpdates: s.incrementalUpdates, signatures: s.signatures,
      signals: pdfSignals(info, s),
    };
  }
  if (data[0] === 0xff && data[1] === 0xd8) {
    const exif = readJpegExif(data);
    return { kind: "image", exif: !!exif, software: exif?.software ?? null, created: exif?.dateTimeOriginal ?? null, modified: exif?.dateTime ?? null, signals: exif ? imageSignals(exif) : [] };
  }
  if (data.length > 8 && data.readUInt32BE(0) === 0x89504e47) {
    const software = readPngSoftware(data);
    return { kind: "image", software, signals: imageSignals({ software }) };
  }
  return { kind: "other", signals: [] };
}

