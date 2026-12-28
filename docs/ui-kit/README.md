# UI kit

Набор HTML/CSS-компонентов для сборки экранов и состояний интерфейса приложения. Предназначен для генерации картинок в README и HTML-описаний. Android-сборка не требуется.

## Быстрый старт

```bash
cd docs/ui-kit

# посмотреть все фикстуры и их размеры
node render.mjs --list

# отрендерить один экран в 2x
node render.mjs --fixture screen-vk-playing --scale 2

# отрендерить один экран с точным размером устройства (1080×2340)
node render.mjs --fixture screen-vk-playing --scale 2.8125

# отрендерить всё в 2x
node render.mjs --all --scale 2 --out out
```

Требования: Node 22+ (нужен встроенный WebSocket) и Chrome/Chromium. Если браузер не найден:

```bash
CHROME_PATH="/путь/к/Google Chrome" node render.mjs --fixture screen-main --scale 2
```

## Что где лежит

| Файл | Назначение |
|---|---|
| `tokens.css` | Цвета, размеры, шрифты |
| `ui-kit.css` | Все компоненты и экраны |
| `icons.js` | SVG-пути, извлечённые из `app/src/main/res/drawable` |
| `components.js` | Функции сборки компонентов: `window.UI` |
| `fixtures.js` | Список экранов/состояний и их размеры |
| `kit.html` | Галерея всех компонентов |
| `render.html?fixture=…` | Страница одного состояния |
| `render.mjs` | Экспорт PNG через Chrome DevTools Protocol |
| `example.html` | Пример HTML-блока с описанием и компонентом |
| `USAGE.md` | Короткая инструкция для другой сессии |
| `ENTITIES.md` | Словарь баров, иконок, цветов и состояний |
| `CORRECTION.md` | Готовая инструкция для исправления туториала `docs/scrubber` |
| `INTRO-CORRECTION.md` | Исправление `docs/scrubber-intro` |

## Размеры и единицы

Холст устройства: **384 × 832 dp**. Это текущий экран 1080 × 2340 px при плотности 450 dpi (2.8125×).

- В вёрстке **1px = 1dp**. Никаких «пикселей скриншота» в CSS.
- Внутри device-холста:
  - системный статус-бар: 36dp;
  - область приложения: 781dp;
  - системная навигация: 15dp.
- Для полного совпадения со скриншотом рендерьте с `--scale 2.8125`.
- Для README удобно 2× или 3×.

Ключевые размеры:

| Элемент | Размер |
|---|---|
| URL bar / nav bar / control bar | 64dp |
| URL-поле | 44dp, радиус 12dp |
| Сердце | 32dp, иконка 18dp |
| Кнопки навигации и управления | 48dp, иконка 24dp |
| Пин | 48dp, иконка сайта 28dp |
| Play panel | 360 × 114dp, радиус 12dp |
| Play panel: отступы | 12dp по бокам, 24dp снизу |
| Play panel: padding | 6dp сверху/снизу, 8dp по бокам |
| Play panel: кнопки | 40dp, play 44dp, fullscreen 34dp |
| Play panel: строка кнопок / прогресс / время | 44 / 32 / 26dp |
| Таймеры | 44dp |
| Поле таймкода | 24dp высота, 4dp боковые отступы |
| Next | min-width 48dp |
| Скреббер | 160dp ширина, видимая лента 24dp, inset 8dp |
| Кнопка режима скреббера | 32dp |
| Зона касания скраббера | 48dp (локальный плеер: вся ширина) |
| Fullscreen side bar / колонка | 64dp |
| Горизонтальный seekbar / времена | 48 / 18dp |
| Tabs: избранное | 44dp, top 120dp |
| Tabs: список | top 180dp |
| Tabs: карточка | минимум 49dp, радиус 16dp |
| Tabs: close / bottom actions / FAB | 40 / 40 / 56dp |
| Локальный control bar / nav | 64 / 64dp |

## Цвета

| Токен | Значение |
|---|---|
| фон приложения | `#17171A` |
| фон вкладок | `#202020` |
| карточка вкладки | `#2A2A2E` |
| поле URL | `#252528` |
| акцент / прогресс | `#E2104C` |
| основной цвет иконок | `#6C6F7E` |
| иконки Clearview (в т.ч. mode) | `#BFFFFFFF` (белый 75%) |
| disabled-иконка | `#406C6F7E` |
| активная точка вкладки | `#8AB4F8` |
| текст таймкода/rate label | `#00E5FF` (rate label скреббера) |
| прогресс: трек / буфер / маркеры | `#33FFFFFF` / `#66FFFFFF` / `#17171A` |

## Иконки

Иконки не нарисованы заново: пути взяты из `app/src/main/res/drawable` и собраны в `icons.js` как спрайт.

Канонический словарь всех иконок и их источников — `ENTITIES.md`. Кратко:

- `play` / `pause` — `ic_play_arrow_24px` / `ic_pause_24px`;
- `forward` — `ic_forward_10_24px`, **градиент**; `replay` — `ic_replay_10_24px`, **градиенты** дуг;
- `vol` / `voloff` — кастомные `ic_volume_up_24px` (волна) / `ic_volume_off_24px` (таблетка) для `controlBar` и локального плеера;
- `vol_material` / `voloff_material` — `ic_volume_up_material_24px` / `ic_volume_off_material_24px` только для `playPanel`;
- `cover_on/off`, `fullscreen/exit`, `zoom`, `right_side/left_side`, `refresh`, `fav`, `folder`, `extension`, `tab`, `add`, `back`, `dot`, `swipe`, `down`, `download`, `delete` — из соответствующих drawables.

Для шагов **не использовать** doc-only подписи `30`/`10`: у приложения градиентные иконки без цифр. Параметр `steps30` удалён; `forward_30`/`replay_10` удалены из `icons.js`.

Правило: не заменять иконку «похожей» из другого набора. `vol` и `vol_material` — разные сущности. Если меняется `drawable`, обновите `icons.js` и проверьте `kit.html`.

## Компоненты

Функции доступны через `window.UI`:

- `UI.btn({ icon, size, pressed, active, disabled, loading, ... })`
- `UI.favicon(label, size, className)`
- `UI.progress({ progress, buffered, markers, kind, thumb })`
- `UI.verticalProgress({ progress, buffered })`
- `UI.urlBar({ url, favorite, focus, pressed })`
- `UI.navBar({ pin, pinLabel, back, side })`
- `UI.controlBar({ playing, muted, fullscreen, cover, zoom, vertical, zoomActive, rateHold })`
- `UI.fsBar({ playing, cover, side, zoomActive, rateHold })`
- `UI.playPanel({ playing, muted, ratio, quality, timecodes, next, tc, nextLabel, progress, buffered, markers, rateHold, pressed })`
- `UI.scrubber({ progress, interacting, label, side, height, faded })`
- `UI.modeButton({ mode })`
- `UI.tabsScreen({ favorites, tabs, showFav })`
- `UI.extensionsScreen({ installed, enabled, name, version, description })` — экран расширений: каталог, установка, обновление, удаление и включение.
- `UI.localScreen({ playing, muted, cover, progress, buffered, scrub })`
- `UI.mainScreen({ playPanel, url, nav, system })`
- `UI.fullscreenPortrait({ playing, progress, buffered, scrub, mode, muted, cover, pin, pinLabel, zoomActive, rateHold })`
- `UI.fullscreenLandscape({ side, playing, progress, buffered, scrub, mode, muted, cover, pin, pinLabel, zoomActive, rateHold })` — landscape-фулскрин: controlBar + navBar
- `UI.landscapeScreen({ side, pin, pinLabel, videoImage, videoFit })` — обычный landscape (не фулскрин): только вертикальный navBar, без URL и controlBar
- `UI.clearviewScreen({ playing, cover, progress, buffered, markers, faded, side, mode, portrait, pin, pinLabel, zoomActive, rateHold })` — при `portrait: true` боковая колонка не рисуется, restore по центру.

Для экранов с видео доступны `videoImage` (локальный путь, например `assets/yoga-landscape.jpg`), `videoFit: 'contain'` для letterbox и `videoZoom` / `videoPanX` / `videoPanY` для зума и панорамы кадра. Файлы лежат в `assets/`, внешние URL не подключаются.


## Критичные состояния (сверять с Android)

- **Обычный fullscreen:** иконки `controlBar` и `navBar` — `--ui-icon` `#6C6F7E`. Шаги — градиентные `forward`/`replay`; mute — волна/таблетка, не material speaker.
- **Clearview:** иконки `fsControlBar` и кнопки режима — `--ui-icon-clear` `#BFFFFFFF`; точка возврата остаётся `--ui-icon`. В Clearview нет mute и navBar.
- **Clearview, портрет:** боковой колонки нет. Точка возврата — внизу по центру; кнопка режима — внизу сбоку. В ландшафте боковая колонка есть, точка возврата — внизу у соответствующего края.
- **Pin:** показывается только если сайт закреплён. Это отдельное pinned-состояние (`pin: true`), а не часть дефолтного набора. Для обычных fullscreen/landscape-иллюстраций pin не рисуется; в Clearview pin отсутствует и в pinned-состоянии.
- **Кнопка режима:** в обычном fullscreen — у бокового края (32dp, bottom 8dp), не по центру 160dp-скраббера. В Clearview — тот же край с отступом 60dp под боковую колонку.
- **Скраббер:** зона касания веб-фулскрина — 48dp; в локальном плеере `fullTouch` — вся ширина. При стороне слева нижние progress/time меняют отступы на зеркальные (`left: 152px; right: 60px` в Clearview).
- **Режимы:** обычная инерция ограничена 8/8 и использует fast-slow-fast; «Джамп» после 12.57 — инерция без лимита скорости и без профиля, экспонента `0.985445`, финальный seek один. Не описывать Джамп как «без инерции».
- **Zoom:** 1.5× по удержанию кнопки, панорама пальцем; пределы ±18.75% по X и ±25% по Y; отпускание возвращает 1×. В Clearview на скрытых панелях старт уже смещён от стороны панелей.
- **Clearview fade:** после 3 с воспроизведения без действий скраббер, прогресс, кнопка режима и боковая панель (в ландскейпе) уходят в 15%; касание возвращает панели. Это не происходит мгновенно при входе.

### Наборы кнопок по состояниям

Порядок — слева направо для горизонтальных баров и сверху вниз для вертикальных.

| Состояние | Видимые бары | Последовательность |
|---|---|---|
| Портрет, обычный браузер | URL + navBar | nav: сторона, reload, скрыть панели, spacer, back, add, tabs; pin — только в pinned-состоянии |
| Портрет, fullscreen | controlBar + navBar | control: fill, mute, fullscreen, forward, rewind, play; nav: сторона, reload, скрыть панели, spacer, back, add, tabs; pin — только в pinned-состоянии |
| Ландшафт, обычный браузер | только navBar (vertical) | сторона, back, add, tabs, spacer, скрыть панели; **без controlBar, URL и reload**; pin — только в pinned-состоянии |
| Ландшафт, fullscreen | controlBar + navBar (vertical) | control: play, forward, rewind, zoom, fill, fullscreen, mute; nav: сторона, back, add, tabs, spacer, скрыть панели; **без reload и pin в обычном состоянии** |
| Clearview, ландшафт | только fsControlBar | play/pause, forward, rewind, zoom, cover, fullscreen-exit; **без controlBar/navBar** |
| Clearview, портрет | баров нет | только скраббер, прогресс, кнопка режима и restore-точка; боковой колонки нет |

Pin показывается только если сайт закреплён; для обычных иллюстраций используется unpinned-состояние без pin. В обычном landscape нет controlBar; не использовать для него `fullscreenLandscape` — это отдельное состояние `landscapeScreen`. Локальный плеер не смешивать с браузерными барами: у него свои controlBar/navBar и другой порядок.

## Состояния

Состояния задаются опциями функций и примерными фикстурами. Покрыты:

- кнопки: обычная, pressed, active, disabled, loading;
- сердце: outline / filled / pressed;
- пин: есть / нет; последовательность like → favorites → long-press → pinned (`pin-*`);
- навигация: back enabled / disabled, сторона;
- play panel: paused / playing, muted / unmuted, timecodes / no timecodes, Next enabled / disabled, длинное имя главы, pressed-кнопка, rate hold `x2`;
- прогресс: заполнение, буфер, метки таймкодов;
- скреббер: инерция, скачок, взаимодействие, затухание;
- fullscreen: portrait, normal landscape, clearview, clearview portrait, faded, bars left/right;
- вкладки: заполненные, пустые, без избранного;
- локальный плеер: playing / paused, muted, cover;
- экран: main, VK video, fullscreen portrait, fullscreen landscape, clearview, clearview portrait, tabs, extensions, local; tutorial: hero, portrait, clearview, clearview faded, tabs, tabs web, local, extensions installed/available, pan-scan on/off, hand-left, pan-scan clearview, zoom before/after/area/bounds, scrubber progress, control normal/x2, fullscreen jump, play-panel ratio 16:9/4:3/5:4.

Если нужного сочетания нет, не надо рисовать новый PNG вручную: добавьте фикстуру с нужными опциями. Состояния должны собираться из компонентов.

## Как добавить фикстуру

1. Откройте `fixtures.js`.
2. Добавьте объект в `window.UI_KIT_FIXTURES`:

```js
{
  id: 'my-state',
  group: 'Screens',
  title: 'My state',
  width: 384,
  height: 832,
  background: '#000',
  render: () => UI.mainScreen({ playPanel: { playing: true, muted: false } })
}
```

3. Проверьте:

```bash
node render.mjs --fixture my-state --scale 2
```

4. Для нового компонента:
   - размеры/цвета — в `tokens.css` / `ui-kit.css`;
   - иконка — в `icons.js`;
   - функция — в `components.js`;
   - пример состояния — в `fixtures.js`.

## HTML-блоки с описанием

`example.html` показывает, как совмещать текстовые блоки и интерфейс. Для описаний используйте классы `.ui-doc`, `.ui-doc-section`, `.ui-doc-h`, `.ui-doc-p`, `.ui-doc-list`, `.ui-doc-note`, `.ui-doc-figure`, `.ui-doc-caption`, `.ui-doc-chips`.

Компонент вставляется в обычный HTML-контейнер:

```html
<div id="figure"></div>
<script>
  figure.innerHTML = UI.mainScreen({
    playPanel: { playing: true, timecodes: true }
  });
</script>
```

Перед использованием нужны `tokens.css`, `ui-kit.css`, `icons.js` и `components.js`.

## Экспорт

```bash
# один компонент
node render.mjs --fixture play-panel-playing --scale 2

# один экран точно как на устройстве
node render.mjs --fixture screen-vk-playing --scale 2.8125

# группа
node render.mjs --group Screens --scale 2

# всё
node render.mjs --all --scale 2 --out out
```

Имя файла: `<fixture-id>@x<scale>.png`. Дробная точка заменяется на `_`, например `screen-vk-playing@x2_8125.png`.

## Правила

- Только мобильная компоновка, без `@media`.
- 1px = 1dp; экспортный масштаб не должен влиять на вёрстку.
- Не использовать внешние картинки, шрифты и библиотеки.
- Иконки — только из спрайта, собранного из drawables.
- Не заменять компоненты растровыми скриншотами.
- При изменении размеров сначала обновляйте `tokens.css`/таблицу выше, потом компоненты.
- Для точной сверки с устройством используйте `--scale 2.8125` и сравнивайте с исходным скриншотом.

## Перенос в другую ветку

Папка `docs/ui-kit/` самодостаточна: она не зависит от Android-сборки и не импортирует код приложения. Скопируйте её в нужную ветку как есть. Для другой сессии передайте `README.md`, `USAGE.md`, `ENTITIES.md`; для исправления уже собранного туториала — `CORRECTION.md` или `INTRO-CORRECTION.md`.
