import { z } from "zod";
import { CATEGORIES } from "@/types";

/** Structured output the Vision Agent must return. Also sent to Gemini as the JSON schema. */
export const visionResultSchema = z.object({
  category: z.enum(CATEGORIES).describe("Closest app category for the main object"),
  object_type: z.string().min(1).max(80).describe("Specific kind of object, e.g. 'Laptop backpack'"),
  color: z.array(z.string().min(1).max(30)).min(1).max(5).describe("Main visible colours, most dominant first"),
  brand: z.string().min(1).max(60).describe("Brand only if a logo or name is clearly visible, else 'Unknown'"),
  shape: z.string().min(1).max(80).describe("Overall shape, or 'Unknown'"),
  material: z.string().min(1).max(80).describe("Apparent material, or 'Unknown'"),
  distinguishing_features: z
    .array(z.string().min(1).max(160))
    .max(10)
    .describe("Only features clearly visible in the photo: stickers, scratches, keychains, text"),
  additional_observations: z.array(z.string().min(1).max(200)).max(6).describe("Other visible facts useful for matching"),
  confidence: z.number().min(0).max(1).describe("Confidence that the description is correct, 0 to 1"),
});

export type VisionData = z.infer<typeof visionResultSchema>;

export type VisionErrorCode =
  | "not_configured"
  | "invalid_image"
  | "timeout"
  | "rate_limited"
  | "blocked"
  | "invalid_response"
  | "api_error";

export type VisionResult =
  | { ok: true; data: VisionData; model: string; analysedAt: string }
  | { ok: false; error: { code: VisionErrorCode; message: string } };

/** Shape stored in items.ai_analysis. */
export type StoredAnalysis =
  | { status: "completed"; agent: "vision"; model: string; analysed_at: string; result: VisionData }
  | { status: "failed"; agent: "vision"; attempted_at: string; error: { code: VisionErrorCode; message: string } };

export function toStoredAnalysis(result: VisionResult): StoredAnalysis {
  return result.ok
    ? { status: "completed", agent: "vision", model: result.model, analysed_at: result.analysedAt, result: result.data }
    : { status: "failed", agent: "vision", attempted_at: new Date().toISOString(), error: result.error };
}

const storedSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("completed"),
    agent: z.literal("vision"),
    model: z.string(),
    analysed_at: z.string(),
    result: visionResultSchema,
  }),
  z.object({
    status: z.literal("failed"),
    agent: z.literal("vision"),
    attempted_at: z.string(),
    error: z.object({ code: z.string() as z.ZodType<VisionErrorCode>, message: z.string() }),
  }),
]);

/** Parses the jsonb column; returns null for '{}' or unrecognised data. */
export function parseStoredAnalysis(value: unknown): StoredAnalysis | null {
  const parsed = storedSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
