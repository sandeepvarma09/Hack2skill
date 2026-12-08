import { z } from "zod";
import { listMatchViews } from "@/lib/db/matches";
import { handleRouteError, jsonError } from "@/lib/api";

const querySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

/** All matches ranked by score. Public item fields only. */
export async function GET(request: Request) {
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return jsonError(400, "Invalid query");
  try {
    return Response.json({ matches: await listMatchViews(query.data.limit) });
  } catch (err) {
    return handleRouteError(err);
  }
}
