/**
 * Column lists for every PUBLIC read. Kept in one pure module so a unit test
 * can assert that no secret column (private details, claim hash, expected
 * answers) is ever selected for a public response.
 */
export const PUBLIC_ITEM_COLUMNS =
  "id, item_type, item_name, category, description, color, brand, location, reported_at, image_url, ai_analysis, status, is_demo, created_at";

export const PUBLIC_MATCH_COLUMNS =
  "id, lost_item_id, found_item_id, matching_score, matching_explanation, score_breakdown, matching_reasons, confidence_label, coverage, explanation_source, verification_status, recovery_status, workflow_status, attempts_used, max_attempts, locked_until, created_at";

export const PUBLIC_QUESTION_COLUMNS = "id, question, position, generated_by";

export const SECRET_COLUMN_NAMES = [
  "private_details",
  "claim_code_hash",
  "expected_answer",
  "accepted_variants",
  "source_field",
] as const;
