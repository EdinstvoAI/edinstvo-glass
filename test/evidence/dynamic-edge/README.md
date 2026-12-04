# Динамическая кромка в PR #6

Три колонки — Dev `6bc8a8f`, предыдущий PR #6 `e61cf0d` и новый кандидат.
Во всех колонках `refraction=0`, одна геометрия, один canvas и сравнимая
экспозиция. При Dynamic On используется `dynamicRefraction=0.9`.

- [Off, RGB Off](dpr1-off.png) · [On, RGB Off](dpr1-geometry.png) ·
  [On, Physical RGB](dpr1-color.png) · [материал с тоном, бликом и тенью](dpr1-material.png).
- [DPR 2 без RGB](dpr2-geometry.png) · [DPR 2 с RGB](dpr2-color.png) ·
  [движение при 100%](edge-motion-100pct.mp4).
- В исходном PR на фото динамический путь смещал центр капсулы до 8,22 CSS px
  и центр панели до 9,45 CSS px. У кандидата центральное смещение в
  диагностическом буфере округляется до нуля. Кромка на фото даёт
  9,43 и 11,48 CSS px соответственно при DPR 1. Вклад Physical RGB
  на фото при включении контрольного RGB-режима составляет 27 и 21
  уровень из 255 на P90 кромки, при исходном PR оба значения были нулевыми.
- P90 интервала между кадрами, Dev → кандидат: 16,7 → 16,7 мс при DPR 1,
  16,7 → 16,8 мс при DPR 2, по 40 интервалов после прогрева.
  [Uniforms, замеры и диагностические пиксели](measurements.json).
- [Без WebGL](dynamic-webgl-disabled.png) · [CSS после ошибки источника](dynamic-css-fallback.png) ·
  [новые пиксели после восстановления](dynamic-webgl-restored.png).
- [Safari 27.0.1, штатное окно, WebGL, DPR 2](safari-27.0.1-webgl.png).
  Это кадр веб-стенда. Нативные элементы браузера рассматривались отдельно,
  количественных замеров их материала здесь нет.

## Команды

```sh
npm test
node test/prepare-edge-review.mjs
PORT=4195 npm run demo
```

В другом терминале укажите `PLAYWRIGHT_MODULE` и `CHROME_BIN` по
[инструкции предыдущего A/B](../dispersion/README.md). Для ролика нужен
`ffmpeg` в PATH.

```sh
GLASS_URL=http://127.0.0.1:4195 EDGE_RECORD=1 node test/edge-review.browser.mjs test/evidence/dynamic-edge
DPR=1 GLASS_RESULT=test/evidence/dynamic-edge/chrome-dpr1.json node test/browser.mjs chrome
DPR=2 GLASS_RESULT=test/evidence/dynamic-edge/chrome-dpr2.json node test/browser.mjs chrome
open -a Safari 'http://127.0.0.1:4195/demo/edge-review.html?appearance=material'
```

`npm test` — 23/23, Chrome 158.0.8127.108 с WebGL 2 — 47/47 при обоих DPR.
Полный сравнительный набор выполнялся в Chromium, в Safari проверен
видимый стенд через GUI без WebDriver.
