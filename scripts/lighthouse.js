import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { extname, join, normalize, relative, resolve, sep } from "node:path";

const ROOT = resolve("_site");
const RUNS = 3;
const FAIL_BELOW = 0.95;
const WARN_BELOW = 0.99;
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"];
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  return ["/usr/bin/chromium", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].find(existsSync);
}

function findNewestPostRoute(root) {
  const routes = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name === "index.html") {
        const rel = relative(root, dir).replace(/\\/g, "/");
        if (/^20\d{2}\//.test(rel)) routes.push(`/${rel}/`);
      }
    }
  }
  walk(root);
  routes.sort();
  return routes.length > 0 ? routes[routes.length - 1] : null;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function serve() {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    let file = join(ROOT, path);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (path.endsWith("/")) file = join(file, "index.html");
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return server;
}

async function runOnce(url, chrome) {
  const flags = ["--headless=new", "--disable-gpu"];
  if (process.env.CI) flags.push("--no-sandbox");
  const child = spawn(
    "npx",
    ["--no-install", "lighthouse", url, "--output=json", "--quiet", `--only-categories=${CATEGORIES.join(",")}`, `--chrome-flags=${flags.join(" ")}`],
    { env: { ...process.env, CHROME_PATH: chrome } },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  const status = await new Promise((ok) => child.on("close", ok));
  if (status !== 0) throw new Error(`lighthouse failed: ${stderr}`);
  const report = JSON.parse(stdout);
  return Object.fromEntries(CATEGORIES.map((c) => [c, report.categories[c].score]));
}

const chrome = findChrome();
if (!chrome) {
  console.error("WARN: no Chrome or Chromium found; set CHROME_PATH. Lighthouse skipped.");
  process.exit(process.env.CI ? 1 : 0);
}
if (!existsSync(ROOT)) {
  console.error("ERROR: _site is missing. Run the build first.");
  process.exit(1);
}

const routes = ["/"];
const newestPost = findNewestPostRoute(ROOT);
if (newestPost) routes.push(newestPost);

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
let failed = false;
try {
  for (const route of routes) {
    const url = `${base}${route}`;
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await runOnce(url, chrome));
    for (const c of CATEGORIES) {
      const score = median(runs.map((r) => r[c]));
      const level = score < FAIL_BELOW ? "FAIL" : score < WARN_BELOW ? "WARN" : "PASS";
      if (level === "FAIL") failed = true;
      console.log(`${level} ${route} ${c} median=${score.toFixed(2)} runs=${runs.map((r) => r[c].toFixed(2)).join(",")}`);
    }
  }
} finally {
  server.close();
}
process.exit(failed ? 1 : 0);
