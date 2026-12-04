import { lensScene, scene } from "/demo/dispersion-scene.js";
import { Renderer } from "/dist/renderer.js";

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export async function checkDynamicRefraction(check) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:0;top:0;width:264px;height:156px";
  document.body.append(host);
  const fixture = lensScene(host, { label: "Dynamic", mode: "physical", strength: 0 });
  const { glass, canvas, stage, source } = fixture;
  const renderer = Renderer.shared;
  const draw = renderer.draw;
  const scale = Math.min(devicePixelRatio, 2);
  const capture = () => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  try {
    glass.setAttribute("refraction", "0");
    glass.setAttribute("depth", "14");
    glass.setAttribute("thickness", "24");
    glass.setAttribute("dynamic-refraction", "0");
    await nextFrame();
    const off = capture();
    glass.setAttribute("dynamic-refraction", "0.9");
    await nextFrame();
    const on = capture();
    glass.setAttribute("dispersion", "0.32");
    await nextFrame();
    const color = capture();
    const lensBox = canvas.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    let edgeDelta = 0, edgeColor = 0, middleDelta = 0;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (on[i + 3] < 254) continue;
        const sx = x / scale + lensBox.left - stageBox.left;
        const sy = y / scale + lensBox.top - stageBox.top;
        const edge = Math.min(sx - scene.left, scene.left + scene.glassWidth - sx, sy - scene.top, scene.top + scene.glassHeight - sy) < 14;
        const middle = Math.abs(sx - scene.left - scene.glassWidth / 2) < 15 && Math.abs(sy - scene.top - scene.glassHeight / 2) < 8;
        if (edge) {
          edgeDelta = Math.max(edgeDelta, Math.abs(on[i] - off[i]));
          edgeColor = Math.max(edgeColor, Math.abs(color[i] - color[i + 2]));
        }
        if (middle) middleDelta = Math.max(middleDelta, Math.abs(color[i] - off[i]));
      }
    }
    check("dynamic-only refraction bends the grid at the edge and preserves the center", edgeDelta > 40 && middleDelta <= 1);
    check("physical RGB follows dynamic bending with ordinary refraction disabled", edgeColor >= 8);

    const c = source.getContext("2d");
    c.fillStyle = "#717171";
    c.fillRect(0, 0, scene.width, scene.height);
    glass.invalidate();
    await nextFrame();
    const flat = capture();
    let flatError = 0;
    for (let i = 0; i < flat.length; i += 4) {
      if (flat[i + 3] < 254) continue;
      flatError = Math.max(flatError, Math.abs(flat[i] - 113), Math.abs(flat[i + 1] - 113), Math.abs(flat[i + 2] - 113));
    }
    check("physical dynamic glass leaves an achromatic flat backdrop without a rim", flatError <= 1);

    renderer.draw = function(job) {
      return draw.call(this, job.target.canvas === canvas ? { ...job, diagnostic: 2 } : job);
    };
    glass.invalidate();
    await nextFrame();
    const spread = pixels => {
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] >= 254 && Math.max(Math.abs(pixels[i] - 128), Math.abs(pixels[i + 1] - 128)) > 5) count++;
      }
      return count / scale ** 2;
    };
    const diagnostic = capture();
    const cx = Math.round((stageBox.left + scene.left + scene.glassWidth / 2 - lensBox.left) * scale);
    const top = Math.ceil((stageBox.top + scene.top - lensBox.top) * scale);
    let previous = -Infinity, minimumStep = Infinity, projected = 0;
    for (let y = top + Math.ceil(scale); y < top + 14 * scale; y++) {
      const i = (y * canvas.width + cx) * 4;
      if (diagnostic[i + 3] < 254) continue;
      const sourceY = (y + 0.5) / scale + (diagnostic[i + 1] / 127.5 - 1) * 24;
      minimumStep = Math.min(minimumStep, sourceY - previous);
      previous = sourceY;
      projected++;
    }
    check("green source coordinates remain monotone across the straight bevel", projected >= 8 && minimumStep > 0);
    const panel = spread(diagnostic);
    glass.style.height = "26px";
    glass.setAttribute("morph", "0");
    await nextFrame();
    const capsule = spread(capture());
    check("dynamic depth follows a shape resize through the same diagnostic rays", capsule > 10 && panel > capsule * 1.15);

  } finally {
    renderer.draw = draw;
    host.remove();
  }
}
