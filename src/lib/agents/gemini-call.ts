import { ApiError } from "@google/genai";

/** For generateContent, 404 can mean the selected model is unavailable to the project. */
const MODEL_FALLBACK_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

export class GeminiTimeoutError extends Error {
  constructor(model: string, ms: number) {
    super(`Gemini model ${model} did not respond within ${Math.round(ms / 1000)} seconds`);
    this.name = "GeminiTimeoutError";
  }
}

function canUseFallback(err: unknown): boolean {
  return (err instanceof ApiError && MODEL_FALLBACK_STATUSES.has(err.status)) || err instanceof GeminiTimeoutError;
}

/**
 * Runs a Gemini call on the primary model, then once on the fallback model if
 * the primary is unavailable, overloaded or too slow. Each attempt has its own time limit.
 * Returns the model that actually answered so logs and UI show the truth.
 */
export async function withModelFallback<T>(
  models: { model: string; fallbackModel: string },
  call: (model: string, signal: AbortSignal) => Promise<T>,
  limits: { primaryMs: number; fallbackMs: number },
): Promise<{ value: T; model: string }> {
  const plan: [string, number][] = [[models.model, limits.primaryMs]];
  if (models.fallbackModel !== models.model) plan.push([models.fallbackModel, limits.fallbackMs]);

  let lastError: unknown;
  for (const [model, ms] of plan) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return { value: await call(model, controller.signal), model };
    } catch (err) {
      lastError = controller.signal.aborted ? new GeminiTimeoutError(model, ms) : err;
      if (!canUseFallback(lastError)) throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}
