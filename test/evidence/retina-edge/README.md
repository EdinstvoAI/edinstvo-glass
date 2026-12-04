# Динамическая кромка и интервалы кадров

В кадрах слева направо Dev `6bc8a8f`, предыдущий PR #6 `18ab3de` и новый кандидат. Геометрия, фон и экспозиция совпадают. Во всех трёх колонках обычное преломление выключено (`refraction=0`), `dynamicRefraction=0.9`, Physical RGB включён, `frost=0`.

- [Пёстрое фото, сетка и однотонный фон](compare-busy.png) · [спокойное фото](compare-calm.png) · [кадр в движении](compare-motion.png) · [ролик с прокруткой текстуры и изменением формы](candidate-motion.mp4). Цветные детали всё ещё растягиваются на пёстрых участках капсулы. Блик лучше отделяет панель от однотонного фона. PNG сняты в Chromium с DPR 2, без изменения масштаба страницы. Ролик собран из последовательных кадров стенда и не служит замером частоты.
- [Сравнение в Safari 27.0.1 на Retina, DPR 2](safari-compare.png) · [кандидат на внешнем дисплее, DPR 1](safari-candidate.png) · [нативная адресная панель Safari над этой страницей](safari-toolbar-reference.png). Панель служит отдельным визуальным ориентиром.
- #7. Плавный профиль ограничивает поперечный ход зелёного луча третью ширины фаски. Нормаль рассчитывается из этого отклонения по закону Снеллиуса. От неё же зависят лучи красного и синего и направленный блик. Разнос красного и синего ограничен 0,72 CSS px в динамической ветке. Тест проверяет, что выборка зелёного монотонна поперёк прямого края, цветное преломление проявляется на сетке, а центр и однотонный фон при выключенном свете сохраняются.
- Оптимизация. Около 73% (одна фигура) и 62% (шесть фигур) пикселей вызова отрисовки лежат за прямоугольниками фигур. Шейдер пропускает работу за антиалиасной границей с запасом для производных. Динамическая ветка также пропускает неиспользуемую выборку ореола, а в плоском центре берёт одну выборку вместо трёх и не считает градиент. [Побайтовая проверка](visual-checks.json) показала 0 отличий в 3 086 592 байтах RGBA по шести канвасам относительно оптики `a1271b7` до оптимизации. Тот же отчёт подтверждает, что движение в стенде выключается при `prefers-reduced-motion`.
- #4. Chromium и Safari переключились на CSS с видимой подписью и скрытым канвасом. После исправления источника WebGL показал новый синий кадр. Подтверждена смена источника в том же элементе. #8 остаётся [картой стыков](../unified-edge/component-map.md).

## Интервалы кадров

По два прогона на режим и число фигур. Каждый прогон загружает одну версию, прогревается 12 кадров и записывает 120 интервалов `requestAnimationFrame`. Интервал включает работу всей страницы. Доля интервалов длиннее 25 мс служит оценкой пропуска при 60 Гц.

- Chromium 158, встроенный Retina, DPR 2, 60 Гц. [Dev и старый #6](chrome-retina-before.json) · [оптика и оптимизированный кандидат](chrome-retina-after.json). У кандидата одна фигура даёт p50/p90/p99 в пределах **16,7 / 16,8–17,1 / 17,4–17,7 мс**, шесть — **16,7 / 16,8–16,9 / 17,5–17,6 мс**. Оба сценария дали 0% интервалов длиннее 25 мс. У Dev p90 составил 17,4 мс для одной и 16,8–17,4 мс для шести. Изменение p90 укладывается в разброс замеров.
- Safari 27.0.1, встроенный Retina, DPR 2, 60 Гц. [Все четыре сборки](safari-retina.json). У кандидата одна фигура даёт **17 / 17 / 20–34 мс**, шесть — **17 / 19–20 / 24–27 мс**. Длинные интервалы составили 0–2,5% и 0–1,7% соответственно. У Dev p90 составил 17–18 мс для одной и 24–65 мс для шести. Большой разброс Dev ограничивает выводы об ускорении.
- Safari 27.0.1, внешний дисплей, DPR 1. [Dev и старый #6](safari-before.json) · [первый прогон финального кандидата](safari-after.json). У кандидата одна фигура — **17 / 17 / 29–39 мс**, шесть — **17 / 20–42 / 32–109 мс**. Длинные интервалы составили 1,7% и 2,5–25,8% соответственно. У Dev p90 составил 17–18 мс для одной и 17–23 мс для шести. [Контрольный повтор](safari-repeat.json) дал p90 17 мс для одной, 32–84 мс для шести. Для одной фигуры длинных интервалов не было, для шести их было 25,8–84,2%. Стабильные 60 Гц в Safari при шести фигурах не подтверждены. WebDriver не включался. Время GPU отдельно не измерялось.
- [Внешний дисплей, Chromium DPR 1, исходные версии](chrome-before.json) сохранён отдельно от замера на 60 Гц.

## Команды

`npm test` — 23/23. Chromium с WebGL 2 — [49/49 при DPR 1](chrome-suite-dpr1.json) и [49/49 при DPR 2](chrome-suite-dpr2.json). Safari GUI на Retina выполнил 19 проверок стенда, включая CSS fallback и восстановление. Для Chrome использовались `PLAYWRIGHT_MODULE=/private/tmp/edinstvo-glass-check/package/index.mjs` и `CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'`. Для PNG-сравнения и ролика использовался FFmpeg. В отдельном терминале работал `PORT=4198 node demo/serve.mjs`.

```sh
npm test
node test/prepare-edge-review.mjs
GLASS_URL=http://127.0.0.1:4198 node test/retina-edge.browser.mjs test/evidence/retina-edge
DPR=1 GLASS_RESULT=test/evidence/retina-edge/chrome-suite-dpr1.json node test/browser.mjs chrome
DPR=2 GLASS_RESULT=test/evidence/retina-edge/chrome-suite-dpr2.json node test/browser.mjs chrome
GLASS_CHROME_GUI=1 GLASS_WINDOW_POSITION=1980,160 GLASS_RETINA_REVIEW=before WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/chrome-retina-before.json node test/browser.mjs chrome
GLASS_CHROME_GUI=1 GLASS_WINDOW_POSITION=1980,160 GLASS_RETINA_REVIEW=compare WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/chrome-retina-after.json node test/browser.mjs chrome
env -u CI GLASS_RETINA_REVIEW=before WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/safari-before.json node test/browser.mjs safari
env -u CI GLASS_RETINA_REVIEW=after WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/safari-after.json node test/browser.mjs safari
env -u CI GLASS_RETINA_REVIEW=compare WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/safari-repeat.json node test/browser.mjs safari
env -u CI GLASS_RETINA_REVIEW=all WAIT=100000 GLASS_RESULT=test/evidence/retina-edge/safari-retina.json node test/browser.mjs safari
```
