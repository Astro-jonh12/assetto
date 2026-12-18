// Local-only smoke test. Pass the same throwaway value to wrangler dev --var.
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const origin = "http://127.0.0.1:8794";
const auth = { Authorization: "Basic " + btoa("preview:local-test-fixture-only") };
assert.equal((await worker.fetch(new Request(origin), {})).status, 503);
for (const path of ["/", "/play", "/offline-manifest.json", "/mods/_index.json"]) {
  assert.equal((await fetch(origin + path)).status, 401, path);
}
assert.equal((await fetch(origin, {headers:{Authorization:"Basic invalid"}})).status, 401);
const get = async (path, expected = 200) => {
  const res = await fetch(origin + path, {headers: auth, redirect:"manual"});
  assert.equal(res.status, expected, path);
  return res;
};
for (const path of ["/api/config", "/admin", "/.well-known/assetlinks.json", "/sw.js"]) await get(path, 404);
const play = await get("/play");
assert.equal(play.headers.get("Cross-Origin-Opener-Policy"), "same-origin");
assert.equal(play.headers.get("Cross-Origin-Embedder-Policy"), "require-corp");
const {files} = await (await get("/offline-manifest.json")).json();
const chunk = files.find(path => path.endsWith(".js"));
assert.equal((await fetch(origin + chunk)).status, 401);
for (const path of files) {
  if (path === "/") {
    const home = await get(path, 302);
    assert.equal(new URL(home.headers.get("location"), origin).pathname, "/play");
  } else await (await get(path)).arrayBuffer();
}
if (process.argv.includes("--private-fixtures")) {
  for (const path of ["/mods/test.pad/track_data.json", "/mods/test.pontiac-1958/cars/bonneville-58/bonneville-58.glb"]) await get(path);
}
console.log("OK: authentication, restricted routes, isolation and", files.length, "files");

// Reproduce the real hostname without contacting the deployed site.
if (process.argv.includes("--browser")) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage({ serviceWorkers: "block", locale: "pt-BR" });
    const preview = "https://assetto.jmspace11.workers.dev";
    const loaded = new Set();
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== preview) return route.abort();
      const res = await fetch(origin + url.pathname + url.search, { headers: auth });
      if (res.ok) loaded.add(url.pathname);
      const headers = Object.fromEntries(res.headers);
      delete headers["content-encoding"];
      delete headers["content-length"];
      await route.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) });
    });
    await page.goto(preview + "/play", { waitUntil: "domcontentloaded" });
    await page.getByText(/test pad/i).first().waitFor({ timeout: 45000 });
    assert(loaded.has("/mods/test.pad/track_data.json"));
    assert(loaded.has("/mods/test.pontiac-1958/cars/bonneville-58/physics.json"));
    console.log("OK: preview origin loaded Test Pad and Pontiac");
  } finally {
    await browser.close();
  }
}
