# Единая динамическая линза

Три колонки при 100% — Dev `6bc8a8f`, предыдущий PR #6 `d5db17b`
и кандидат. Во всех трёх `refraction=0`. У кандидата размер и толщина
определяют динамический профиль. RGB, блик и отражение получают
ту же нормаль. Динамический режим стенда использует Physical.
Обычное преломление и публичные режимы остаются доступны.

- [Без динамики](dpr1-off.png) · [динамика без RGB](dpr1-geometry.png) ·
  [динамика с Physical RGB](dpr1-color.png) · [материал](dpr1-material.png) ·
  [движение](edge-motion-100pct.mp4).
- В кандидате исходный кадр не задаёт направление изгиба. На сетке ушла
  повторяющаяся зубчатость прежнего динамического сдвига. На фото при DPR 1
  максимальное смещение у кромки капсулы и панели составляет 8,60 и
  8,00 CSS px, в центре — 0,19 и 0 CSS px по 8-битному буферу.
  На сплошном фоне переключение RGB даёт нулевую разницу.
  [Метрики и GPU-uniforms](measurements.json).
- P90 интервала между кадрами, Dev → прежний PR → кандидат, по 40
  интервалов после прогрева. Chromium DPR 1 — 16,7 → 16,7 → 16,7 мс,
  DPR 2 — 16,7 → 33,3 → 33,4 мс. Safari 27.0.1 GUI DPR 1 —
  37 → 35 → 41 мс в этой сессии. [Safari GUI](safari-gui.json).
  Это тайминг всего стенда, а не изолированное GPU-время.
- `npm test` — 23/23, Chromium 158 с WebGL 2 — 48/48 на каждом DPR.
  [DPR 1](chrome-dpr1.json) · [DPR 2](chrome-dpr2.json). Safari GUI
  — 6/6 проверок сцен, движения и восстановления, без WebDriver.
  [Снимок Safari](safari-gui.png).
- #4: подпись видна в CSS, старый канвас скрывается, после смены источника
  появляется новый синий кадр. Подтверждено в Chromium и Safari.
  [CSS](dynamic-css-fallback.png) · [WebGL восстановлен](dynamic-webgl-restored.png).
- #8: [карта стыков и находки по коду](component-map.md). Исправления по
  этой карте не входят в diff.

## Команды

```sh
npm test
node test/prepare-edge-review.mjs
PORT=4197 node demo/serve.mjs
GLASS_URL=http://127.0.0.1:4197 EDGE_RECORD=1 node test/edge-review.browser.mjs test/evidence/unified-edge
DPR=1 GLASS_RESULT=test/evidence/unified-edge/chrome-dpr1.json node test/browser.mjs chrome
DPR=2 GLASS_RESULT=test/evidence/unified-edge/chrome-dpr2.json node test/browser.mjs chrome
env -u CI GLASS_GUI_REVIEW=1 WAIT=45000 GLASS_RESULT=test/evidence/unified-edge/safari-gui.json node test/browser.mjs safari
```

Переменные Playwright указаны в [старшем отчёте](../dispersion/README.md).
Сервер запускается в отдельном терминале. Ролик записывается с FFmpeg.
