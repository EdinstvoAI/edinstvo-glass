# Физическая дисперсия на базе Dev

База `refs/heads/Dev` — `6bc8a8fd8c3a552b53ec9d4788d444d6ad35c4bd`.
Обе сборки используют один стенд с монохромной сеткой и фотографией.
Порядок колонок — Off, Artistic, Physical. Геометрия, освещение, подложка
и экспозиция совпадают. Для контрольных кадров выключены блик, rim,
bloom и окрашивание стекла. Толщина 18 CSS px, глубина 12 CSS px, IOR 1,5,
refraction 0,65 и dispersion 0,2 для обоих цветных режимов. Off использует
нулевую дисперсию. Подписи под фото видны на полных PNG.
[Фото The Blue Marble, NASA Johnson Space Center](https://science.nasa.gov/resource/the-blue-marble/).

## Кадры и движение

- Прозрачный центр, DPR 1 — [Dev](before-dpr1-sharp.png) · [кандидат](after-dpr1-sharp.png) · [кромка Dev](before-dpr1-sharp-edge.png) · [кромка кандидата](after-dpr1-sharp-edge.png).
- Прозрачный центр, DPR 2 — [Dev](before-dpr2-sharp.png) · [кандидат](after-dpr2-sharp.png) · [кромка Dev](before-dpr2-sharp-edge.png) · [кромка кандидата](after-dpr2-sharp-edge.png).
- Матовое стекло, DPR 1 — [Dev](before-dpr1-frost.png) · [кандидат](after-dpr1-frost.png).
- Матовое стекло, DPR 2 — [Dev](before-dpr2-frost.png) · [кандидат](after-dpr2-frost.png).
- Одинаковое раскрытие капсулы с 134×44 до 180×98 CSS px. Кадры сняты с шагом 40 мс по виртуальным часам в Chromium, DPR 1.
  [Dev](before-button-menu.mp4) · [кандидат](after-button-menu.mp4).

## Пиксели

В режиме Physical WebGL получил `uPhysicalDispersion=true` и фактическую
canvas-подложку 264×156 при DPR 1 или 528×312 при DPR 2. Каналы
измерялись внутри маски с alpha ≥250. Координата — линейная интерполяция
уровня 127,5 на переходе от тёмной полосы к светлой. Значения ниже —
смещение R / G / B относительно Off, в CSS px.

- **DPR 1, резкий фон.** Базовый контур сетки сдвинулся с 60 до 58,595.
  Off (0 / 0 / 0), Artistic (+0,063 / 0 / −0,091), Physical в Dev
  (0 / 0 / −0,007), Physical в кандидате (+0,063 / 0 / −0,176).
  Расход R–B у Physical вырос с 0,007 до 0,239 CSS px. Максимальная
  разница каналов внутри маски выросла с 1 до 33 уровней из 255.
- **DPR 2, резкий фон.** Базовый контур сдвинулся с 60 до 58,550.
  Off (0 / 0 / 0), Artistic (+0,036 / 0 / −0,039), Physical в Dev
  (+0,002 / 0 / −0,001), Physical в кандидате (+0,034 / 0 / −0,093).
  Расход R–B у Physical вырос с 0,003 до 0,127 CSS px. Максимальная
  разница каналов выросла с 2 до 62 уровней из 255.
- **Матовый вариант, frost=0,18.** Расход R–B у кандидата — 0,176 CSS px
  при DPR 1 и 0,149 при DPR 2. Цветовой сигнал на измеренном контуре
  мягче, 5 и 6 уровней из 255. WebGL использовал отдельную размытую
  текстуру. В резком режиме использовалась исходная выборка.
- **Контроль центра и обводки.** В плоском центре каналы совпадают.
  Сплошной серый фон остаётся ахроматическим у кромки при выключенном
  декоративном свете. Нулевое преломление и IOR 1 также дают
  ахроматический результат. Положение зелёного контура и кадры Off
  и Artistic по замерам совпадают между сборками.

Исходный тест проходит проверку выбора физического режима и оптического
сдвига, но проваливает пороги видимого расхождения RGB при обоих DPR.
В кандидате физические лучи по-прежнему используют отдельные выборки
R, G и B. Коэффициент Коши увеличен для коротких экранных путей.
Расстояние между позициями выборки R и B ограничено 1,25 CSS px.
[JSON Dev DPR 1](before-dpr1.json) · [Dev DPR 2](before-dpr2.json) ·
[кандидат DPR 1](after-dpr1.json) · [кандидат DPR 2](after-dpr2.json).

## CSS и производительность

- При отключённом WebGL подпись остаётся читаемой в CSS. Ошибка селектора
  скрывает прежний WebGL-кадр. После смены источника тот же экземпляр
  рисует новый цвет (155, 168, 221, 255) вместо прежнего
  (247, 247, 247, 255). [WebGL отключён](webgl-disabled.png) ·
  [CSS после ошибки источника](css-fallback.png) · [восстановление](webgl-restored.png).
- P90 времени вызова `Renderer.draw` измерялся на перемещающейся панели
  после прогрева, по 35 кадров для каждой комбинации. У Physical с
  `frost=0` Dev → кандидат: 0,2 → 0,3 мс при DPR 1, 0,2 → 0,2 мс
  при DPR 2. С `frost=0.18`: 0,2 → 0,2 мс при DPR 1, 0,3 → 0,2 мс
  при DPR 2. Это время вызова в браузерном прогоне.
  [Все замеры Dev](before-performance.json) · [все замеры кандидата](after-performance.json).

- Потеря контекста через `WEBGL_lose_context` переключила все шесть
  линз в CSS и скрыла канвасы. После восстановления контекста все шесть
  вернулись в WebGL. В этой проверке драйвер отчитался как ANGLE Metal
  на Apple M2. [Диагностика](context-recovery.json).

## Как повторить

Использован Google Chrome 158.0.8127.108 с WebGL 2 и Playwright Core
1.62.1. Снимки и тесты используют один стенд `/demo/dispersion.html`.
Для сравнения соберите Dev без изменений и положите копии файлов стенда
поверх временной распаковки. Подменяются только файлы стенда и сервера,
файлы `src` и сборка Dev остаются исходными.

```sh
npm ci
npm test
pw_dir=$(mktemp -d)
npm install --prefix "$pw_dir" --no-save playwright-core@1.62.1
export PLAYWRIGHT_MODULE="$pw_dir/node_modules/playwright-core/index.mjs"
export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DPR=1 npm run test:browser -- chrome
DPR=2 npm run test:browser -- chrome
```

```sh
dev=$(mktemp -d)
git archive 6bc8a8fd8c3a552b53ec9d4788d444d6ad35c4bd | tar -xf - -C "$dev"
npm run build -- --project "$dev/tsconfig.json" --outDir "$dev/dist"
cp demo/dispersion{.html,-scene.js,-photo.jpg} demo/serve.mjs "$dev/demo/"
cp test/dispersion.js "$dev/test/"
PORT=4191 node "$dev/demo/serve.mjs"
```

В отдельном терминале запустите сервер кандидата командой
`PORT=4192 npm run demo`. С установленным `ffmpeg` и теми же переменными
Playwright снимите обе серии.

```sh
GLASS_URL=http://127.0.0.1:4191 GLASS_RECORD_MOTION=1 node test/dispersion.browser.mjs before test/evidence/dispersion
GLASS_URL=http://127.0.0.1:4192 GLASS_RECORD_MOTION=1 node test/dispersion.browser.mjs after test/evidence/dispersion
```

`npm test` завершил 23 проверки. Chromium прошёл 44/44 при DPR 1 и 44/44 при DPR 2.
[Лог DPR 1](chrome-suite-dpr1.json) · [лог DPR 2](chrome-suite-dpr2.json).
Safari 27.0.1 отказал в создании сеанса WebDriver, так как Allow remote
automation выключен. Нативных кадров Safari и оценки визуального
совпадения с Apple здесь нет.
