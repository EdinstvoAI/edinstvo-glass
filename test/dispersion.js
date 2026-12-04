import { lensScene, scene, variants } from "/demo/dispersion-scene.js";
import { Renderer } from "/dist/renderer.js";

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const rounded = value => Number(value.toFixed(3));

function readRow({ canvas, stage }, start, end) {
  const scale = Math.min(devicePixelRatio, 2);
  const rect = canvas.getBoundingClientRect();
  const origin = stage.getBoundingClientRect();
  const x = Math.round((origin.left + start - rect.left) * scale);
  const length = Math.round((end - start) * scale);
  const y = Math.floor((origin.top + scene.top + scene.glassHeight / 2 - rect.top) * scale);
  const pixels = canvas.getContext("2d").getImageData(x, y, length, 1).data;
  return Array.from({ length }, (_, i) => ({
    x: rounded(start + (i + 0.5) / scale),
    rgba: Array.from(pixels.slice(i * 4, i * 4 + 4)),
  }));
}

function crossing(samples, channel, threshold = 127.5) {
  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i - 1], current = samples[i];
    const low = previous.rgba[channel], high = current.rgba[channel];
    if (previous.rgba[3] < 250 || current.rgba[3] < 250 || low > threshold || high <= threshold) continue;
    return rounded(previous.x + (current.x - previous.x) * (threshold - low) / (high - low));
  }
  return null;
}

function readUniforms(renderer, job) {
  const { gl, lens } = renderer;
  const value = name => gl.getUniform(lens, gl.getUniformLocation(lens, name));
  const activeTexture = gl.getParameter(gl.ACTIVE_TEXTURE);
  const texture = name => {
    gl.activeTexture(gl.TEXTURE0 + value(name));
    return gl.getParameter(gl.TEXTURE_BINDING_2D);
  };
  const backdrop = texture("uBackdrop");
  const frosted = texture("uFrosted");
  gl.activeTexture(activeTexture);
  return {
    frostedTexture: Boolean(value("uFrost") && frosted && frosted !== backdrop),
    physical: value("uPhysicalDispersion"), dispersion: rounded(value("uDispersion")),
    ior: rounded(value("uIor")), refraction: rounded(value("uRefraction")), frost: rounded(value("uFrost")),
    dpr: value("uDpr"), thickness: value("uThickness"), source: job.backdrop.image instanceof HTMLCanvasElement ? "canvas" : job.backdrop.image.constructor.name,
    sourceSize: [job.backdrop.width, job.backdrop.height],
  };
}

export async function checkDispersion(check) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:0;top:0;width:264px;height:156px";
  document.body.append(host);
  const renderer = Renderer.shared;
  const draw = renderer.draw;
  const report = {};
  try {
    for (const [palette, frost] of [["mono", 0], ["mono", 0.18], ["color", 0], ["color", 0.18], ["solid", 0]]) {
      const key = `${palette}-${frost}`;
      const results = report[key] = {};
      for (const variant of variants) {
        const fixture = lensScene(host, variant, { palette, frost });
        const { glass, canvas } = fixture;
        let uniforms;
        renderer.draw = function (job) {
          const outcome = draw.call(this, job);
          if (job.target.canvas === canvas) uniforms = readUniforms(this, job);
          return outcome;
        };
        try {
          await nextFrame();
          const edge = readRow(fixture, scene.left - 2, scene.left + 18);
          const center = readRow(fixture, scene.center - 5, scene.center + 5);
          const thresholds = palette === "color" ? [135.5, 106.5, 84.5] : [];
          const crossings = [0, 1, 2].map(channel => crossing(edge, channel, thresholds[channel]));
          results[variant.label] = {
            engine: glass.dataset.engine, backdrop: glass.dataset.glassBackdrop,
            uniforms, crossings, centerCrossings: [0, 1, 2].map(channel => crossing(center, channel)),
            edgeRgb: Math.max(...edge.filter(p => p.rgba[3] >= 250).map(({ rgba }) => Math.max(...rgba.slice(0, 3)) - Math.min(...rgba.slice(0, 3)))),
            edge, center,
          };
          if (palette === "mono" && frost === 0 && variant.label === "Physical") {
            glass.style.setProperty("--glass-dispersion-mode", "physical");
            glass.removeAttribute("dispersion-mode");
            await nextFrame();
            report.cssMode = uniforms;
            const controls = report.controls = {};
            for (const [attribute, normal] of [["ior", "1.5"], ["refraction", "0.65"]]) {
              glass.setAttribute(attribute, attribute === "ior" ? "1" : "0");
              await nextFrame();
              const samples = readRow(fixture, scene.left + 1, scene.left + 16).filter(p => p.rgba[3] >= 250);
              controls[attribute] = samples.every(({ rgba }) => Math.max(...rgba.slice(0, 3)) - Math.min(...rgba.slice(0, 3)) <= 1);
              glass.setAttribute(attribute, normal);
            }
          }
        } finally {
          renderer.draw = draw;
          fixture.figure.remove();
        }
      }
    }
    const sharp = report["mono-0"];
    const frosted = report["mono-0.18"];
    const span = mode => mode.crossings.every(value => value !== null) ? Math.abs(mode.crossings[0] - mode.crossings[2]) : 0;
    check("physical dispersion mode, strength, refraction and IOR reach WebGL with a canvas backdrop",
      sharp.Physical.engine === "webgl" && sharp.Physical.uniforms?.source === "canvas" && sharp.Physical.uniforms?.physical === true &&
      sharp.Physical.uniforms.dispersion === 0.2 && sharp.Physical.uniforms.refraction === 0.65 && sharp.Physical.uniforms.ior === 1.5);
    check("the CSS mode token selects the physical GPU branch",
      report.cssMode?.dispersion === 0.2 && report.cssMode?.physical === true);
    check("refraction moves the backdrop contour inside the opaque edge in all modes",
      Object.values(sharp).every(mode => mode.crossings[1] !== null && Math.abs(mode.crossings[1] - scene.edge) > 1));
    check("off and the flat center preserve and align achromatic channels",
      sharp.Off.edgeRgb <= 1 && Object.values(sharp).every(mode => mode.centerCrossings.every(x => x !== null && Math.abs(x - scene.center) < 0.6)));
    check("physical makes the red and blue contours visibly diverge through sharp glass",
      span(sharp.Physical) >= 0.12 && sharp.Physical.edgeRgb > 18 && span(sharp.Artistic) >= 0.05 && sharp.Artistic.edgeRgb > 15);
    check("physical separates the refracted contour through frosted glass",
      span(frosted.Physical) >= 0.1 && frosted.Physical.edgeRgb >= 4 &&
      frosted.Physical.uniforms?.frostedTexture && !sharp.Physical.uniforms?.frostedTexture);
    check("physical keeps air and zero refraction achromatic", report.controls.ior && report.controls.refraction);
    check("uniform monochrome backdrop produces no colored rim with lights off",
      Object.values(report["solid-0"]).every(mode => mode.edgeRgb <= 1));
  } finally {
    host.remove();
    window.dispersionReport = report;
  }
}
