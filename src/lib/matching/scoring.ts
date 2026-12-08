/**
 * Deterministic matching score between one lost and one found report.
 * Pure: no I/O, no clock, no LLM. Same inputs always give the same output.
 *
 * "Visual" here is ATTRIBUTE-BASED VISUAL COMPATIBILITY: it compares the
 * attributes the Vision Agent extracted (or the user typed). It is not an
 * image-to-image similarity; no image embeddings are used.
 *
 * Only relative type-only imports so Node can run the tests with type stripping.
 */
import type { Category, ReportStatus, ReportType } from "../../types";
import type { VisionData } from "../agents/schemas";

export const SCORING_VERSION = "v1";
export const MIN_MATCH_SCORE = 35;
export const LOW_COVERAGE = 0.5;
export const LOW_COVERAGE_CAP = 60;

export const WEIGHTS = {
  visual: 35,
  description: 25,
  category: 15,
  location: 15,
  time: 10,
} as const;

export type SignalKey = keyof typeof WEIGHTS;

export const SIGNAL_LABELS: Record<SignalKey, string> = {
  visual: "Attribute-based visual compatibility",
  description: "Description similarity",
  category: "Category",
  location: "Location",
  time: "Time",
};

export interface MatchableItem {
  id: string;
  type: ReportType;
  status: ReportStatus;
  category: Category | null;
  itemName: string;
  description: string | null;
  colour: string | null;
  brand: string | null;
  location: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** ISO timestamp of when it was lost/found. */
  occurredAt: string | null;
  vision: VisionData | null;
}

export interface SignalScore {
  /** 0..1, or null when the signal is unavailable. */
  score: number | null;
  weight: number;
  available: boolean;
  detail: string;
}

export type ConfidenceLabel = "high" | "medium" | "low";

export interface MatchResult {
  lost_item_id: string;
  found_item_id: string;
  matching_score: number;
  score_breakdown: Record<SignalKey, SignalScore>;
  matching_reasons: string[];
  status: "potential_match";
  confidence_label: ConfidenceLabel;
  coverage: number;
  signals_used: SignalKey[];
  scoring_version: string;
}

const MATCHABLE_STATUSES: ReportStatus[] = ["open", "matched"];

/** Hard rules: lost vs found, different items, both still active. */
export function canCompare(a: MatchableItem, b: MatchableItem): boolean {
  return (
    a.id !== b.id &&
    a.type !== b.type &&
    MATCHABLE_STATUSES.includes(a.status) &&
    MATCHABLE_STATUSES.includes(b.status)
  );
}

// ---------------------------------------------------------------- text utils

const STOPWORDS = new Set(
  "a an the and or of in on at to for with from by near my is was it its this that there has have had i me we our your one some very left right inside outside next floor room area block side".split(
    " ",
  ),
);

const SYNONYMS: Record<string, string> = {
  gray: "grey",
  colour: "color",
  bag: "bag",
  backpack: "bag",
  rucksack: "bag",
  schoolbag: "bag",
  handbag: "bag",
  purse: "wallet",
  billfold: "wallet",
  phone: "phone",
  mobile: "phone",
  smartphone: "phone",
  cellphone: "phone",
  iphone: "phone",
  earphones: "earbuds",
  earphone: "earbuds",
  headphones: "earbuds",
  airpods: "earbuds",
  specs: "glasses",
  spectacles: "glasses",
  eyeglasses: "glasses",
  bottle: "bottle",
  flask: "bottle",
  canteen: "cafeteria",
  cafe: "cafeteria",
  mess: "cafeteria",
  lib: "library",
  laboratory: "lab",
  hall: "hall",
  auditorium: "auditorium",
  key: "key",
  keychain: "keychain",
  keyring: "keychain",
  lanyard: "lanyard",
  notebook: "notebook",
  laptop: "laptop",
  notebookcomputer: "laptop",
  macbook: "laptop",
};

const COLOUR_SYNONYMS: Record<string, string> = {
  gray: "grey",
  silver: "grey",
  charcoal: "grey",
  navy: "blue",
  "dark blue": "blue",
  "light blue": "blue",
  sky: "blue",
  teal: "green",
  olive: "green",
  maroon: "red",
  burgundy: "red",
  crimson: "red",
  beige: "brown",
  tan: "brown",
  cream: "white",
  ivory: "white",
  "off-white": "white",
  gold: "yellow",
  golden: "yellow",
  violet: "purple",
  lavender: "purple",
  pink: "pink",
  rose: "pink",
};

function stem(token: string): string {
  if (token.length > 4 && token.endsWith("es") && !token.endsWith("ses")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

export function tokens(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    const t = SYNONYMS[raw] ?? stem(raw);
    out.add(SYNONYMS[t] ?? t);
  }
  return out;
}

function intersection(a: Set<string>, b: Set<string>): string[] {
  return [...a].filter((t) => b.has(t)).sort();
}

/** Ochiai / set-cosine similarity: |A∩B| / sqrt(|A|·|B|). Robust to different lengths. */
export function setCosine(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  return intersection(a, b).length / Math.sqrt(a.size * b.size);
}

function colourSet(colours: string[]): Set<string> {
  const out = new Set<string>();
  for (const c of colours) {
    const lower = c.toLowerCase().trim();
    if (!lower || lower === "unknown") continue;
    if (COLOUR_SYNONYMS[lower]) {
      out.add(COLOUR_SYNONYMS[lower]);
      continue;
    }
    for (const word of lower.split(/[^a-z]+/)) {
      if (!word || word === "and" || word === "dark" || word === "light") continue;
      out.add(COLOUR_SYNONYMS[word] ?? word);
    }
  }
  return out;
}

function known(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase();
  return v && v !== "unknown" && v !== "n/a" && v !== "none" ? v : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ------------------------------------------------------------------- signals

interface Part {
  weight: number;
  score: number;
}

function weighted(parts: Part[]): number | null {
  const total = parts.reduce((s, p) => s + p.weight, 0);
  return total === 0 ? null : parts.reduce((s, p) => s + p.weight * p.score, 0) / total;
}

interface Signal extends SignalScore {
  reasons?: string[];
}

function visualSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const parts: Part[] = [];
  const notes: string[] = [];
  const reasons: string[] = [];

  const typeA = tokens(lost.vision?.object_type ?? lost.itemName);
  const typeB = tokens(found.vision?.object_type ?? found.itemName);
  if (typeA.size && typeB.size) {
    const s = setCosine(typeA, typeB);
    parts.push({ weight: 0.35, score: s });
    notes.push(`object type ${round2(s)}`);
  }

  const coloursA = colourSet(lost.vision?.color ?? (lost.colour ? [lost.colour] : []));
  const coloursB = colourSet(found.vision?.color ?? (found.colour ? [found.colour] : []));
  let sharedColours: string[] = [];
  if (coloursA.size && coloursB.size) {
    sharedColours = intersection(coloursA, coloursB);
    const s = sharedColours.length / Math.min(coloursA.size, coloursB.size);
    parts.push({ weight: 0.25, score: s });
    notes.push(`colour ${round2(s)}`);
  }

  const brandA = known(lost.vision?.brand) ?? known(lost.brand);
  const brandB = known(found.vision?.brand) ?? known(found.brand);
  if (brandA && brandB) {
    const same = brandA === brandB || brandA.includes(brandB) || brandB.includes(brandA);
    parts.push({ weight: 0.15, score: same ? 1 : 0 });
    notes.push(`brand ${same ? "same" : "different"}`);
    if (same) reasons.push(`Same brand reported (${lost.vision?.brand && known(lost.vision.brand) ? lost.vision.brand : lost.brand})`);
  }

  const materialA = tokens(known(lost.vision?.material));
  const materialB = tokens(known(found.vision?.material));
  if (materialA.size && materialB.size) {
    const s = setCosine(materialA, materialB);
    parts.push({ weight: 0.1, score: s });
    notes.push(`material ${round2(s)}`);
  }

  const featuresA = tokens(lost.vision?.distinguishing_features.join(" "));
  const featuresB = tokens(found.vision?.distinguishing_features.join(" "));
  if (featuresA.size && featuresB.size) {
    const shared = intersection(featuresA, featuresB);
    const s = setCosine(featuresA, featuresB);
    parts.push({ weight: 0.15, score: s });
    notes.push(`features ${round2(s)}`);
    if (shared.length >= 2) reasons.push(`Shared visible features: ${shared.slice(0, 4).join(", ")}`);
  }

  const score = weighted(parts);
  if (score !== null && score >= 0.6) {
    const what = lost.vision?.object_type ?? lost.itemName;
    const colourText = sharedColours.length ? `${sharedColours.join("/")} ` : "";
    reasons.unshift(`Both appear to be ${colourText}${what.toLowerCase()} (attribute-based visual compatibility)`);
  }
  return {
    score,
    weight: WEIGHTS.visual,
    available: score !== null,
    detail: score === null ? "Not enough information" : notes.join(", "),
    reasons,
  };
}

function descriptionSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const a = tokens(`${lost.itemName} ${lost.description ?? ""}`);
  const b = tokens(`${found.itemName} ${found.description ?? ""}`);
  if (a.size === 0 || b.size === 0) {
    return { score: null, weight: WEIGHTS.description, available: false, detail: "Not enough information" };
  }
  const shared = intersection(a, b);
  const score = setCosine(a, b);
  return {
    score,
    weight: WEIGHTS.description,
    available: true,
    detail: `${shared.length} shared key words`,
    reasons: (shared.length >= 2 && score >= 0.3 ? [`Descriptions share details: ${shared.slice(0, 5).join(", ")}`] : []),
  };
}

const RELATED_CATEGORIES: Category[][] = [
  ["bags", "accessories"],
  ["wallets_cards", "id_documents"],
  ["electronics", "accessories"],
  ["books_stationery", "bags"],
];

function categoryScore(a: Category, b: Category): number {
  if (a === b) return 1;
  if (a === "other" || b === "other") return 0.5;
  return RELATED_CATEGORIES.some((g) => g.includes(a) && g.includes(b)) ? 0.5 : 0;
}

function categorySignal(lost: MatchableItem, found: MatchableItem): Signal {
  const options: number[] = [];
  if (lost.category && found.category) options.push(categoryScore(lost.category, found.category));
  if (lost.vision && found.vision) options.push(categoryScore(lost.vision.category, found.vision.category));
  if (options.length === 0) {
    return { score: null, weight: WEIGHTS.category, available: false, detail: "Not enough information" };
  }
  const score = Math.max(...options);
  const label = (lost.category ?? lost.vision?.category ?? "").replace(/_/g, " ");
  return {
    score,
    weight: WEIGHTS.category,
    available: true,
    detail: score === 1 ? "same category" : score > 0 ? "related category" : "different category",
    reasons: (score === 1 ? [`Same category (${label})`] : []),
  };
}

function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function locationSignal(lost: MatchableItem, found: MatchableItem): Signal {
  if (lost.latitude != null && lost.longitude != null && found.latitude != null && found.longitude != null) {
    const metres = haversineMetres(lost.latitude, lost.longitude, found.latitude, found.longitude);
    const score = Math.exp(-metres / 300);
    return {
      score,
      weight: WEIGHTS.location,
      available: true,
      detail: `${Math.round(metres)} m apart`,
      reasons: (score >= 0.5 ? [`Reported about ${Math.round(metres)} m apart`] : []),
    };
  }
  const a = tokens(lost.location);
  const b = tokens(found.location);
  if (a.size === 0 || b.size === 0) {
    return { score: null, weight: WEIGHTS.location, available: false, detail: "Not enough information" };
  }
  const shared = intersection(a, b);
  let score = setCosine(a, b);
  const contained = shared.length > 0 && (shared.length === a.size || shared.length === b.size);
  if (contained) score = Math.max(score, 0.85);
  return {
    score,
    weight: WEIGHTS.location,
    available: true,
    detail: shared.length ? `shared: ${shared.join(", ")}` : "no shared place names",
    reasons: (score >= 0.5 ? [`Reported in a similar place (${lost.location} / ${found.location})`] : []),
  };
}

const HOUR = 3_600_000;

function timeSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const tLost = lost.occurredAt ? Date.parse(lost.occurredAt) : NaN;
  const tFound = found.occurredAt ? Date.parse(found.occurredAt) : NaN;
  if (Number.isNaN(tLost) || Number.isNaN(tFound)) {
    return { score: null, weight: WEIGHTS.time, available: false, detail: "Not enough information" };
  }
  const hours = (tFound - tLost) / HOUR;
  if (hours < -2) {
    return {
      score: 0.05,
      weight: WEIGHTS.time,
      available: true,
      detail: `found ${Math.round(-hours)} h before reported loss`,
    };
  }
  const score = Math.exp(-Math.max(0, hours) / 72);
  const span = Math.abs(hours) < 1 ? "within an hour" : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} days`;
  return {
    score,
    weight: WEIGHTS.time,
    available: true,
    detail: `found ${span} after loss`,
    reasons: (score >= 0.5 ? [`Found ${span === "within an hour" ? span : `${span} after`} it was reported lost`] : []),
  };
}

// --------------------------------------------------------------------- score

export function confidenceLabel(score: number): ConfidenceLabel {
  if (score >= 75) return "high";
  if (score >= 50) return "medium";
  return "low";
}

/** Scores a lost/found pair. Arguments may be given in either order. */
export function scorePair(a: MatchableItem, b: MatchableItem): MatchResult {
  const lost = a.type === "lost" ? a : b;
  const found = a.type === "lost" ? b : a;

  const signals: Record<SignalKey, Signal> = {
    visual: visualSignal(lost, found),
    description: descriptionSignal(lost, found),
    category: categorySignal(lost, found),
    location: locationSignal(lost, found),
    time: timeSignal(lost, found),
  };

  const keys = Object.keys(WEIGHTS) as SignalKey[];
  const used = keys.filter((k) => signals[k].available);
  const availableWeight = used.reduce((s, k) => s + WEIGHTS[k], 0);
  const coverage = availableWeight / 100;

  // Unavailable signals are excluded and the remaining weights renormalised.
  let score =
    availableWeight === 0 ? 0 : (used.reduce((s, k) => s + WEIGHTS[k] * (signals[k].score ?? 0), 0) / availableWeight) * 100;

  const reasons = keys.flatMap((k) => signals[k].reasons ?? []);
  if (coverage < LOW_COVERAGE) {
    score = Math.min(score, LOW_COVERAGE_CAP);
    reasons.push("Limited information: some signals could not be compared");
  }
  for (const k of keys) {
    if (!signals[k].available) reasons.push(`${SIGNAL_LABELS[k]} not available for comparison`);
  }

  const breakdown = Object.fromEntries(
    keys.map((k) => {
      const { score: s, weight, available, detail } = signals[k];
      return [k, { score: s === null ? null : round2(s), weight, available, detail }];
    }),
  ) as Record<SignalKey, SignalScore>;

  const matching_score = Math.round(score);
  return {
    lost_item_id: lost.id,
    found_item_id: found.id,
    matching_score,
    score_breakdown: breakdown,
    matching_reasons: reasons,
    status: "potential_match",
    confidence_label: confidenceLabel(matching_score),
    coverage: round2(coverage),
    signals_used: used,
    scoring_version: SCORING_VERSION,
  };
}

/** Scores one item against candidates and returns ranked matches at or above MIN_MATCH_SCORE. */
export function rankCandidates(item: MatchableItem, candidates: MatchableItem[], limit = 10): MatchResult[] {
  return candidates
    .filter((c) => canCompare(item, c))
    .map((c) => scorePair(item, c))
    .filter((r) => r.matching_score >= MIN_MATCH_SCORE)
    .sort((x, y) => y.matching_score - x.matching_score || x.found_item_id.localeCompare(y.found_item_id) || x.lost_item_id.localeCompare(y.lost_item_id))
    .slice(0, limit);
}
