/**
 * Specialist reader agents. Each turns one kind of attachment into a NormalizedDoc:
 * plain text where we can get it cheaply and exactly, plus visual blocks (PDF pages,
 * images, video keyframes) for the vision model when text alone isn't enough.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

const run = promisify(execFile);

export type VisualBlock = Anthropic.ImageBlockParam | Anthropic.DocumentBlockParam;
export interface NormalizedDoc {
  agent: "pdf" | "pdf-ocr" | "image" | "docx" | "spreadsheet" | "video" | "text";
  text: string;
  visuals: VisualBlock[];
  notes: string[];
}

const IMAGE_MIME: Record<string, Anthropic.Base64ImageSource["media_type"]> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
};
const ext = (f: string) => path.extname(f).slice(1).toLowerCase();
const MAX_TEXT = 400_000;

export function routeAgent(filename: string, mime: string): NormalizedDoc["agent"] | null {
  const e = ext(filename);
  if (e === "pdf" || mime === "application/pdf") return "pdf";
  if (IMAGE_MIME[e] || mime.startsWith("image/")) return "image";
  if (e === "docx") return "docx";
  if (["xlsx", "csv", "tsv"].includes(e)) return "spreadsheet";
  if (["mp4", "mov", "webm", "mkv", "avi"].includes(e) || mime.startsWith("video/")) return "video";
  if (["txt", "md", "json", "xml", "html", "eml"].includes(e) || mime.startsWith("text/")) return "text";
  return null;
}

async function withTemp<T>(data: Buffer, name: string, fn: (file: string, dir: string) => Promise<T>) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "assay-"));
  const file = path.join(dir, "input" + path.extname(name));
  await fs.writeFile(file, data);
  try { return await fn(file, dir); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

/** PDF agent: exact text layer via pdftotext; scanned PDFs fall through to vision OCR on the PDF itself. */
async function readPdf(data: Buffer, name: string): Promise<NormalizedDoc> {
  let text = "";
  try {
    // Prefer poppler's layout-preserving output when installed…
    text = await withTemp(data, name, async (f) => (await run("pdftotext", ["-layout", f, "-"], { maxBuffer: 50 * 1024 * 1024 })).stdout);
  } catch {
    // …otherwise pure-JS extraction (serverless hosts have no poppler).
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(data));
      text = (await extractText(pdf, { mergePages: false })).text.join("\n");
    } catch { /* unreadable PDF: rely on vision */ }
  }
  const meaningful = text.replace(/\s+/g, "").length;
  const pdfBlock: VisualBlock = { type: "document", source: { type: "base64", media_type: "application/pdf", data: data.toString("base64") } };
  if (meaningful < 200) {
    return { agent: "pdf-ocr", text: "", visuals: [pdfBlock], notes: ["No text layer found - treated as a scanned document (OCR via vision)."] };
  }
  // Text layer present: still attach the PDF (≤ 10 MB) so tables/stamps/logos are visible to the model.
  return { agent: "pdf", text: text.slice(0, MAX_TEXT), visuals: data.length < 10 * 1024 * 1024 ? [pdfBlock] : [], notes: [] };
}

async function readImage(data: Buffer, name: string, mime: string): Promise<NormalizedDoc> {
  const media = IMAGE_MIME[ext(name)] ?? (Object.values(IMAGE_MIME).includes(mime as never) ? (mime as Anthropic.Base64ImageSource["media_type"]) : null);
  if (!media) throw new Error(`Unsupported image format "${ext(name)}". Use JPG, PNG, GIF or WEBP.`);
  return { agent: "image", text: "", visuals: [{ type: "image", source: { type: "base64", media_type: media, data: data.toString("base64") } }], notes: ["Image read with vision OCR."] };
}

async function readDocx(data: Buffer): Promise<NormalizedDoc> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ buffer: data });
  return { agent: "docx", text: r.value.slice(0, MAX_TEXT), visuals: [], notes: r.messages.map((m) => m.message).slice(0, 5) };
}

async function readSheet(data: Buffer, name: string): Promise<NormalizedDoc> {
  const e = ext(name);
  if (e === "csv" || e === "tsv") {
    const Papa = (await import("papaparse")).default;
    const rows = Papa.parse<string[]>(data.toString("utf8"), { delimiter: e === "tsv" ? "\t" : "" }).data;
    return { agent: "spreadsheet", text: rows.slice(0, 5000).map((r) => r.join(" | ")).join("\n"), visuals: [], notes: rows.length > 5000 ? ["Truncated to first 5000 rows."] : [] };
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as unknown as ArrayBuffer);
  const parts: string[] = [];
  wb.eachSheet((ws) => {
    parts.push(`## Sheet: ${ws.name}`);
    ws.eachRow({ includeEmpty: false }, (row, i) => {
      if (i > 5000) return;
      const vals = (row.values as unknown[]).slice(1).map((v) => {
        if (v && typeof v === "object" && "result" in (v as object)) return String((v as { result: unknown }).result);
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        return v === null || v === undefined ? "" : String(v);
      });
      parts.push(vals.join(" | "));
    });
  });
  return { agent: "spreadsheet", text: parts.join("\n").slice(0, MAX_TEXT), visuals: [], notes: [] };
}

/** Video agent: samples evenly spaced keyframes with ffmpeg and hands them to the vision model. */
async function readVideo(data: Buffer, name: string): Promise<NormalizedDoc> {
  try { await run("ffmpeg", ["-version"]); } catch {
    return { agent: "video", text: "", visuals: [], notes: ["Video stored. Frame analysis needs ffmpeg, which isn't available on this host — a reviewer should watch it."] };
  }
  return withTemp(data, name, async (file, dir) => {
    let duration = 0;
    try {
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
      duration = parseFloat(stdout) || 0;
    } catch { /* ignore */ }
    const frames = 8;
    const fps = duration > 0 ? Math.min(1, frames / duration) : 0.5;
    await run("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=${fps},scale='min(1280,iw)':-2`, "-frames:v", String(frames), "-q:v", "4", path.join(dir, "f%02d.jpg")]);
    const files = (await fs.readdir(dir)).filter((f) => f.startsWith("f") && f.endsWith(".jpg")).sort();
    const visuals: VisualBlock[] = [];
    for (const f of files) visuals.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await fs.readFile(path.join(dir, f))).toString("base64") } });
    return {
      agent: "video" as const, text: "", visuals,
      notes: [`Sampled ${visuals.length} keyframes from ${duration ? duration.toFixed(0) + "s" : "unknown-length"} video. Audio is not transcribed in this version.`],
    };
  });
}

export async function normalize(data: Buffer, filename: string, mime: string): Promise<NormalizedDoc> {
  const agent = routeAgent(filename, mime);
  switch (agent) {
    case "pdf": return readPdf(data, filename);
    case "image": return readImage(data, filename, mime);
    case "docx": return readDocx(data);
    case "spreadsheet": return readSheet(data, filename);
    case "video": return readVideo(data, filename);
    case "text": return { agent: "text", text: data.toString("utf8").slice(0, MAX_TEXT), visuals: [], notes: [] };
    default: throw new Error(`No agent can read "${filename}" (${mime}).`);
  }
}
