import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";

const publicDir = resolve("admin/public");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

test("AI Office loads in Chromium and supports employee selection", async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/api/me") {
      // Keep the browser test authenticated so office.js does not redirect to the login page.
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ authenticated: true, mfaEnabled: true }));
      return;
    }
    if (url.pathname === "/api/stores") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ stores: [{
        store_id: "active-store", display_name: "بزار كل شيء بالمعقول", status: "active",
        metrics: { snapshotUpdatedAt: "2026-12-26T19:00:00Z" }, activeDevicesCount: 1
      }], generatedAt: "2026-12-26T20:00:00Z" }));
      return;
    }
    if (url.pathname === "/api/connections") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ devices: [{
        storeId: "active-store", status: "approved", lastSeenAt: "2026-12-26T19:00:00Z"
      }], recentSyncEvents: [], generatedAt: "2026-12-26T20:00:00Z" }));
      return;
    }
    if (url.pathname === "/api/office/agent-status") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ agents: {
        security: { status: "no_data", summary: "لا توجد سجلات أمنية حديثة.", evidence: ["سجلات التدقيق: 0"], coverage: "اختبار تغطية أمنية" },
        issue_detection: { status: "healthy", summary: "المؤشرات الحديثة المتاحة سليمة.", evidence: ["Heartbeat حديث: 2"], coverage: "Cloud Relay فقط" }
      } }));
      return;
    }
    if (url.pathname === "/api/reports") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ stores: [{ store: "TEST-STORE", updatedAt: "2026-12-26T10:00:00Z", summary: { today: 1, week: 2, month: 3, debtTotal: 4, debtors: 1 } }] }));
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(401, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: "test session required" }));
      return;
    }
    const relative = decodeURIComponent(url.pathname === "/" ? "/office.html" : url.pathname);
    const file = resolve(publicDir, "." + relative);
    if (file !== publicDir && !file.startsWith(publicDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": types[extname(file)] || "application/octet-stream",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        "cache-control": "no-store"
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
  const address = server.address();
  const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${address.port}/office.html`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.locator("h1").first().waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(1500);
    assert.match(await page.locator("h1").first().textContent(), /المكتب الافتراضي/);
    const canvas = page.locator("canvas.office-3d-canvas");
    if (await canvas.count()) {
      assert.equal(await page.locator(".office-3d-label:not(.executive-label)").count(), 4, "3D view should expose exactly four monitoring agent labels");
      assert.equal(await page.locator(".office-3d-label").count(), 6, "3D view should expose four agents plus the director and assistant");
      assert.equal(await page.locator(".office-3d-label.executive-label").count(), 2, "3D view should also expose the director and assistant as human avatars");
      assert.match(await page.locator(".office-3d-label.executive-label").allTextContents().then(values => values.join(" ")), /المدير/);
      assert.match(await page.locator(".office-3d-label.executive-label").allTextContents().then(values => values.join(" ")), /مساعد المدير/);
      await page.waitForFunction(() => document.querySelector('.office-3d-label:not(.executive-label) .agent-activity')?.textContent.length > 0);
      const agentActivities = await page.locator(".office-3d-label:not(.executive-label)").allTextContents();
      assert.match(agentActivities.join(" "), /يراقب اتصال المتجر|يفحص اتصال المتجر/);
      assert.match(agentActivities.join(" "), /يراجع مؤشرات الأجهزة والمزامنة/);
      assert.match(agentActivities.join(" "), /ينتظر سجلات أمن حديثة/);
      await page.evaluate(() => window.PayZinaOffice3D.setAgentStatus("security", "inactive"));
      await page.waitForFunction(() => window.PayZinaOffice3D.getAgentActivity("security")?.atCafe === true, { timeout: 12000 });
      assert.ok(await page.evaluate(() => window.PayZinaOffice3D.getAgentActivity("security").z < 0), "inactive employee should walk from the work area to the cafe");

      await page.evaluate(() => document.querySelector('.agent[data-agent="security"]')?.click());
      await page.waitForFunction(() => document.querySelector(".agent-report")?.textContent.includes("لا توجد بيانات"));
      await page.evaluate(() => document.querySelector('.agent[data-agent="issue_detection"]')?.click());
      await page.waitForFunction(() => document.querySelector(".agent-report")?.textContent.includes("سليم"));
      await page.evaluate(() => document.querySelector('.agent[data-agent="bazaar_sync"]')?.click());
    } else {
      await page.locator('.agent[data-agent="cfo"]').click();
    }
    await page.waitForFunction(() => document.querySelector(".detail-panel")?.textContent.includes("بزار كل شيء بالمعقول"));
    await page.waitForFunction(() => document.querySelector(".manager-office")?.textContent.includes("مكتب مساعد المدير"));
    assert.deepEqual(pageErrors, [], "office scripts should not throw uncaught browser errors");
  } finally {
    await browser.close();
    await new Promise(resolveClose => server.close(resolveClose));
  }
});
