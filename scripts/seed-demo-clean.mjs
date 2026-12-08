// Deletes ONLY rows with items.is_demo = true (matches/questions/events cascade) and their photos.
import { createClient } from "@supabase/supabase-js";
import { rmSync } from "node:fs";
import { loadEnv } from "./env.mjs";

const env = loadEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data, error } = await service.from("items").select("id, demo_key, image_url").eq("is_demo", true);
if (error) throw new Error(error.message);
console.log(`Found ${data.length} demo reports: ${data.map((d) => d.demo_key).join(", ") || "none"}`);
if (data.length) {
  const paths = data.map((d) => d.image_url?.split("/object/public/item-images/")[1]).filter(Boolean);
  if (paths.length) await service.storage.from("item-images").remove(paths);
  const del = await service.from("items").delete().eq("is_demo", true);
  if (del.error) throw new Error(del.error.message);
  console.log(`Deleted ${data.length} demo reports and ${paths.length} photos.`);
}
rmSync(".demo-claim.local", { force: true });
