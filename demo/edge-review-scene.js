const params = new URLSearchParams(location.search);
const build = params.get("build") ?? "candidate";
const modules = ["dev", "pr6", "optics"].includes(build) ? `/demo/edge-releases/${build}` : "/dist";
await import(`${modules}/define.js`);
const { Renderer } = await import(`${modules}/renderer.js`);
const photo = new Image();
photo.src = "/demo/dispersion-photo.jpg";
await photo.decode();

const quiet = { ior: 1.5, transparency: 1, frost: 0, bloom: 0, lift: 0, rim: 0, reflection: 0 };
const geometry = { thickness: 24, depth: 14, refraction: 0, dynamicRefraction: 0.9 };
const shots = [];
const dpr = Math.min(devicePixelRatio, 2);
let appearance = params.get("appearance") ?? "geometry";
let phase = 0;

const single = params.get("count") === "one";
const calm = params.get("photo") === "calm";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
for (const stage of document.querySelectorAll(".stage")) {
  if (single && stage.parentElement.dataset.kind !== "photo") {
    stage.parentElement.remove();
    continue;
  }
  const width = 320, height = 180;
  const canvas = Object.assign(document.createElement("canvas"), { className: "source", width: width * dpr, height: height * dpr });
  stage.append(canvas);
  const items = (single ? ["pill"] : ["pill", "panel"]).map((shape, i) => {
    const glass = document.createElement("edinstvo-glass");
    glass.className = shape;
    glass.source = canvas;
    const label = document.createElement("b");
    label.textContent = i ? "Glass panel" : "Glass control";
    glass.append(label);
    stage.append(glass);
    return glass;
  });
  shots.push({ kind: stage.parentElement.dataset.kind, canvas, stage, items, width, height });
}

function paint() {
  const movement = Math.sin(phase * Math.PI) * 25;
  for (const { kind, canvas, items, width, height } of shots) {
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (kind === "photo") {
      const size = width * 1.16;
      c.fillStyle = "#101521";
      c.fillRect(0, 0, width, height);
      if (calm) c.drawImage(photo, 321, 188, 130, 73, -movement, 0, width + 25, height);
      else c.drawImage(photo, (width - size) / 2 - movement, -87 + movement, size, size);
    } else if (kind === "solid") {
      c.fillStyle = "#65717e";
      c.fillRect(0, 0, width, height);
    } else {
      c.fillStyle = "#121212";
      c.fillRect(0, 0, width, height);
      c.fillStyle = "#f1f1f1";
      for (let x = 35 - movement; x < width; x += 38) c.fillRect(x, 0, 14, height);
      c.strokeStyle = "#888888";
      for (let y = 12 + movement; y < height; y += 18) {
        c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(width, y + 0.5); c.stroke();
      }
    }
    for (const element of items) element.invalidate();
  }
}

function apply() {
  const material = appearance === "material";
  for (const { items } of shots) {
    for (const element of items) {
      element.material = {
        ...quiet, ...geometry,
        ...(material ? { tint: "#e6eef7", transparency: 0.94, light: 0.22, glint: 0.4, lightSoftness: 0.16 } : { light: 0, glint: 0 }),
        dispersionMode: "physical",
        dispersion: material || appearance === "color" ? 0.32 : 0,
        dynamicRefraction: appearance === "off" ? 0 : geometry.dynamicRefraction,
      };
      element.style.setProperty("--glass-shadow", material ? "0 3px 10px rgb(4 13 24 / .37)" : "none");
      element.invalidate();
    }
  }
}

function move(next) {
  phase = reduced ? 0 : next;
  for (const { items } of shots) {
    const motion = Math.sin(phase * Math.PI);
    items[0].style.translate = `${motion * 35}px 0`;
    if (params.get("morph") === "on") {
      items[0].style.width = `${136 + motion * 55}px`;
      items[0].style.height = `${44 + motion * 17}px`;
    }
    if (items[1]) items[1].style.translate = `${motion * -19}px 0`;
  }
  paint();
}

const output = document.querySelector("output");
const status = () => {
  const engines = new Set(shots.flatMap(shot => shot.items.map(glass => glass.dataset.engine)));
  output.value = `${build} · ${[...engines].join(" / ")} · refraction 0 · dynamic ${appearance === "off" ? 0 : geometry.dynamicRefraction} · DPR ${dpr}`;
};
const observe = new MutationObserver(status);
for (const { items } of shots) for (const glass of items) observe.observe(glass, { attributes: true, attributeFilter: ["data-engine"] });
addEventListener("message", event => {
  if (event.origin !== location.origin || event.source !== parent) return;
  if (event.data.appearance) { appearance = event.data.appearance; apply(); status(); }
  if (typeof event.data.phase === "number") move(event.data.phase);
});
apply();
paint();
status();
window.edgeReview = { build, shots, geometry, move, Renderer, reduced, setAppearance(mode) {
  appearance = mode;
  apply();
  status();
} };
