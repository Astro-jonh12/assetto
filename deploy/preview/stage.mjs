// Run from the repository root after a clean, uncredentialed static export.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const site = "deploy/preview/.wrangler/site";
const publicFiles = new Set(execFileSync("git", ["ls-files", "public"], { encoding: "utf8" }).trim().split("\n"));
const files = [];
for (const entry of readdirSync("out", {recursive: true, withFileTypes: true})) {
  assert(!entry.isSymbolicLink(), "Link inesperado em out/");
  if (!entry.isFile()) continue;
  const source = join(entry.parentPath, entry.name);
  const path = source.slice(4);
  if (/^(?:admin|press|account|kit|support|stats|leagues)(?:[./]|$)/.test(path)) continue;
  if (/^(?:\.well-known\/|_headers$|robots.txt$|feed.xml$|sitemap.xml$|sw.js$)/.test(path)) continue;
  if (/\.(?:ts|map)$/.test(path)) continue;
  assert(!/(^|\/)\.|\.(?:pem|key|glb|gltf|zip)$|^_worker\.js|^_redirects/.test(path), path);
  if (existsSync("public/" + path)) assert(publicFiles.has("public/" + path), path);
  assert(statSync(source).size <= 25 * 1024 ** 2, path);
  files.push(path);
}
assert(files.length < 20000);
for (const path of ["index.html", "play.html", "offline-manifest.json", "manifest.webmanifest"]) assert(files.includes(path), path);
const manifest = JSON.parse(readFileSync("out/offline-manifest.json"));
let bytes = 0;
for (const url of manifest.files) {
  const path = url === "/" ? "index.html" : url.slice(1) + (url.startsWith("/_next/") ? "" : ".html");
  assert(files.includes(path), path);
  bytes += statSync("out/" + path).size;
}
assert.equal(bytes, manifest.bytes);
// Only replace the disposable preview directory, never public/ or out/.
rmSync(site, {recursive: true, force: true});
for (const path of files) {
  const dest = join(site, path);
  mkdirSync(dirname(dest), {recursive: true});
  cpSync(join("out", path), dest);
}
writeFileSync(join(site, "robots.txt"), "User-agent: *\nDisallow: /\n");
for (const notice of ["LICENSE", "ADDITIONAL-TERMS.md", "CREDITS.md", "THIRD_PARTY_NOTICES.md", "TRADEMARK.md"]) {
  cpSync(notice, join(site, notice + ".txt"));
}
console.log("Preview", manifest.build, files.length + 6, "files,", manifest.files.length, "manifest entries verified");

// Optional noncommercial test fixtures, never included in the production export.
if (process.argv.includes("--private-fixtures")) {
  const mods = join(site, "mods");
  const pad = join(mods, "test.pad");
  const car = "test.pontiac-1958";
  const json = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));
  cpSync("test-content/tracks/test_pad", pad, {recursive: true});
  cpSync("test-content/cars/pontiac-bonneville-1958", join(mods, car), {recursive: true});
  json(join(pad, "mod.json"), {
    format: 1, id: "test.pad", name: "Test Pad", version: "1.0.0",
    credit: {author: "LibreCorsa contributors", url: "https://github.com/librecorsa/librecorsa",
      license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/"},
    tracks: [{id: "full", name: "Test Pad", layout: "Full loop", country: "LibreCorsa",
      city: "Proving Ground", lengthM: 1800, turns: 7, direction: "clockwise", data: "track_data.json"}],
  });
  json(join(mods, "_index.json"), {packages: [{id: "test.pad"}, {id: car}]});
  console.log("Private noncommercial test fixtures enabled");
}
