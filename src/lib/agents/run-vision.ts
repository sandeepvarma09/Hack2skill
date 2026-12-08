import { analyzeItemImage } from "./vision-agent";
import { toStoredAnalysis, type StoredAnalysis } from "./schemas";
import { saveAnalysis, type UploadedImage } from "@/lib/db/items";

/**
 * Runs the Vision Agent for a saved item and stores the outcome (success or
 * failure) in items.ai_analysis. Never throws: the report stays saved even
 * when analysis fails, so the UI can offer a retry and manual entry.
 */
export async function runVisionForItem(itemId: string, image: UploadedImage): Promise<StoredAnalysis> {
  const analysis = toStoredAnalysis(await analyzeItemImage({ bytes: image.bytes, mimeType: image.mime }));
  try {
    await saveAnalysis(itemId, analysis);
  } catch (err) {
    console.error("Saving AI analysis failed", err);
  }
  return analysis;
}
