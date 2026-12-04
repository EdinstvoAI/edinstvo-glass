export async function checkSourceRecovery(check, wait) {
  function source(color) {
    const canvas = Object.assign(document.createElement("canvas"), { width: 130, height: 80 });
    const context = canvas.getContext("2d");
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }

  const glass = document.createElement("edinstvo-glass");
  glass.style.cssText = "position:fixed;left:20px;top:15px;width:144px;height:60px";
  glass.material = { transparency: 1, frost: 0, dispersion: 0, glint: 0, rim: 0, bloom: 0, light: 0, lift: 0 };
  glass.source = source("#f00");
  document.body.append(glass);
  const lens = glass.shadowRoot.querySelector("canvas");
  const pixel = () => [...lens.getContext("2d").getImageData(lens.width >> 1, lens.height >> 1, 1, 1).data];
  try {
    await wait(250);
    check("first explicit source paints red", glass.dataset.engine === "webgl" && pixel()[0] > 220);
    glass.source = "[";
    await wait(250);
    check("invalid source hides the old WebGL frame", glass.dataset.engine === "css" && lens.hidden);
    glass.source = source("#00f");
    check("recovery waits for a successful frame before exposing the canvas", glass.dataset.engine === "css" && lens.hidden);
    await wait(250);
    const [red, , blue, alpha] = pixel();
    check("corrected source repaints blue without remounting", glass.dataset.engine === "webgl" && !lens.hidden && blue > 220 && red < 30 && alpha > 250);
  } finally { glass.remove(); }
}
