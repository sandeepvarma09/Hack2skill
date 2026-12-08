import type { UploadedImage } from "@/lib/db/items";
import { MAX_IMAGE_BYTES } from "@/lib/report-schema";

/** Detects JPEG/PNG/WebP from file signature bytes, ignoring the client-supplied type. */
export function detectImageMime(bytes: Uint8Array): UploadedImage["mime"] | null {
  const at = (i: number) => bytes[i];
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => at(i) === b)
  ) {
    return "image/png";
  }
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Reads and validates the `image` field of a multipart form (presence, size, real type). */
export async function readImageField(
  form: FormData,
): Promise<{ ok: true; image: UploadedImage } | { ok: false; status: number; error: string }> {
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { ok: false, status: 400, error: "An item photo is required" };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, status: 413, error: "Image must be 5 MB or smaller" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (!mime) return { ok: false, status: 415, error: "Image must be a real JPG, PNG or WebP file" };
  return { ok: true, image: { bytes, mime } };
}

const MAX_UPLOAD_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
type ImageFormResult = { ok: true; form: FormData } | { ok: false; status: number; error: string };

/** Limits the complete multipart request before passing it to the multipart parser. */
export async function readImageForm(request: Request): Promise<ImageFormResult> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "multipart/form-data") {
    return { ok: false, status: 415, error: "Expected multipart/form-data" };
  }

  const tooLarge = { ok: false, status: 413, error: "Photo upload request is too large" } as const;
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_REQUEST_BYTES) return tooLarge;
  if (!request.body) return { ok: false, status: 400, error: "Expected multipart/form-data" };

  const reader = request.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_UPLOAD_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);
        return tooLarge;
      }
      if (value.byteLength > 0) chunks.push(value);
    }

    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const form = await new Response(bytes, { headers: { "content-type": contentType } }).formData();
    return { ok: true, form };
  } catch {
    return { ok: false, status: 400, error: "Invalid multipart form" };
  } finally {
    reader.releaseLock();
  }
}
