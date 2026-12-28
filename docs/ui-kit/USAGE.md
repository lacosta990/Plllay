# Как использовать UI kit в другой сессии

Скопируйте этот промпт в новую сессию (или пришлите агенту):

> В репозитории есть `docs/ui-kit/`. Прочитай `docs/ui-kit/README.md` и `USAGE.md`. Не меняй Android-код и не перерисовывай готовые экраны вручную: используй компоненты из `components.js`, фикстуры из `fixtures.js` и рендер `render.mjs`. Нужно собрать состояние: `<описание состояния>`. Проверь его в `kit.html`/через `render.html?fixture=…`, отрендери PNG в `<scale>`x, размеры — в dp, без `@media` и без внешних ассетов.

Для исправления уже собранного туториала `docs/scrubber` см. `CORRECTION.md`, для `docs/scrubber-intro` — `INTRO-CORRECTION.md`. Словарь сущностей и иконок — `ENTITIES.md`.

## Типовые задачи

### Сделать новый экран

1. Соберите его из `window.UI`: `mainScreen`, `playPanel`, `controlBar`, `tabsScreen`, `extensionsScreen`, `localScreen`, `clearviewScreen`.
2. Добавьте объект в `fixtures.js` с `width`, `height`, `background`, `render`.
3. Проверьте:

```bash
cd docs/ui-kit
node render.mjs --fixture my-screen --scale 2
```

### Сделать состояние существующего элемента

Используйте опции функции, а не копирование разметки:

- play panel: `playing`, `muted`, `timecodes`, `next`, `tc`, `nextLabel`, `progress`, `buffered`, `markers`, `rateHold`, `pressed`;
- URL bar: `url`, `favorite`, `focus`, `pressed`;
- навигация: `pin`, `pinLabel`, `back`, `side`;
- control bar: `playing`, `muted`, `fullscreen`, `cover`, `zoom`, `vertical`;
- clearview: `faded`, `side`, `mode`, `cover`, `portrait`. В `portrait` боковая колонка отсутствует; иконки Clearview белые 75%, обычные — `#6C6F7E`; кнопка режима внизу сбоку, restore в портрете по центру;
- local player: `playing`, `muted`, `cover`, `progress`, `buffered`, `scrub`;
- вкладки: `favorites`, `tabs`, `showFav`;
- скраббер: touch 48dp в вебе, в локальном — вся ширина; «Джамп» без лимита скорости, но с инерцией/экспонентой;
- экран: `videoImage` (локальный путь из `assets/`), `videoFit: 'contain'` для letterbox;
- pin: `pin: true, pinLabel: 'VK'` для pinned fullscreen/landscape; без pin — не показывать;
- иконки: источник и правила — в `ENTITIES.md`; не подменять шаги цифрами и mute из `controlBar` на material-динамик.
- landscape: только `landscapeScreen` (обычный landscape, navBar-only; `side: 'left'` зеркалит), `fullscreenLandscape` (controlBar + navBar), `clearviewScreen` (fsBar-only). Порядок кнопок — в `README.md`, раздел «Наборы кнопок по состояниям».

### Сделать картинку для README

```bash
node render.mjs --fixture screen-vk-playing --scale 2.8125
```

Получится 1080×2340, как скриншот устройства. Для README можно 2× или 3×.

### Сделать HTML-блок с описанием

Возьмите `example.html` как основу. Текстовые блоки — `.ui-doc-*`, интерфейс — через `UI.*`. Не забудьте подключить `tokens.css`, `ui-kit.css`, `icons.js`, `components.js`.

## Что нельзя делать

- Не задавать размеры в пикселях скриншота (1080/2340).
- Не добавлять `@media`.
- Не использовать внешние картинки/шрифты.
- Не менять иконки на случайные.
- Не делать отдельный PNG под каждое состояние, если его можно собрать опциями.
