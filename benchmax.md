# benchmax — Reproducible Web Performance Benchmark Guide (for Agents)

This document describes how to run the **Slow 4G** Chromium CDP benchmark matrix for `WebSite` (`lagtency.com`) to compare `font-display`, `<link rel="preload">`, and `fetchpriority="high"` combinations.

---

## 1. Prerequisites

- Built site in `_site/` (`bundle exec jekyll build`)
- `node` (>= 22, built-in `WebSocket` + `fetch`)
- `chromium` (headless)

---

## 2. Network & Measurement Setup

To make font and image scheduling differences measurable on `127.0.0.1`, run Chromium with:

- **Cache disabled:** `Network.setCacheDisabled({ cacheDisabled: true })`
- **Slow 4G emulation:** `Network.emulateNetworkConditions({ offline: false, latency: 150, downloadThroughput: 200 * 1024, uploadThroughput: 93 * 1024 })`
- **Viewport:** `1280×800`
- **Runs per variant:** `3` cold navigations (`about:blank` → `http://127.0.0.1:7789/`), reporting the **median**.

### Metrics Collected

| Metric | Source | Why it matters |
|---|---|---|
| `ttfb` | `navigation.responseStart - navigation.requestStart` | Server / RTT baseline |
| `fcp` | `first-contentful-paint` | First visible text/pixel |
| `lcp` | `largest-contentful-paint` (buffered) | Main content paint (`P.home-bio`) |
| `tbt` | Sum of `longtask` `(duration - 50)` | Main-thread blocking |
| `cls` | Sum of `layout-shift` (`!hadRecentInput`) | Visual stability |
| `fontEnd` | `resource` `responseEnd` for `.woff2` | When custom font finishes |
| `logoEnd` | `resource` `responseEnd` for `logo.avif` | When header logo finishes |
| `logoFlash` | `logoEnd - fcp` | Negative = logo ready **before** FCP (no flash); positive = visible pop-in |

---

## 3. Variant Matrix

| ID | `font-display` | Font `<link rel="preload">` | Font `fetchpriority="high"` | Logo `<link rel="preload">` | `<img fetchpriority="high">` |
|---|---|---|---|---|---|
| A | `swap` / `block` | yes | yes | yes | yes |
| B | `swap` / `block` | yes | no | no | no |
| C | `swap` / `block` | no | no | no | no |
| D | `swap` / `block` | yes | no | no | yes |

---

## 4. How an Agent Runs It

1. Build `_site/`:
   ```bash
   cd WebSite && bundle exec jekyll build
   ```
2. Start a local Node HTTP server on `127.0.0.1:7789` serving `_site/` with `Cache-Control: no-store`, rewriting `<link rel="preload">`, `fetchpriority="high"`, and `font-display` in memory per variant (so source files stay untouched during the sweep).
3. Launch `chromium --headless --remote-debugging-port=9233 --window-size=1280,800 about:blank`.
4. Connect via `WebSocket` to `http://127.0.0.1:9233/json` (`type === "page"`), enable `Network` + `Page`, disable cache, emulate Slow 4G, and loop 3 runs per variant.
5. Collect `PerformanceObserver` (`largest-contentful-paint`, `layout-shift`, `longtask`) + `performance.getEntriesByType("navigation" | "resource")` via `Runtime.evaluate`, compute medians, and print `console.table(results)`.

---

## 5. Measured Baseline Results (2026-11-28, Slow 4G)

| Variant | TTFB (ms) | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Font Done (ms) | Logo Done (ms) | Logo vs FCP (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `swap` + A (both preload + `fp=high`) | 150 | 492 | 492 | 0 | 0 | 434 | 390 | −99 |
| `block` + A (both preload + `fp=high`) | 150 | 484 | 484 | 0 | 0 | 437 | 394 | −88 |
| `swap` + B (font preload only, no `fp`) | 150 | 452 | 452 | 0 | 0 | 417 | 608 | +152 |
| `block` + B (font preload only, no `fp`) | 150 | 444 | 444 | 0 | 0 | 414 | 604 | +159 |
| `swap` + C (no preloads, no `fp`) | 150 | 428 | 428 | 0 | 0.0001 | 606 | 371 | −57 |
| `block` + C (no preloads, no `fp`) | 150 | 436 | 636 | 0 | 0.0001 | 605 | 371 | −67 |
| **`swap` + D (font preload, `<img> fp=high`)** | **150** | **476** | **476** | **0** | **0** | **436** | **393** | **−87** |
| `block` + D (font preload, `<img> fp=high`) | 150 | 480 | 480 | 0 | 0 | 434 | 394 | −86 |
