import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

const { chromium } = createRequire(import.meta.url)("playwright");
const baseURL = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100";
const photo = {
  name: "backpack.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aR1sAAAAASUVORK5CYII=", "base64"),
};

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openMobilePage(t, path, width = 390) {
  const context = await browser.newContext({ baseURL, viewport: { width, height: 844 } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(path);
  // The prerendered form is visible before its client-side handlers are attached.
  await page.waitForLoadState("networkidle");
  return page;
}

function openReport(t, type) {
  return openMobilePage(t, "/report/" + type);
}

async function selectPhoto(page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Click to upload/ }).click();
  await (await chooser).setFiles(photo);
}

async function assertFocused(page, element, selector) {
  await element.waitFor({ state: "visible" });
  await page.waitForFunction((value) => document.activeElement?.matches(value), selector);
}

test("empty guest report focuses validation feedback and describes invalid fields", async (t) => {
  const page = await openReport(t, "lost");
  await page.getByRole("button", { name: "Submit lost report" }).click();
  const feedback = page.getByText("Check the highlighted report fields and photo before submitting.");
  await assertFocused(page, feedback, "form p[tabindex='-1']");
  const name = page.getByRole("textbox", { name: "Item name" });
  assert.equal(await name.getAttribute("aria-invalid"), "true");
  const message = await name.getAttribute("aria-describedby");
  assert.equal(await page.locator("#" + message).textContent(), "Enter the item name");
  assert.equal(await name.getAttribute("required"), "");
});

test("photo selection and removal keep the next keyboard action focused", async (t) => {
  const page = await openReport(t, "found");
  await selectPhoto(page);
  const remove = page.getByRole("button", { name: "Remove item photo" });
  await assertFocused(page, remove, "button[aria-label='Remove item photo']");
  await remove.press("Enter");
  const upload = page.getByRole("button", { name: /Click to upload/ });
  await upload.waitFor({ state: "visible" });
  await page.waitForFunction(() => document.activeElement?.textContent?.includes("Click to upload"));
  assert.equal(await page.getByRole("img", { name: "Selected item preview" }).count(), 0);
});

test("photo suggestions preserve typed details and the guest confirmation receives focus", async (t) => {
  const page = await openReport(t, "lost");
  await page.route("**/api/vision/analyze", (route) => route.fulfill({ json: {
    ok: true,
    data: { category: "bags", color: ["Black"], object_type: "Backpack", brand: "Unknown", distinguishing_features: ["Front pocket"], confidence: 0.85 },
  } }));
  await page.route("**/api/reports", (route) => route.fulfill({ json: {
    item: { id: "fixture-report", itemName: "My campus backpack" },
    matching: { status: "completed", count: 0 },
    claimCode: "TEST-CLAIM",
  } }));
  await page.getByRole("textbox", { name: "Item name" }).fill("My campus backpack");
  await page.getByRole("textbox", { name: "Colour" }).fill("Blue");
  await selectPhoto(page);
  await page.getByRole("button", { name: /Fill details from photo/ }).click();
  await page.getByText(/Suggested details from the photo/).waitFor();
  assert.equal(await page.locator("#itemName").inputValue(), "My campus backpack");
  assert.equal(await page.locator("#colour").inputValue(), "Blue");
  assert.equal(await page.locator("#category").inputValue(), "bags");
  await page.getByRole("textbox", { name: "Last seen location" }).fill("Central library");
  await page.locator("#occurredAt").fill("2025-01-15T12:00");
  const submitted = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/reports" && request.method() === "POST");
  await page.getByRole("button", { name: "Submit lost report" }).click();
  const request = await submitted;
  assert.match(request.postData() ?? "", /My campus backpack/);
  assert.match(request.postData() ?? "", /name="image"; filename="backpack.png"/);
  await assertFocused(page, page.getByRole("heading", { name: "Report saved" }), "h2[tabindex='-1']");
  assert.equal(await page.getByRole("link", { name: "View report and Agent activity" }).getAttribute("href"), "/reports/fixture-report");
});

test("the production report API validates input before accessing storage", async () => {
  const endpoint = new URL("/api/reports", baseURL);
  const incomplete = new FormData();
  incomplete.set("type", "lost");
  const invalidReport = await fetch(endpoint, { method: "POST", body: incomplete });
  assert.equal(invalidReport.status, 400);
  const validation = await invalidReport.json();
  assert.equal(validation.error, "Invalid report");
  assert.ok(validation.details.itemName.length > 0);

  const report = new FormData();
  for (const [name, value] of Object.entries({
    type: "found",
    itemName: "Blue backpack",
    category: "bags",
    description: "Blue backpack with front pocket",
    colour: "Blue",
    location: "Central library",
    occurredAt: "2025-01-15T12:00:00Z",
  })) report.set(name, value);
  const missingPhoto = await fetch(endpoint, { method: "POST", body: report });
  assert.equal(missingPhoto.status, 400);
  assert.match((await missingPhoto.json()).error, /image|photo/i);
});

test("public pages pass automated WCAG A and AA checks at 320 pixels", async (t) => {
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const path of ["/", "/demo", "/dashboard", "/matches", "/report/lost", "/report/found"]) {
    await t.test(path, async (pageTest) => {
      const page = await openMobilePage(pageTest, path, 320);
      const fitsViewport = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      assert.ok(fitsViewport, `Horizontal page overflow on ${path}`);
      await page.addScriptTag({ path: axePath });
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        });
        return result.violations.map(({ id, nodes }) => ({
          id,
          elements: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
        }));
      });
      assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
    });
  }
});

test("the sample case shows a real ranked match and answer check without services", async (t) => {
  const page = await openMobilePage(t, "/demo");
  await page.getByRole("heading", { name: "Sample lost-item recovery" }).waitFor();
  const score = await page.getByText(/Top candidate score/).textContent();
  assert.match(score ?? "", /\b\d+\/100\b/);
  assert.match(await page.getByText(/Answer check:/).textContent(), /Answer check: matched\./);
  await page.getByRole("heading", { name: "Confirm the handover" }).waitFor();
});

test("mobile navigation opens and closes with a keyboard and restores focus", async (t) => {
  const page = await openMobilePage(t, "/dashboard");
  const open = page.getByRole("button", { name: "Open navigation", exact: true });
  const close = page.getByRole("button", { name: "Close navigation", exact: true });
  await page.keyboard.press("Tab");
  await assertFocused(page, page.getByRole("link", { name: "Skip to main content" }), 'a[href="#main"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "main");
  await open.press("Enter");
  await assertFocused(page, close, "#app-nav-close");
  assert.equal(await page.locator("#main").evaluate((main) => main.closest("[inert]") !== null), true);
  await page.keyboard.press("Escape");
  await assertFocused(page, open, "#app-nav-toggle");
  await open.press("Enter");
  await assertFocused(page, close, "#app-nav-close");
  await close.press("Enter");
  await assertFocused(page, open, "#app-nav-toggle");
});

test("the Vision Agent handles missing configuration and enforces its request budget", async () => {
  const endpoint = new URL("/api/vision/analyze", baseURL);
  async function submitPhoto() {
    const form = new FormData();
    form.set("image", new Blob([photo.buffer], { type: photo.mimeType }), photo.name);
    return fetch(endpoint, { method: "POST", body: form });
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await submitPhoto();
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, "not_configured");
    assert.equal(typeof result.error, "string");
    assert.equal(Object.hasOwn(result, "data"), false);
  }
  const limited = await submitPhoto();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("cache-control"), "no-store");
});

test("the Vision Agent returns a validation error for an empty photo upload", async () => {
  const form = new FormData();
  form.set("image", new Blob([], { type: photo.mimeType }), photo.name);
  const response = await fetch(new URL("/api/vision/analyze", baseURL), { method: "POST", body: form });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "An item photo is required" });
});

test("the staff review queue requires a session", async () => {
  const response = await fetch(new URL("/api/admin/review-queue", baseURL));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Admin login required" });
});

test("confirming a handover requires a staff session", async () => {
  const url = new URL("/api/admin/matches/00000000-0000-4000-8000-000000000001/recovered", baseURL);
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ note: "Fixture handover" }),
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Admin login required" });
});

test("upload APIs require a multipart content type", async () => {
  for (const path of ["/api/reports", "/api/vision/analyze"]) {
    const response = await fetch(new URL(path, baseURL), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
    assert.equal(response.status, 415, path);
    assert.equal(response.headers.get("cache-control"), "no-store", path);
  }
});

test("upload APIs reject an oversized multipart stream without a declared length", async () => {
  for (const path of ["/api/reports", "/api/vision/analyze"]) {
    const form = new FormData();
    form.set("image", new Blob([Buffer.alloc(5 * 1024 * 1024 + 128 * 1024)], { type: photo.mimeType }), photo.name);
    const multipart = new Response(form);
    const response = await fetch(new URL(path, baseURL), {
      method: "POST", headers: { "Content-Type": multipart.headers.get("content-type") },
      body: multipart.body, duplex: "half",
    });
    assert.equal(response.status, 413, path);
    assert.deepEqual(await response.json(), { error: "Photo upload request is too large" });
  }
});

test("public storage errors and private verification responses use safe headers", async () => {
  const reports = await fetch(new URL("/api/reports", baseURL));
  assert.equal(reports.status, 503);
  assert.deepEqual(await reports.json(), { error: "Storage is unavailable" });
  assert.equal(reports.headers.get("x-powered-by"), null);

  const privateResponse = await fetch(new URL("/api/matches/invalid-id/verification", baseURL));
  assert.equal(privateResponse.status, 400);
  assert.equal(privateResponse.headers.get("cache-control"), "no-store");
});
