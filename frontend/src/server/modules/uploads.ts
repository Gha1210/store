import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { api } from "../router";
import { config } from "../config";
import { HttpError, bad } from "../http";

/**
 * Uploads one image file and gives back its public URL; the URL is then saved through the normal endpoints.
 * Supabase Storage when SUPABASE_URL + SUPABASE_SERVICE_KEY are set, otherwise a local folder served at /uploads.
 */
export function uploadRoot(): string {
  return path.resolve(process.cwd(), config().storage.localDir);
}

async function store(rel: string, bytes: Buffer, contentType: string): Promise<string> {
  const s = config().storage;
  if (s.supabaseUrl && s.supabaseKey) {
    const base = s.supabaseUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/storage/v1/object/${s.supabaseBucket}/${rel}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${s.supabaseKey}`,
        apikey: s.supabaseKey,
        "Content-Type": contentType,
        "Cache-Control": "max-age=31536000",
        "x-upsert": "false",
      },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Supabase upload failed: ${res.status} ${await res.text()}`);
    return `${base}/storage/v1/object/public/${s.supabaseBucket}/${rel}`;
  }
  const root = uploadRoot();
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) throw new Error("Bad path");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  return `${s.publicBaseUrl}/uploads/${rel}`;
}

export function detect(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

const MAX = 10 * 1024 * 1024;

async function save(form: FormData, folder: string) {
  const file = form.get("file");
  if (!file || typeof file === "string") throw bad("لم يتم إرسال ملف");
  if (file.size > MAX) throw new HttpError(413, "حجم الصورة أكبر من 10 ميغابايت");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) throw bad("الملف فارغ");
  const ext = detect(bytes);   // trust the file's bytes, not its name or the browser's content type
  if (!ext) throw bad("نوع الصورة غير مدعوم (JPG أو PNG أو WEBP فقط)");
  const d = new Date();
  const rel = `${folder}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
  try {
    return { url: await store(rel, bytes, "image/" + (ext === "jpg" ? "jpeg" : ext)) };
  } catch (e) {
    console.error("Image upload failed", e);
    throw new HttpError(502, "تعذر حفظ الصورة، حاول مرة ثانية");
  }
}

api.post("/api/admin/uploads/images", async (c) => save(await c.form(), "products"));
/** Staff upload CliQ transfer screenshots for the orders they handle. */
api.post("/api/staff/uploads/images", async (c) => save(await c.form(), "proofs"));
