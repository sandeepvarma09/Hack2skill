// Run: npm run test:scoring  (Node's built-in test runner + type stripping, no extra deps)
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_MATCH_SCORE, LOW_COVERAGE_CAP, canCompare, rankCandidates, scorePair } from "../src/lib/matching/scoring.ts";

const base = {
  status: "open",
  latitude: null,
  longitude: null,
};

const lostBag = {
  ...base,
  id: "lost-bag",
  type: "lost",
  category: "bags",
  itemName: "Black HP laptop backpack",
  description: "Black backpack with laptop sleeve and a guitar keychain on the zip",
  colour: "Black",
  brand: "HP",
  location: "Central Library, 2nd floor reading hall",
  occurredAt: "2026-12-07T10:00:00Z",
  vision: {
    category: "bags",
    object_type: "Laptop backpack",
    color: ["Black"],
    brand: "HP",
    shape: "Rectangular",
    material: "Nylon fabric",
    distinguishing_features: ["Guitar-shaped keychain on zipper", "Front zip pocket"],
    additional_observations: [],
    confidence: 0.9,
  },
};

const foundBag = {
  ...base,
  id: "found-bag",
  type: "found",
  category: "bags",
  itemName: "Black backpack with guitar keychain",
  description: "Found under a desk near the window, has a guitar keychain on the zipper",
  colour: "Black",
  brand: null,
  location: "Central Library 2nd floor",
  occurredAt: "2026-12-07T13:00:00Z",
  vision: {
    category: "bags",
    object_type: "Backpack",
    color: ["Black", "Grey"],
    brand: "HP",
    shape: "Rectangular",
    material: "Fabric",
    distinguishing_features: ["Small guitar keychain attached to zipper", "Padded shoulder straps"],
    additional_observations: [],
    confidence: 0.85,
  },
};

const foundBottle = {
  ...base,
  id: "found-bottle",
  type: "found",
  category: "other",
  itemName: "Steel water bottle",
  description: "Silver metal bottle with dents near the cap",
  colour: "Silver",
  brand: "Milton",
  location: "Sports complex changing room",
  occurredAt: "2026-12-01T08:00:00Z",
  vision: {
    category: "other",
    object_type: "Water bottle",
    color: ["Silver"],
    brand: "Milton",
    shape: "Cylindrical",
    material: "Stainless steel",
    distinguishing_features: ["Dent near cap"],
    additional_observations: [],
    confidence: 0.8,
  },
};

const foundBagReworded = {
  ...foundBag,
  id: "found-bag-reworded",
  itemName: "Dark laptop rucksack",
  description: "Someone left it in the reading area, music charm hanging from zipper",
  location: "Library",
};

test("1. two similar reports score high", () => {
  const r = scorePair(lostBag, foundBag);
  console.log("similar:", r.matching_score, r.confidence_label, r.matching_reasons);
  assert.ok(r.matching_score >= 70, `expected >= 70, got ${r.matching_score}`);
  assert.equal(r.status, "potential_match");
  assert.equal(r.coverage, 1);
});

test("2. completely different reports score low and are not saved", () => {
  const r = scorePair(lostBag, foundBottle);
  console.log("different:", r.matching_score, r.confidence_label);
  assert.ok(r.matching_score < MIN_MATCH_SCORE, `expected < ${MIN_MATCH_SCORE}, got ${r.matching_score}`);
  assert.deepEqual(rankCandidates(lostBag, [foundBottle]), []);
});

test("3. same object, different wording still matches on attributes", () => {
  const r = scorePair(lostBag, foundBagReworded);
  console.log("reworded:", r.matching_score, r.confidence_label, r.score_breakdown.description);
  assert.ok(r.matching_score >= 55, `expected >= 55, got ${r.matching_score}`);
  assert.ok(r.score_breakdown.visual.score > r.score_breakdown.description.score);
});

test("4a. missing location and time: renormalised, not penalised", () => {
  const lost = { ...lostBag, location: null, occurredAt: null };
  const full = scorePair(lostBag, foundBag);
  const r = scorePair(lost, foundBag);
  console.log("missing loc+time:", r.matching_score, "coverage", r.coverage, r.signals_used);
  assert.equal(r.score_breakdown.location.available, false);
  assert.equal(r.score_breakdown.time.available, false);
  assert.equal(r.score_breakdown.location.score, null);
  assert.equal(r.coverage, 0.75);
  assert.deepEqual(r.signals_used, ["visual", "description", "category"]);
  assert.ok(r.matching_score >= full.matching_score - 10, "missing data should not drag the score down");
});

test("4b. low coverage is capped and flagged", () => {
  const lost = { ...lostBag, vision: null, colour: null, brand: null, itemName: "", description: "", location: null, occurredAt: null, category: "bags" };
  const found = { ...foundBag, vision: null, colour: null, brand: null, itemName: "", description: "", location: null, occurredAt: null, category: "bags" };
  const r = scorePair(lost, found);
  console.log("low coverage:", r.matching_score, "coverage", r.coverage);
  assert.ok(r.coverage < 0.5);
  assert.ok(r.matching_score <= LOW_COVERAGE_CAP);
  assert.ok(r.matching_reasons.some((x) => x.startsWith("Limited information")));
});

test("deterministic: identical output on repeat and argument order", () => {
  assert.deepEqual(scorePair(lostBag, foundBag), scorePair(lostBag, foundBag));
  assert.deepEqual(scorePair(lostBag, foundBag), scorePair(foundBag, lostBag));
});

test("time explanations distinguish earlier, simultaneous and later reports", () => {
  const examples = [
    ["2026-12-07T08:00:00Z", 1, "2 h before the reported loss"],
    ["2026-12-07T07:59:00Z", 0.05, "2 h before the reported loss"],
    ["2026-12-07T10:00:00Z", 1, "at the time of the reported loss"],
    ["2026-12-07T13:00:00Z", 0.96, "3 h after the reported loss"],
  ];
  for (const [occurredAt, score, explanation] of examples) {
    const result = scorePair(lostBag, { ...foundBag, occurredAt });
    assert.equal(result.score_breakdown.time.score, score, occurredAt);
    assert.equal(result.score_breakdown.time.detail, `found ${explanation}`, occurredAt);
    assert.equal(result.matching_reasons.includes(`Found ${explanation}`), score >= 0.5, occurredAt);
  }
});

test("ranking breaks ties consistently before applying the result limit", () => {
  const first = { ...foundBag, id: "found-a" };
  const second = { ...foundBag, id: "found-b" };
  for (const candidates of [[second, first], [first, second]]) {
    assert.deepEqual(rankCandidates(lostBag, candidates, 1).map((match) => match.found_item_id), ["found-a"]);
  }
});

test("exclusions: self, same type, closed/recovered", () => {
  assert.equal(canCompare(lostBag, lostBag), false);
  assert.equal(canCompare(lostBag, { ...lostBag, id: "other-lost" }), false);
  assert.equal(canCompare(lostBag, { ...foundBag, status: "recovered" }), false);
  assert.equal(canCompare(lostBag, { ...foundBag, status: "closed" }), false);
  assert.equal(canCompare(lostBag, foundBag), true);
});

test("visual signal is never called image similarity", () => {
  const r = scorePair(lostBag, foundBag);
  assert.ok(!JSON.stringify(r).toLowerCase().includes("image similarity"));
});

test("manual report details rank a similar item without photo analysis", () => {
  const manualLost = { ...lostBag, vision: null };
  const manualFound = { ...foundBag, vision: null };
  const manualUnrelated = { ...foundBottle, vision: null };
  const ranked = rankCandidates(manualLost, [manualUnrelated, manualFound]);
  assert.equal(ranked[0]?.found_item_id, manualFound.id);
  assert.ok(ranked[0].matching_score >= 50, "the manual pair should reach ownership verification");
  assert.ok(scorePair(manualLost, manualUnrelated).matching_score < MIN_MATCH_SCORE);
});

test("ranking returns the same score details as scoring each eligible pair", () => {
  const candidates = [
    foundBottle,
    { ...foundBag, id: "found-closed", status: "closed" },
    { ...foundBagReworded, id: "found-manual", vision: null },
    foundBag,
  ];
  for (const report of [lostBag, { ...lostBag, vision: null, location: null, occurredAt: null }]) {
    const expected = candidates.filter((candidate) => canCompare(report, candidate))
      .map((candidate) => scorePair(report, candidate))
      .filter((match) => match.matching_score >= MIN_MATCH_SCORE)
      .sort((a, b) => b.matching_score - a.matching_score || a.found_item_id.localeCompare(b.found_item_id));
    assert.deepEqual(rankCandidates(report, candidates), expected);
  }
  assert.deepEqual(rankCandidates(foundBag, [lostBag]), [scorePair(lostBag, foundBag)]);
});
