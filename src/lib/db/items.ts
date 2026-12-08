import { randomUUID } from "node:crypto";
import type { Category, Report, ReportStatus, ReportType } from "@/types";
import type { ReportInput } from "@/lib/report-schema";
import { IMAGE_BUCKET, getServiceClient } from "@/lib/supabase/server";
import { PUBLIC_ITEM_COLUMNS } from "./columns";
import { generateClaimCode, hashClaimCode } from "@/lib/auth/claim";
import { parseStoredAnalysis, type StoredAnalysis } from "@/lib/agents/schemas";
import { earlierItemStatuses } from "@/lib/agents/workflow";

/**
 * Data layer for items. Server-only: uses the service-role client.
 * Every read selects PUBLIC_COLUMNS explicitly; private details live in a
 * separate table and are never returned from here.
 */

const PUBLIC_COLUMNS = PUBLIC_ITEM_COLUMNS;

interface ItemRow {
  id: string;
  item_type: ReportType;
  item_name: string;
  category: Category;
  description: string;
  color: string;
  brand: string | null;
  location: string;
  reported_at: string;
  image_url: string | null;
  ai_analysis: unknown;
  is_demo: boolean;
  status: ReportStatus;
  created_at: string;
}

export class DbError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
    this.name = "DbError";
  }
}

/** Adds a migration hint when a column/table from a later migration is missing. */
function dbFail(action: string, error: { message: string; code?: string }): DbError {
  if (error.code === "42703" || error.code === "42P01" || error.code === "PGRST204" || error.code === "PGRST205") {
    return new DbError(`${action}: database schema is out of date. Run supabase/migrations 001 to 004 in order in the Supabase SQL Editor.`, 503);
  }
  return new DbError(`${action}: ${error.message}`);
}

function toReport(row: ItemRow): Report {
  return {
    id: row.id,
    type: row.item_type,
    itemName: row.item_name,
    category: row.category,
    description: row.description,
    colour: row.color,
    brand: row.brand,
    location: row.location,
    occurredAt: row.reported_at,
    imageUrl: row.image_url,
    status: row.status,
    reporterName: null,
    aiAnalysis: parseStoredAnalysis(row.ai_analysis),
    isDemo: row.is_demo === true,
    createdAt: row.created_at,
  };
}

export interface ListItemsOptions {
  type?: ReportType;
  status?: ReportStatus;
  /** Any of these statuses (SQL IN filter). */
  statuses?: ReportStatus[];
  /** Only items whose reported_at lies within this many days of `around`. */
  window?: { around: string; days: number };
  /** Only reports created by this signed-in user. */
  userId?: string;
  limit?: number;
}

export async function listItems({ type, status, statuses, window, userId, limit = 50 }: ListItemsOptions = {}): Promise<Report[]> {
  let query = getServiceClient()
    .from("items")
    .select(PUBLIC_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (type) query = query.eq("item_type", type);
  if (status) query = query.eq("status", status);
  if (statuses?.length) query = query.in("status", statuses);
  if (userId) query = query.eq("user_id", userId);
  if (window) {
    const centre = Date.parse(window.around);
    const span = window.days * 86_400_000;
    query = query
      .gte("reported_at", new Date(centre - span).toISOString())
      .lte("reported_at", new Date(centre + span).toISOString());
  }

  const { data, error } = await query;
  if (error) throw dbFail("Could not load reports", error);
  return (data as ItemRow[]).map(toReport);
}

export async function getItem(id: string): Promise<Report | null> {
  const { data, error } = await getServiceClient().from("items").select(PUBLIC_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw dbFail("Could not load report", error);
  return data ? toReport(data as ItemRow) : null;
}

export async function updateItemStatus(id: string, status: ReportStatus): Promise<Report | null> {
  const { data, error } = await getServiceClient()
    .from("items")
    .update({ status })
    .eq("id", id)
    .select(PUBLIC_COLUMNS)
    .maybeSingle();
  if (error) throw dbFail("Could not update status", error);
  return data ? toReport(data as ItemRow) : null;
}

export interface UploadedImage {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png" | "image/webp";
}

const EXTENSIONS: Record<UploadedImage["mime"], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Uploads the image, inserts the public item, then the private details.
 * Rolls back the item row and the file if a later step fails.
 */
/** Returns the claim code ONCE for lost reports; it is never stored in plain text. */
export async function createItem(
  input: ReportInput,
  image: UploadedImage,
  options: { demoKey?: string; userId?: string | null } = {},
): Promise<{ report: Report; claimCode: string | null }> {
  const supabase = getServiceClient();
  const path = `${input.type}/${randomUUID()}.${EXTENSIONS[image.mime]}`;

  const upload = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, image.bytes, { contentType: image.mime, upsert: false });
  if (upload.error) throw new DbError(`Image upload failed: ${upload.error.message}`);
  const imageUrl = supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;

  const removeImage = () => supabase.storage.from(IMAGE_BUCKET).remove([path]);

  const { data, error } = await supabase
    .from("items")
    .insert({
      item_type: input.type,
      item_name: input.itemName,
      category: input.category,
      description: input.description,
      color: input.colour,
      brand: input.brand || null,
      location: input.location,
      reported_at: new Date(input.occurredAt).toISOString(),
      image_url: imageUrl,
      user_id: options.userId ?? null,
      ...(options.demoKey ? { is_demo: true, demo_key: options.demoKey } : {}),
    })
    .select(PUBLIC_COLUMNS)
    .single();
  if (error || !data) {
    await removeImage();
    throw new DbError(`Could not save report: ${error?.message ?? "no row returned"}`);
  }
  const item = data as ItemRow;

  // Lost reports always get a private row: owner notes + claim code hash.
  let claimCode: string | null = null;
  if (input.type === "lost" || input.privateDetails) {
    claimCode = input.type === "lost" ? generateClaimCode() : null;
    const priv = await supabase.from("item_private_details").insert({
      item_id: item.id,
      private_details: input.privateDetails ? { ownerNotes: input.privateDetails } : {},
      claim_code_hash: claimCode ? hashClaimCode(claimCode) : null,
    });
    if (priv.error) {
      await supabase.from("items").delete().eq("id", item.id);
      await removeImage();
      throw new DbError(`Could not save private details: ${priv.error.message}`);
    }
  }

  return { report: toReport(item), claimCode };
}

export async function saveAnalysis(id: string, analysis: StoredAnalysis): Promise<void> {
  const { error } = await getServiceClient().from("items").update({ ai_analysis: analysis }).eq("id", id);
  if (error) throw dbFail("Could not save AI analysis", error);
}

/** Downloads an item's stored photo for re-analysis. */
export async function downloadItemImage(report: Report): Promise<UploadedImage | null> {
  if (!report.imageUrl) return null;
  const marker = `/object/public/${IMAGE_BUCKET}/`;
  const index = report.imageUrl.indexOf(marker);
  if (index === -1) return null;
  const path = decodeURIComponent(report.imageUrl.slice(index + marker.length));

  const { data, error } = await getServiceClient().storage.from(IMAGE_BUCKET).download(path);
  if (error || !data) throw new DbError(`Could not download image: ${error?.message ?? "missing file"}`);
  const mime = data.type as UploadedImage["mime"];
  return { bytes: new Uint8Array(await data.arrayBuffer()), mime: mime in EXTENSIONS ? mime : "image/jpeg" };
}

export async function getItemsByIds(ids: string[]): Promise<Report[]> {
  if (ids.length === 0) return [];
  const { data, error } = await getServiceClient().from("items").select(PUBLIC_COLUMNS).in("id", ids);
  if (error) throw dbFail("Could not load reports", error);
  return (data as ItemRow[]).map(toReport);
}

/** Moves items from open to matched. Never downgrades later statuses. */
export async function markItemsMatched(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await getServiceClient().from("items").update({ status: "matched" }).in("id", ids).eq("status", "open");
  if (error) throw dbFail("Could not update item status", error);
}

export interface PrivateRecord {
  ownerNotes: string | null;
  claimCodeHash: string | null;
}

/** SERVER ONLY. Reads the private row for an item. Never return this from a public route. */
export async function getPrivateRecord(itemId: string): Promise<PrivateRecord | null> {
  const { data, error } = await getServiceClient()
    .from("item_private_details")
    .select("private_details, claim_code_hash")
    .eq("item_id", itemId)
    .maybeSingle();
  if (error) throw dbFail("Could not load private details", error);
  if (!data) return null;
  const details = (data.private_details ?? {}) as { ownerNotes?: unknown };
  return {
    ownerNotes: typeof details.ownerNotes === "string" && details.ownerNotes.trim() ? details.ownerNotes : null,
    claimCodeHash: (data.claim_code_hash as string | null) ?? null,
  };
}

export async function setItemStatus(id: string, status: ReportStatus): Promise<void> {
  const { error } = await getServiceClient().from("items").update({ status }).eq("id", id);
  if (error) throw dbFail("Could not update item status", error);
}

/** Advance only from allowed current states so a stale match cannot reopen a report. */
export async function advanceItemStatuses(ids: string[], status: ReportStatus): Promise<void> {
  const allowed = earlierItemStatuses(status);
  if (!ids.length || !allowed.length) return;
  const { error } = await getServiceClient().from("items")
    .update({ status })
    .in("id", ids)
    .in("status", allowed);
  if (error) throw dbFail("Could not advance item statuses", error);
}
