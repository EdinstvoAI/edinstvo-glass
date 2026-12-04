import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.GLASS_URL ?? "http://127.0.0.1:4173";
const [label = "after", output = "dist/dispersion-evidence"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--enable-unsafe-swiftshader"] });
const report = { browser: browser.version(), samples: [] };
await mkdir(output, { recursive: true });

async function measure(page, variant) {
  return page.evaluate(async variant => {
    const { Renderer } = await import("/dist/renderer.js");
    const glass = document.querySelector(`.row [data-variant="${variant}"] edinstvo-glass`);
    const canvas = glass.shadowRoot.querySelector("canvas");
    const { shared } = Renderer;
    const draw = shared.draw;
    const timings = [];
    shared.draw = function (job) {
      const now = performance.now();
      const result = draw.call(this, job);
      if (job.target.canvas === canvas) timings.push(performance.now() - now);
      return result;
    };
    try {
      for (let frame = 0; frame < 43; frame++) {
        glass.style.translate = `${Math.sin(frame / 5) * 2}px 0`;
        glass.invalidate();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    } finally { shared.draw = draw; }
    const sorted = timings.slice(8).sort((a, b) => a - b);
    return { variant, frames: sorted.length, medianMs: sorted[Math.floor(sorted.length / 2)], p90Ms: sorted[Math.floor(sorted.length * 0.9)] };
  }, variant);
}

try {
  for (const dpr of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 870, height: 525 }, deviceScaleFactor: dpr });
    for (const frost of [0, 0.18]) {
      await page.goto(`${base}/demo/dispersion.html?frost=${frost}`);
      await page.waitForFunction(() => document.querySelectorAll("edinstvo-glass[data-engine=webgl]").length === 6);
      const stem = `${label}-dpr${dpr}-${frost === 0 ? "sharp" : "frost"}`;
      await page.screenshot({ path: join(output, `${stem}.png`), fullPage: true });
      const stage = await page.locator(".row").first().boundingBox();
      await page.screenshot({
        path: join(output, `${stem}-edge.png`),
        clip: { x: stage.x, y: stage.y + 48, width: stage.width, height: 67 },
      });
      const samples = [];
      for (const variant of ["off", "artistic", "physical"]) samples.push(await measure(page, variant));
      report.samples.push({ dpr, frost, samples });
    }
    const checks = {};
    const pixelReport = await page.evaluate(async () => {
      const checks = {};
      const { checkDispersion } = await import("/test/dispersion.js");
      await checkDispersion((name, value) => { checks[name] = Boolean(value); });
      return { checks, samples: window.dispersionReport };
    });
    Object.assign(checks, pixelReport.checks);
    await writeFile(join(output, `${label}-dpr${dpr}.json`), JSON.stringify(pixelReport, null, 2) + "\n");
    if (label === "after" && Object.values(checks).some(result => !result)) {
      throw new Error(JSON.stringify({ dpr, checks }));
    }

    if (dpr === 1 && label === "after") {
      await page.goto(`${base}/demo/dispersion.html`);
      const lens = page.locator(".row [data-variant=physical] edinstvo-glass").first();
      const read = () => lens.evaluate(glass => {
        const canvas = glass.shadowRoot.querySelector("canvas");
        const pixel = [...canvas.getContext("2d").getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data];
        return { engine: glass.dataset.engine, reason: glass.dataset.glassFallback, source: glass.dataset.glassBackdrop, hidden: canvas.hidden, pixel };
      });
      await page.waitForFunction(() => document.querySelector(".row [data-variant=physical] edinstvo-glass").dataset.engine === "webgl");
      const webgl = await read();
      await page.getByRole("button", { name: "Fail Physical source" }).click();
      await page.waitForFunction(() => document.querySelector(".row [data-variant=physical] edinstvo-glass").dataset.engine === "css");
      const css = await read();
      css.label = await lens.locator(".label").textContent();
      const visual = await lens.locator(".label").evaluate(label => {
        const { backgroundColor, color } = getComputedStyle(label);
        return { backgroundColor, color };
      });
      if (visual.backgroundColor === visual.color || !css.label) throw new Error("CSS label did not survive fallback");
      css.visual = visual;
      await page.screenshot({ path: join(output, "css-fallback.png") });
      await page.getByRole("button", { name: "Restore Physical with a new backdrop" }).click();
      await page.waitForFunction(() => document.querySelector(".row [data-variant=physical] edinstvo-glass").dataset.engine === "webgl");
      const restored = await read();
      if (!css.hidden || css.engine !== "css" || restored.hidden || restored.pixel.join() === webgl.pixel.join() ||
          restored.pixel[2] <= restored.pixel[0] + 30 || restored.pixel[3] < 250) throw new Error(JSON.stringify({ webgl, css, restored }));
      report.recovery = { webgl, css, restored };
      await page.screenshot({ path: join(output, "webgl-restored.png") });
    }
    await page.close();
  }

  if (label === "after") {
    const page = await browser.newPage({ viewport: { width: 870, height: 525 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
        return ["webgl", "webgl2", "experimental-webgl"].includes(type) ? null : original.call(this, type, ...rest);
      };
    });
    await page.goto(`${base}/demo/dispersion.html`);
    await page.waitForFunction(() => document.querySelectorAll("edinstvo-glass[data-engine=css]").length === 6);
    await page.getByRole("button", { name: "Fail Physical source" }).click();
    report.webglDisabled = await page.locator(".row [data-variant=physical] edinstvo-glass").first().evaluate(glass => ({
      engine: glass.dataset.engine, hiddenCanvas: glass.shadowRoot.querySelector("canvas").hidden,
      label: glass.textContent, backdropFilter: getComputedStyle(glass).backdropFilter,
    }));
    if (report.webglDisabled.engine !== "css" || !report.webglDisabled.hiddenCanvas || !report.webglDisabled.label) {
      throw new Error(JSON.stringify(report.webglDisabled));
    }
    await page.screenshot({ path: join(output, "webgl-disabled.png") });
    await page.close();
  }

  if (process.env.GLASS_RECORD_MOTION) {
    const frames = await mkdtemp(join(tmpdir(), "glass-dispersion-motion-"));
    try {
      const page = await browser.newPage({ viewport: { width: 870, height: 525 }, deviceScaleFactor: 1 });
      await page.clock.install();
      await page.goto(`${base}/demo/dispersion.html`);
      await page.waitForFunction(() => document.querySelectorAll("edinstvo-glass[data-engine=webgl]").length === 6);
      await page.evaluate(() => window.reviewMenu(false));
      await page.waitForTimeout(600);
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
      for (let frame = 0; frame < 27; frame++) {
        if (frame === 4) await page.evaluate(() => window.reviewMenu(true));
        await page.clock.runFor(40);
        await page.screenshot({ path: join(frames, `frame-${String(frame).padStart(2, "0")}.png`) });
      }
      execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", "25", "-i", join(frames, "frame-%02d.png"),
        "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "faststart", join(output, `${label}-button-menu.mp4`)]);
      await page.close();
    } finally { await rm(frames, { recursive: true, force: true }); }
  }
} finally {
  await writeFile(join(output, `${label}-performance.json`), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
