import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getGeminiEnv } from "@/lib/env";
import { withModelFallback } from "./gemini-call";

/**
 * Text-only Gemini call with structured JSON output validated by zod.
 * Returns null on any failure (missing key, timeout, invalid JSON) so the
 * caller can fall back deterministically. Server only.
 */
export async function generateJson<T extends z.ZodType>(
  schema: T,
  systemInstruction: string,
  prompt: string,
  limits = { primaryMs: 12_000, fallbackMs: 20_000 },
): Promise<z.infer<T> | null> {
  const env = getGeminiEnv();
  if (!env) return null;
  try {
    const ai = new GoogleGenAI({ apiKey: env.apiKey });
    const { value: response } = await withModelFallback(
      env,
      (model, signal) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema: z.toJSONSchema(schema),
            abortSignal: signal,
          },
        }),
      limits,
    );
    if (!response.text) return null;
    const parsed = schema.safeParse(JSON.parse(response.text));
    return parsed.success ? parsed.data : null;
  } catch (err) {
    console.error("Gemini JSON call failed", err instanceof Error ? err.message : err);
    return null;
  }
}
