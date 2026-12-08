import { z } from "zod";
import { CATEGORIES } from "@/types";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Shared by the client form now and by the API route in Phase 2. */
export const reportSchema = z.object({
  type: z.enum(["lost", "found"]),
  itemName: z.string().trim().min(2, "Enter the item name").max(80),
  category: z.enum(CATEGORIES, { message: "Choose a category" }),
  description: z.string().trim().min(10, "Describe the item in at least 10 characters").max(1000),
  colour: z.string().trim().min(2, "Enter the main colour").max(40),
  brand: z.string().trim().max(40).optional(),
  location: z.string().trim().min(3, "Enter where it happened").max(120),
  occurredAt: z
    .string()
    .min(1, "Choose the date and time")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date")
    .refine((v) => Date.parse(v) <= Date.now() + 60_000, "Date cannot be in the future"),
  privateDetails: z.string().trim().max(500).optional(),
});

export type ReportInput = z.infer<typeof reportSchema>;

export function validateImage(file: File): string | null {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "Use a JPG, PNG or WebP image";
  }
  if (file.size > MAX_IMAGE_BYTES) return "Image must be 5 MB or smaller";
  return null;
}
