import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.GLASS_URL ?? "http://127.0.0.1:4197";
const output = process.argv[2] ?? "dist/retina-edge";
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--enable-unsafe-swiftshader"] });
const report = { browser: browser.version(), dpr: 2 };
await mkdir(output, { recursive: true });

async function ready(page, build, photo = "busy") {
  await page.goto(`${base}/demo/edge-review-scene.html?build=${build}&photo=${photo}&appearance=material&morph=on`);
  await page.waitForFunction(() => window.edgeReview?.shots.every(shot => shot.items.every(glass => {
    const lens = glass.shadowRoot.querySelector("canvas");
    return glass.dataset.engine === "webgl" && lens.width > 150 &&
      lens.getContext("2d").getImageData(lens.width >> 1, lens.height >> 1, 1, 1).data[3] > 250;
  })));
}
const options = { viewport: { width: 328, height: 666 }, deviceScaleFactor: 2 };
const settle = async page => {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

try {
  for (const build of ["dev", "pr6", "candidate"]) {
    const page = await browser.newPage(options);
    for (const photo of ["calm", "busy"]) {
      await ready(page, build, photo);
      await page.screenshot({ path: join(output, `${build}-${photo}.png`) });
    }
    await page.evaluate(() => window.edgeReview.move(0.5));
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(output, `${build}-motion.png`) });
    await page.close();
  }
  for (const scene of ["calm", "busy", "motion"]) {
    execFileSync("ffmpeg", ["-v", "error", "-y", ...["dev", "pr6", "candidate"].flatMap(build => ["-i", join(output, `${build}-${scene}.png`)]),
      "-filter_complex", "hstack=inputs=3", "-frames:v", "1", join(output, `compare-${scene}.png`)]);
  }
  const pixels = {};
  for (const build of ["optics", "candidate"]) {
    const page = await browser.newPage(options);
    await ready(page, build);
    const encoded = await page.evaluate(() => window.edgeReview.shots.flatMap(shot => shot.items.map(glass => {
      const c = glass.shadowRoot.querySelector("canvas");
      const bytes = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(binary);
    })));
    pixels[build] = encoded.map(bytes => Buffer.from(bytes, "base64"));
    await page.close();
  }
  report.optimizationPixelDelta = pixels.candidate.map((current, i) => ({
    bytes: current.length,
    changed: current.reduce((sum, value, j) => sum + Number(value !== pixels.optics[i][j]), 0),
    maxDelta: current.reduce((max, value, j) => Math.max(max, Math.abs(value - pixels.optics[i][j])), 0),
  }));
  if (report.optimizationPixelDelta.some(result => result.maxDelta > 1)) throw new Error(JSON.stringify(report.optimizationPixelDelta));

  const reduced = await browser.newPage({ ...options, reducedMotion: "reduce" });
  await ready(reduced, "candidate");
  report.reducedMotion = await reduced.evaluate(async () => {
    const { shots, move, reduced } = window.edgeReview;
    const glass = shots[1].items[0];
    const before = glass.getBoundingClientRect().toJSON();
    move(0.5);
    await new Promise(resolve => requestAnimationFrame(resolve));
    const after = glass.getBoundingClientRect().toJSON();
    return { reduced, stationary: before.x === after.x && before.width === after.width && before.height === after.height };
  });
  await reduced.close();
  if (!report.reducedMotion.reduced || !report.reducedMotion.stationary) throw new Error("Reduced motion failed");

  const scratch = await mkdtemp(join(tmpdir(), "glass-retina-motion-"));
  try {
    const page = await browser.newPage(options);
    await page.clock.install();
    await ready(page, "candidate");
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
    for (let i = 0; i < 38; i++) {
      await page.evaluate(i => window.edgeReview.move(i / 37), i);
      await page.clock.runFor(40);
      await page.screenshot({ path: join(scratch, `f-${String(i).padStart(2, "0")}.png`) });
    }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "25", "-i", join(scratch, "f-%02d.png"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "faststart", join(output, "candidate-motion.mp4")]);
    await page.close();
  } finally { await rm(scratch, { recursive: true, force: true }); }
} finally {
  await writeFile(join(output, "visual-checks.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
