import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  documentForensics, editingTool, parsePdfDate, pdfStructure, pdfSignals, readJpegExif, readPngSoftware, imageSignals,
} from "@/lib/agents/forensics";
import { makePdf, billLines, appendIncrementalUpdate } from "@/lib/demo-pdf";
import { verify } from "@/lib/agents/verify";
import { attachmentView, reviewerAttachmentView } from "@/lib/survey-access";

const lines = billLines({ account: "Acme Fabrication Pvt Ltd", periodEnd: "2026-09-30", kwh: 12450, renewable: 3000, substation: "Peenya 66kV", amount: 98212.5 });

/** Minimal JPEG: SOI, APP1 Exif (little-endian TIFF, IFD0 Software/DateTime + Exif IFD DateTimeOriginal), EOI. */
function jpeg(tags: { software?: string; dateTime?: string; original?: string } | null, bigEndian = false): Buffer {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  if (tags) {
    const ifd0: [number, string | number][] = [];
    if (tags.software) ifd0.push([0x0131, tags.software]);
    if (tags.dateTime) ifd0.push([0x0132, tags.dateTime]);
    const hasExif = !!tags.original;
    const n0 = ifd0.length + (hasExif ? 1 : 0);
    const ifd0Size = 2 + n0 * 12 + 4;
    const exifOff = 8 + ifd0Size;
    const exifSize = hasExif ? 2 + 12 + 4 : 0;
    let dataOff = exifOff + exifSize;
    const tiff = Buffer.alloc(dataOff + 200);
    const w16 = (v: number, o: number) => (bigEndian ? tiff.writeUInt16BE(v, o) : tiff.writeUInt16LE(v, o));
    const w32 = (v: number, o: number) => (bigEndian ? tiff.writeUInt32BE(v, o) : tiff.writeUInt32LE(v, o));
    tiff.write(bigEndian ? "MM" : "II", 0, "latin1"); w16(42, 2); w32(8, 4);
    const entry = (at: number, tag: number, s: string) => {
      const str = s + "\0";
      w16(tag, at); w16(2, at + 2); w32(str.length, at + 4);
      if (str.length <= 4) tiff.write(str, at + 8, "latin1");
      else { w32(dataOff, at + 8); tiff.write(str, dataOff, "latin1"); dataOff += str.length; }
    };
    w16(n0, 8);
    ifd0.forEach(([tag, v], i) => entry(10 + i * 12, tag, String(v)));
    if (hasExif) { const at = 10 + ifd0.length * 12; w16(0x8769, at); w16(4, at + 2); w32(1, at + 4); w32(exifOff, at + 8); }
    if (hasExif) { w16(1, exifOff); entry(exifOff + 2, 0x9003, tags.original!); }
    const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff.subarray(0, dataOff)]);
    const hdr = Buffer.alloc(4); hdr.writeUInt16BE(0xffe1, 0); hdr.writeUInt16BE(body.length + 2, 2);
    parts.push(hdr, body);
  }
  parts.push(Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}

function png(software?: string): Buffer {
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]); };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", Buffer.alloc(13)),
    ...(software ? [chunk("tEXt", Buffer.from(`Software\0${software}`, "latin1"))] : []), chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("forensics helpers", () => {
  it("recognises editing tools but not billing systems or print drivers", () => {
    for (const s of ["Adobe Photoshop 25.0 (Windows)", "GIMP 2.10.34", "Canva", "iLovePDF", "Smallpdf.com", "Sejda Desktop", "PDFescape Online", "PDF-XChange Editor 9.5", "Foxit PDF Editor 12", "Online PDF Editor"])
      expect(editingTool(s), s).not.toBeNull();
    for (const s of ["SAP NetWeaver 7.5", "Microsoft: Print To PDF", "Microsoft® Word for Microsoft 365", "JasperReports Library version 6.20", "iText® 7.2.5", "Acrobat Distiller 23.0 (Windows)", "PDF-XChange Printer 2012", "Skia/PDF m118", "Quartz PDFContext", "HDR+ 1.0.540104767zd", "iOS 17.1", null])
      expect(editingTool(s), String(s)).toBeNull();
  });

  it("parses PDF dates with time zones", () => {
    expect(parsePdfDate("D:20260105120000+05'30'")?.toISOString()).toBe("2026-01-05T06:30:00.000Z");
    expect(parsePdfDate("D:20260105120000Z")?.toISOString()).toBe("2026-01-05T12:00:00.000Z");
    expect(parsePdfDate("D:2026")?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(parsePdfDate("garbage")).toBeNull();
  });

  it("counts incremental updates, allowing linearization and signatures", () => {
    const pdf = makePdf(lines);
    expect(pdfStructure(pdf).incrementalUpdates).toBe(0);
    expect(pdfStructure(appendIncrementalUpdate(pdf, ["changed"])).incrementalUpdates).toBe(1);
    const lin = Buffer.from("%PDF-1.5\n1 0 obj << /Linearized 1 >> endobj\nstartxref\n0\n%%EOF\nxref\nstartxref\n10\n%%EOF\n");
    expect(pdfStructure(lin)).toMatchObject({ linearized: true, incrementalUpdates: 0 });
    expect(pdfSignals({}, { incrementalUpdates: 1, signatures: 1 })).toEqual([]);
    expect(pdfSignals({}, { incrementalUpdates: 2, signatures: 1 })[0]).toMatch(/saved 1 more time .*beyond digital signatures/);
  });

  it("flags modification long after creation, not same-day saves", () => {
    expect(pdfSignals({ CreationDate: "D:20260601100000Z", ModDate: "D:20260601100005Z" }, { incrementalUpdates: 0, signatures: 0 })).toEqual([]);
    expect(pdfSignals({ CreationDate: "D:20260601100000Z", ModDate: "D:20260712090000Z" }, { incrementalUpdates: 0, signatures: 0 })[0])
      .toBe("PDF was modified 41 days after it was created (created 2026-06-01, modified 2026-07-12).");
  });

  it("reads JPEG EXIF in both byte orders", () => {
    expect(readJpegExif(jpeg({ software: "Adobe Photoshop 24.1", dateTime: "2026:07:01 10:00:00", original: "2026:06:01 09:00:00" })))
      .toEqual({ software: "Adobe Photoshop 24.1", dateTime: "2026:07:01 10:00:00", dateTimeOriginal: "2026:06:01 09:00:00" });
    expect(readJpegExif(jpeg({ software: "GIMP" }, true))?.software).toBe("GIMP");
    expect(readJpegExif(jpeg(null))).toBeNull();
    expect(readJpegExif(Buffer.from("not a jpeg"))).toBeNull();
    expect(readJpegExif(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x45]))).toBeNull(); // truncated segment
  });

  it("reads PNG Software text", () => {
    expect(readPngSoftware(png("Adobe ImageReady"))).toBe("Adobe ImageReady");
    expect(readPngSoftware(png())).toBeNull();
  });

  it("image signals: editor and late modification", () => {
    expect(imageSignals({ software: "iOS 17.1", dateTime: "2026:06:01 09:00:05", dateTimeOriginal: "2026:06:01 09:00:00" })).toEqual([]);
    const s = imageSignals({ software: "Adobe Photoshop 24.1", dateTime: "2026:07:01 10:00:00", dateTimeOriginal: "2026:06:01 09:00:00" });
    expect(s).toHaveLength(2);
    expect(s[1]).toMatch(/modified 30 days after the photo was taken/);
  });
});

describe("documentForensics", () => {
  it("raises nothing for a clean generated PDF (with or without metadata)", async () => {
    expect((await documentForensics(makePdf(lines), "bill.pdf", "application/pdf")).signals).toEqual([]);
    const r = await documentForensics(makePdf(lines, { info: { Producer: "SAP NetWeaver 7.5", Creator: "Billing", CreationDate: "D:20261001080000+05'30'", ModDate: "D:20261001080000+05'30'" } }), "bill.pdf", "application/pdf");
    expect(r).toMatchObject({ kind: "pdf", producer: "SAP NetWeaver 7.5", incrementalUpdates: 0, signals: [] });
  });

  it("flags an edited PDF: editor producer, late ModDate and an incremental save", async () => {
    const pdf = appendIncrementalUpdate(makePdf(lines, { info: { Producer: "iLovePDF", Creator: "Adobe Photoshop 25.0", CreationDate: "D:20260601100000Z", ModDate: "D:20261020100000Z" } }), ["Units consumed (kWh): 2,450"]);
    const r = await documentForensics(pdf, "bill.pdf", "application/pdf");
    expect(r.producer).toBe("iLovePDF");
    expect(r.signals.join("\n")).toMatch(/modified 141 days after/);
    expect(r.signals.join("\n")).toMatch(/producer is iLovePDF/);
    expect(r.signals.join("\n")).toMatch(/creator is Adobe Photoshop/);
    expect(r.signals.join("\n")).toMatch(/saved 1 more time/);
  });

  it("does not throw on a corrupt PDF", async () => {
    const r = await documentForensics(Buffer.from("%PDF-1.4\nnonsense"), "x.pdf", "application/pdf");
    expect(r.kind).toBe("pdf");
  });

  it("images: camera photo is clean, missing EXIF is not flagged, editor is", async () => {
    expect((await documentForensics(jpeg({ software: "G991BXXU5", dateTime: "2026:06:01 09:00:00", original: "2026:06:01 09:00:00" }), "meter.jpg", "image/jpeg")).signals).toEqual([]);
    expect(await documentForensics(jpeg(null), "meter.jpg", "image/jpeg")).toMatchObject({ exif: false, signals: [] });
    expect((await documentForensics(jpeg({ software: "Adobe Photoshop 24.1" }), "meter.jpg", "image/jpeg")).signals[0]).toMatch(/Photoshop/);
    expect((await documentForensics(png("GIMP 2.10"), "meter.png", "image/png")).signals[0]).toMatch(/GIMP/);
    expect((await documentForensics(Buffer.from("a,b\n1,2"), "x.csv", "text/csv")).signals).toEqual([]);
  });
});

describe("integration with verification and vendor view", () => {
  it("adds forensic and near-duplicate warnings to the check list", () => {
    const { checks, needsReview } = verify({
      result: { documentType: "Bill", matchesExpectedType: true, summary: "", fields: {}, discovered: [], issues: [], model: "x" },
      schema: { fields: [] }, vendorName: "Acme", period: { start: new Date(), end: new Date() }, duplicateOf: [], previous: {},
      forensics: ["PDF producer is Canva"],
      nearDuplicates: [{ attachmentId: "a1", vendorName: "Zenith Plastics", sameVendor: false, periodKey: "2026-Q2", similarity: 0.94 }],
    });
    expect(checks).toEqual([
      { code: "forensics", level: "warn", message: "PDF producer is Canva" },
      { code: "near_duplicate", level: "warn", message: "Nearly identical to a document Zenith Plastics submitted for 2026-Q2 (94% similar)." },
    ]);
    expect(needsReview).toBe(true);
  });

  it("hides reviewer-only checks and stored forensics from vendors", () => {
    const a = {
      id: "a", questionKey: "q", filename: "f.pdf", status: "EXTRACTED", agent: "pdf", summary: null, documentType: null, error: null,
      extraction: { fields: {}, fingerprint: { v: 1 }, forensics: { signals: ["x"] } },
      checks: [{ code: "forensics", level: "warn", message: "x" }, { code: "near_duplicate", level: "warn", message: "y" }, { code: "duplicate", level: "fail", message: "z" }, { code: "period", level: "pass", message: "ok" }],
    };
    const v = attachmentView(a) as unknown as { extraction: Record<string, unknown>; checks: { code: string }[] };
    expect(v.checks.map((c) => c.code)).toEqual(["period"]);
    expect(Object.keys(v.extraction)).toEqual(["fields"]);
    expect((reviewerAttachmentView(a) as unknown as { checks: unknown[] }).checks).toHaveLength(4);
  });
});
