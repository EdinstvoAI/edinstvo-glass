import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.GLASS_URL ?? "http://127.0.0.1:4193";
const output = process.argv[2] ?? "dist/edge-evidence";
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--enable-unsafe-swiftshader"] });
const report = { browser: browser.version(), scenes: [] };
await mkdir(output, { recursive: true });

async function ready(page, mode) {
  await page.goto(`${base}/demo/edge-review.html?appearance=${mode}`);
  const frames = await Promise.all((await page.locator("iframe").elementHandles()).map(element => element.contentFrame()));
  await Promise.all(frames.map(frame => frame.waitForFunction(() => window.edgeReview?.shots.every(
    shot => shot.items.every(glass => glass.dataset.engine === "webgl" && !glass.shadowRoot.querySelector("canvas").hidden)
  ))));
  return frames;
}

async function optics(frame, mode) {
  return frame.evaluate(async mode => {
    const { shots, geometry, Renderer } = window.edgeReview;
    const { shared } = Renderer;
    const draw = shared.draw;
    const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const values = {};
    for (const { kind, stage, canvas: source, items } of shots) {
      for (const lens of items) {
        const canvas = lens.shadowRoot.querySelector("canvas");
        const scale = Math.min(devicePixelRatio, 2);
        const sample = () => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        const rendered = sample();
        let displacement, withoutColor, uniforms;
        shared.draw = function(job) {
          if (job.target.canvas !== canvas) return draw.call(this, job);
          const outcome = draw.call(this, { ...job, diagnostic: 2 });
          const { gl, lens } = this;
          const read = name => gl.getUniform(lens, gl.getUniformLocation(lens, name));
          uniforms = { refraction: read("uRefraction"), dynamicRefraction: read("uFlow"), dispersion: read("uDispersion") };
          return outcome;
        };
        try {
          lens.invalidate();
          await next();
          displacement = sample();
          if (mode === "color") {
            shared.draw = function(job) {
              return draw.call(this, job.target.canvas === canvas ? { ...job, material: { ...job.material, dispersion: 0 } } : job);
            };
            lens.invalidate();
            await next();
            withoutColor = sample();
          }
        } finally {
          shared.draw = draw;
          lens.invalidate();
          await next();
        }
        const lensBox = lens.getBoundingClientRect();
        const canvasBox = canvas.getBoundingClientRect();
        const stageBox = stage.getBoundingClientRect();
        const sourcePixels = source.getContext("2d").getImageData(0, 0, source.width, source.height).data;
        let edgeShift = 0, centerShift = 0, edgeDifference = 0, centerDifference = 0, edges = 0, center = 0;
        const chromaDelta = [];
        for (let y = 0; y < canvas.height; y++) {
          const sy = y + Math.round((canvasBox.top - stageBox.top) * scale);
          if (sy < 0 || sy >= source.height) continue;
          for (let x = 0; x < canvas.width; x++) {
            const sx = x + Math.round((canvasBox.left - stageBox.left) * scale);
            if (sx < 0 || sx >= source.width) continue;
            const i = (y * canvas.width + x) * 4;
            if (displacement[i + 3] < 254) continue;
            const j = (sy * source.width + sx) * 4;
            const px = x / scale + canvasBox.left, py = y / scale + canvasBox.top;
            const middle = Math.abs(px - (lensBox.left + lensBox.width / 2)) <= 9 && Math.abs(py - (lensBox.top + lensBox.height / 2)) <= 6;
            const edge = Math.min(px - lensBox.left, lensBox.right - px, py - lensBox.top, lensBox.bottom - py) < 13;
            if (!middle && !edge) continue;
            const dx = (displacement[i] - 128) / 127.5 * geometry.thickness;
            const dy = (displacement[i + 1] - 128) / 127.5 * geometry.thickness;
            const shift = Math.hypot(dx, dy);
            const delta = [0, 1, 2].reduce((sum, channel) => sum + Math.abs(rendered[i + channel] - sourcePixels[j + channel]), 0) / 3;
            if (middle) { center++; centerShift = Math.max(centerShift, shift); centerDifference += delta; }
            if (edge) {
              edges++;
              edgeShift = Math.max(edgeShift, shift);
              edgeDifference += delta;
              if (withoutColor) chromaDelta.push(Math.max(...[0, 1, 2].map(channel => Math.abs(rendered[i + channel] - withoutColor[i + channel]))));
            }
          }
        }
        chromaDelta.sort((a, b) => a - b);
        values[`${kind}-${lens.className}`] = {
          uniforms, edgeShift, centerShift, edgeDifference: edgeDifference / edges, centerDifference: centerDifference / center, edges, center,
          rgbEdgeP90: chromaDelta[Math.floor(chromaDelta.length * 0.9)], rgbEdgeMax: chromaDelta.at(-1),
        };
      }
    }
    return { geometry, values };
  }, mode);
}

async function performance(frame) {
  return frame.evaluate(async () => {
    const { shots, Renderer } = window.edgeReview;
    const { shared } = Renderer;
    const draw = shared.draw;
    const [pill, panel] = shots[1].items;
    const intervals = [];
    let last = await new Promise(resolve => requestAnimationFrame(resolve));
    const results = new Map([[pill.shadowRoot.querySelector("canvas"), []], [panel.shadowRoot.querySelector("canvas"), []]]);
    shared.draw = function(job) {
      const start = window.performance.now();
      const value = draw.call(this, job);
      results.get(job.target.canvas)?.push(window.performance.now() - start);
      return value;
    };
    try {
      for (let i = 0; i < 50; i++) {
        window.edgeReview.move(i / 49);
        const now = await new Promise(resolve => requestAnimationFrame(resolve));
        intervals.push(now - last);
        last = now;
      }
    } finally { shared.draw = draw; }
    const summary = values => {
      const sorted = values.slice(10).sort((a, b) => a - b);
      return { samples: sorted.length, median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * 0.9)] };
    };
    return { frame: summary(intervals), photoDraw: [...results.values()].map(summary) };
  });
}

try {
  for (const dpr of process.env.EDGE_QUICK ? [1] : [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 1040, height: 590 }, deviceScaleFactor: dpr });
    for (const mode of ["off", "geometry", "color", "material"]) {
      const frames = await ready(page, mode);
      await page.screenshot({ path: join(output, `dpr${dpr}-${mode}.png`) });
      if (mode === "material") continue;
      const values = [];
      for (const frame of frames) values.push(await optics(frame, mode));
      report.scenes.push({ dpr, mode, values });
    }
    if (!process.env.EDGE_QUICK) {
      const frames = await ready(page, "geometry");
      const samples = [];
      for (const frame of frames) samples.push(await performance(frame));
      report.scenes.push({ dpr, performance: samples });
    }
    await page.close();
  }
  if (!process.env.EDGE_QUICK) {
    const page = await browser.newPage({ viewport: { width: 340, height: 465 }, deviceScaleFactor: 1 });
    const sceneUrl = `${base}/demo/edge-review-scene.html?build=candidate&appearance=material`;
    const selector = "section[data-kind=photo] edinstvo-glass.pill";
    await page.goto(sceneUrl);
    const lens = page.locator(selector);
    await page.waitForFunction(selector => document.querySelector(selector)?.dataset.engine === "webgl", selector);
    const sample = () => lens.evaluate(glass => {
      const canvas = glass.shadowRoot.querySelector("canvas");
      const pixel = [...canvas.getContext("2d").getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data];
      return { engine: glass.dataset.engine, hidden: canvas.hidden, label: glass.textContent, pixel };
    });
    const before = await sample();
    await lens.evaluate(glass => { glass.source = "["; });
    await page.waitForFunction(selector => document.querySelector(selector)?.dataset.engine === "css", selector);
    const fallback = await sample();
    await page.screenshot({ path: join(output, "dynamic-css-fallback.png") });
    await lens.evaluate(glass => {
      const source = glass.parentElement.querySelector(".source");
      const context = source.getContext("2d");
      context.fillStyle = "#183eb5";
      context.fillRect(0, 0, source.width, source.height);
      glass.source = source;
    });
    await page.waitForFunction(selector => document.querySelector(selector)?.dataset.engine === "webgl", selector);
    const restored = await sample();
    if (!fallback.hidden || !fallback.label || restored.hidden || before.pixel.join() === restored.pixel.join() ||
        restored.pixel[2] <= restored.pixel[0] + 30 || restored.pixel[3] < 250) throw new Error(JSON.stringify({ before, fallback, restored }));
    report.recovery = { before, fallback, restored };
    await page.screenshot({ path: join(output, "dynamic-webgl-restored.png") });
    await page.close();

    const css = await browser.newPage({ viewport: { width: 340, height: 465 }, deviceScaleFactor: 1 });
    await css.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
        return type === "webgl2" ? null : get.call(this, type, ...rest);
      };
    });
    await css.goto(sceneUrl);
    await css.waitForFunction(selector => document.querySelector(selector)?.dataset.engine === "css", selector);
    report.withoutWebGL = await css.locator(selector).evaluate(glass => ({
      hidden: glass.shadowRoot.querySelector("canvas").hidden,
      label: glass.textContent, filter: getComputedStyle(glass).backdropFilter,
    }));
    if (!report.withoutWebGL.hidden || !report.withoutWebGL.label) throw new Error(JSON.stringify(report.withoutWebGL));
    await css.screenshot({ path: join(output, "dynamic-webgl-disabled.png") });
    await css.close();
  }

  if (process.env.EDGE_RECORD) {
    const scratch = await mkdtemp(join(tmpdir(), "glass-edge-motion-"));
    try {
      const page = await browser.newPage({ viewport: { width: 1040, height: 590 }, deviceScaleFactor: 1 });
      await page.clock.install();
      const frames = await ready(page, "geometry");
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
      for (let i = 0; i < 46; i++) {
        if (i === 24) {
          await page.locator("#appearance").evaluate(select => { select.value = "material"; });
          await Promise.all(frames.map(frame => frame.evaluate(() => window.edgeReview.setAppearance("material"))));
        }
        await Promise.all(frames.map(frame => frame.evaluate(i => window.edgeReview.move(i / 45), i)));
        await page.clock.runFor(40);
        await page.screenshot({ path: join(scratch, `frame-${String(i).padStart(2, "0")}.png`) });
      }
      execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", "25", "-i", join(scratch, "frame-%02d.png"),
        "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "faststart", join(output, "edge-motion-100pct.mp4")]);
      await page.close();
    } finally { await rm(scratch, { recursive: true, force: true }); }
  }
} finally {
  await writeFile(join(output, "measurements.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
