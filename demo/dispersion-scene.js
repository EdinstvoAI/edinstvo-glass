import "/dist/define.js";

export const scene = { width: 264, height: 156, left: 52, top: 29, glassWidth: 180, glassHeight: 98, edge: 60, center: 140 };
export const variants = [
  { label: "Off", mode: "physical", strength: 0 },
  { label: "Artistic", mode: "artistic" },
  { label: "Physical", mode: "physical" },
];

export function lensScene(parent, { label, mode, strength = 0.2 }, { palette = "mono", frost = 0, photo = null } = {}) {
  const { width, height, left, top, glassWidth, glassHeight, edge, center } = scene;
  const figure = document.createElement("figure");
  figure.style.margin = "0";
  const stage = document.createElement("div");
  stage.style.cssText = `position:relative;width:${width}px;height:${height}px`;
  const source = document.createElement("canvas");
  const scale = Math.min(devicePixelRatio, 2);
  source.width = width * scale;
  source.height = height * scale;
  source.style.cssText = "display:block;width:100%;height:100%";
  const context = source.getContext("2d");
  context.setTransform(scale, 0, 0, scale, 0, 0);
  const colors = palette === "color" ? ["#182143", "#f7b466"] : ["#080808", "#f7f7f7"];
  context.fillStyle = colors[0];
  context.fillRect(0, 0, width, height);
  if (photo) {
    const size = width * 1.15;
    context.drawImage(photo, (width - size) / 2, (height - size) / 2, size, size);
  } else if (palette !== "solid") {
    context.fillStyle = colors[1];
    context.fillRect(edge, 0, 27, height);
    context.fillRect(center, 0, 23, height);
    context.fillRect(200, 0, 25, height);
    context.strokeStyle = palette === "color" ? "#226e77" : "#6b6b6b";
    for (const y of [16, 40, 58, 103, 120, 144]) {
      context.beginPath();
      context.moveTo(0, y + 0.5);
      context.lineTo(width, y + 0.5);
      context.stroke();
    }
  }

  const glass = document.createElement("edinstvo-glass");
  glass.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${glassWidth}px;height:${glassHeight}px;border-radius:22px;--glass-shadow:none;--glass-fallback:rgba(248,248,255,.52)`;
  glass.material = { thickness: 18, depth: 12, tint: "#000", transparency: 1, light: 0,
    glint: 0, rim: 0, lift: 0, bloom: 0, reflection: 0, strokeThickness: 0 };
  for (const [attribute, value] of Object.entries({ "dispersion-mode": mode, dispersion: strength, refraction: 0.65, ior: 1.5, frost })) {
    glass.setAttribute(attribute, String(value));
  }
  glass.source = source;
  const caption = document.createElement("figcaption");
  caption.textContent = label;
  stage.append(source, glass);
  figure.append(stage, caption);
  parent.append(figure);
  return { figure, stage, source, glass, canvas: glass.shadowRoot.querySelector("canvas") };
}
