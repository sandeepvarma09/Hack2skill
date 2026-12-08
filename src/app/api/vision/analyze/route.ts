import { analyzeItemImage } from "@/lib/agents/vision-agent";
import { readImageField, readImageForm } from "@/lib/image-check";
import { jsonError } from "@/lib/api";

// Calls Gemini; allow time on serverless hosts.
export const maxDuration = 60;

const STATUS_BY_CODE = {
  not_configured: 503,
  invalid_image: 400,
  timeout: 504,
  rate_limited: 429,
  blocked: 422,
  invalid_response: 502,
  api_error: 502,
} as const;

/** Analyses a photo without saving anything. Used to pre-fill the report form. */
export async function POST(request: Request) {
  const parsedForm = await readImageForm(request);
  if (!parsedForm.ok) return jsonError(parsedForm.status, parsedForm.error);
  const { form } = parsedForm;
  const read = await readImageField(form);
  if (!read.ok) return jsonError(read.status, read.error);

  const result = await analyzeItemImage({ bytes: read.image.bytes, mimeType: read.image.mime });
  if (!result.ok) return Response.json({ error: result.error.message, code: result.error.code }, { status: STATUS_BY_CODE[result.error.code] });
  return Response.json(result);
}
