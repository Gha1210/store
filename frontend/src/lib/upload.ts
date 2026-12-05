import { api } from "./api";

const MAX_SIDE = 1600;      // big enough for a zoomed product photo on a phone
const QUALITY = 0.85;

/**
 * Phone photos are often 3–12 MB. Shrink to at most 1600px on the long side as JPEG before
 * uploading: faster on mobile data, and the storefront loads faster. Falls back to the
 * original file if the browser cannot decode it.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);   // applies the photo's EXIF rotation
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_500_000 && file.type !== "image/heic") { bmp.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";                      // PNG transparency -> white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", QUALITY));
    return blob ?? file;
  } catch {
    return file;
  }
}

/**
 * Uploads one image from the PC or phone and returns its public URL.
 * `area` picks the endpoint: admins upload product photos, staff upload CliQ transfer proofs.
 */
export async function uploadImage(file: File, area: "admin" | "staff" = "admin"): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("الملف ليس صورة");
  const form = new FormData();
  form.append("file", await shrink(file), "photo.jpg");
  const res = await api<{ url: string }>(`${area}/uploads/images`, { method: "POST", body: form });
  return res.url;
}
