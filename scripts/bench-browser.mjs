#!/usr/bin/env node
/**
 * VGrand Real-Browser WebGL Benchmark Runner (Phase 0.1 / 1.7 / 11)
 * Connects Playwright Chromium to a running VGrand server (default http://127.0.0.1:3000),
 * records actual downloaded network bytes, startup time, live FPS, frame times,
 * rendered draw calls, triangle counts, and JS heap across the 4 reference viewpoints.
 *
 * Usage:
 *   npm run build && npm run preview -- --port 4173 &
 *   VGRAND_URL=http://127.0.0.1:4173 node scripts/bench-browser.mjs
 */

const targetUrl = process.env.VGRAND_URL || 'http://127.0.0.1:3000';

async function main() {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error(
      'Playwright is not installed in this environment. Install with `npx playwright install chromium` or run inside CI/local desktop to capture live WebGL benchmarks.'
    );
    process.exit(2);
  }

  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  let downloadedBytes = 0;
  let downloadedRequests = 0;
  const byCategory = { js: 0, css: 0, glb: 0, texture: 0, other: 0 };

  page.on('response', async (res) => {
    try {
      const url = res.url();
      const headers = res.headers();
      let size = Number(headers['content-length'] || 0);
      if (!size) {
        const buf = await res.body().catch(() => null);
        size = buf ? buf.length : 0;
      }
      downloadedBytes += size;
      downloadedRequests++;
      if (url.endsWith('.js')) byCategory.js += size;
      else if (url.endsWith('.css')) byCategory.css += size;
      else if (url.includes('.glb') || url.includes('.gltf') || url.includes('.bin')) byCategory.glb += size;
      else if (/\.(png|jpe?g|webp|ktx2)(\?|$)/i.test(url)) byCategory.texture += size;
      else byCategory.other += size;
    } catch {
      // Ignore canceled requests
    }
  });

  const tStart = Date.now();
  await page.goto(targetUrl, { waitUntil: 'networkidle' });
  const loadMs = Date.now() - tStart;

  // Wait for VGrand benchmark harness to mount
  await page.waitForFunction(() => Boolean(window.__VGRAND_BENCH__), { timeout: 25000 });

  // Enter single-player mode if on title screen
  const startBtn = page.locator('button:has-text("SINGLE PLAYER"), button:has-text("START GAME")').first();
  if (await startBtn.isVisible().catch(() => false)) {
    await startBtn.click();
  }

  await page.waitForTimeout(2500);

  const viewpoints = await page.evaluate(async () => {
    const api = window.__VGRAND_BENCH__;
    if (!api) return null;
    const results = [];
    for (const preset of api.getViewpoints()) {
      api.teleportToViewpoint(preset.id);
      await new Promise((r) => setTimeout(r, 1500));
      results.push({ viewpoint: preset.id, label: preset.label, snapshot: api.getSnapshot() });
    }
    return results;
  });

  const summary = {
    timestamp: new Date().toISOString(),
    targetUrl,
    rendererNote: 'Headless Chromium (SwiftShader software WebGL when no hardware GPU is present)',
    startupLoadMs: loadMs,
    actualNetworkDownload: {
      requests: downloadedRequests,
      totalMB: +(downloadedBytes / 1048576).toFixed(2),
      jsMB: +(byCategory.js / 1048576).toFixed(2),
      cssKB: +(byCategory.css / 1024).toFixed(1),
      glbMB: +(byCategory.glb / 1048576).toFixed(2),
      textureMB: +(byCategory.texture / 1048576).toFixed(2),
      otherKB: +(byCategory.other / 1024).toFixed(1),
    },
    viewpoints,
  };

  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
