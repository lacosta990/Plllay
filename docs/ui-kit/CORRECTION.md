# Коррекция туториала `docs/scrubber`

Это самостоятельная инструкция для соседней сессии/ветки. Цель — привести `docs/scrubber/README.md`, `docs/scrubber/index.html` и картинки в соответствие с фактическим Android-интерфейсом, не меняя Android-код.

Сначала прочитать `docs/ui-kit/README.md` и `docs/ui-kit/USAGE.md`. В `docs/ui-kit` уже исправлены компоненты, от которых зависит текущий туториал:

- `clearviewScreen({ portrait: true })` больше не рисует боковую колонку;
- в Clearview иконки боковой панели и кнопки режима — `#BFFFFFFF` (белые 75%), а не `#6C6F7E`;
- кнопка режима перенесена от центра 160dp-скраббера к боковому краю (в Clearview — с отступом 60dp под боковую колонку);
- точка возврата в портретном Clearview — внизу по центру, в ландскейпе — у нижнего края со стороны ленты;
- добавлен токен `--ui-icon-clear`;
- `controlBar` в вертикальном (ландшафтном) режиме теперь в фактическом порядке приложения: play, forward, rewind, zoom, fill, fullscreen, mute;
- из вертикального `navBar` убран reload (в ландскейпе его нет);
- добавлен `landscapeScreen` — обычный landscape-браузер без controlBar и URL (только вертикальный navBar);
- иконки приведены к исходным drawables: `vol`/`voloff` — кастомные волна/таблетка, `vol_material`/`voloff_material` — material-динамик только для playPanel; `forward`/`replay` получили исходные градиенты; doc-only `forward_30`/`replay_10` и `steps30` удалены;
- pin — только отдельное pinned-состояние (`pin: true`); в обычных fullscreen/landscape-иллюстрациях pin нет.

Полный словарь — `ENTITIES.md`.

## Наборы кнопок и последовательность

Это критично для состояний «landscape», «landscape fullscreen» и «clearview»: сейчас в соседней ветке в них рисуется неверный набор/порядок кнопок.

Порядок указан слева направо для горизонтальных баров и сверху вниз для вертикальных.

### Браузер

| Состояние | Бары | Последовательность |
|---|---|---|
| Портрет, обычный | URL + navBar | nav: сторона, reload, скрыть панели, spacer, back, add, tabs, pin |
| Портрет, fullscreen | controlBar + navBar | control: fill, mute, fullscreen, forward, rewind, play; nav: сторона, reload, скрыть панели, spacer, back, add, tabs, pin |
| **Landscape, обычный** | **только navBar** | сторона, back, add, tabs, spacer, скрыть панели, pin. **Нет controlBar, URL и reload** |
| **Landscape, fullscreen** | controlBar + navBar | control: play, forward, rewind, zoom, fill, fullscreen, mute; nav: сторона, back, add, tabs, spacer, скрыть панели, pin. **Нет reload** |
| **Clearview, landscape** | только fsControlBar | play/pause, forward, rewind, zoom, cover, fullscreen-exit. **Нет controlBar, navBar и mute** |
| **Clearview, portrait** | баров нет | только скраббер, прогресс, кнопка режима и restore-точка; боковой колонки нет |

Pin добавляется последним только в отдельном pinned-состоянии. В обычных fullscreen/landscape-кадрах pin нет; в Clearview pin нет всегда. Для обычного landscape использовать `landscapeScreen`, для landscape fullscreen — `fullscreenLandscape`, для clearview — `clearviewScreen`; не подменять один другим.

Иконки: не рисовать цифры `30`/`10` поверх шаговых иконок. Это градиентные `forward`/`replay` из `ic_forward_10_24px` / `ic_replay_10_24px`. В `controlBar` и локальном плеере mute — волна/таблетка (`ic_volume_up/off_24px`), в `playPanel` — material-динамик. В Clearview mute отсутствует.

### Локальный плеер (не смешивать с браузером)

| Состояние | Бары | Последовательность |
|---|---|---|
| Портрет | controlBar + navBar | control: play, forward, rewind, zoom, cover, mute; nav: сторона, back, add, tabs, local-files, spacer, скрыть панели |
| Landscape | controlBar + navBar, вертикальные | control: play, forward, rewind, zoom, cover, mute; nav: сторона, back, add, tabs, local-files, spacer, скрыть панели |
| Clearview landscape | только local fsControlBar | play/pause, forward, rewind, zoom, cover, mute; **без navBar** |
| Clearview portrait | баров нет | только restore-точка, скраббер и прогресс |

У локального плеера в clearview-баре есть mute и нет кнопки выхода; у браузерного clearview — cover и exit, но нет mute.

## Что исправить в тексте

Правки нужны в обоих файлах: `docs/scrubber/README.md` и `docs/scrubber/index.html`. Текст в них зеркальный, поэтому строку ищем в обоих. HTML-разметку/`<strong>` не ломать.

### 1. Зона касания скраббера

Было:

> Касание работает в узкой полосе 56 dp; остальное видео остаётся кликабельным — случайно поставить паузу сложнее.

Стало:

> Касание работает в узкой полосе 48 dp; остальное видео остаётся кликабельным — случайно поставить паузу сложнее.

Это же число исправить в разделе про локальный плеер: в веб-фулскрине — **48 dp**, в локальном — вся ширина ленты.

### 2. «Инерция / Джамп»

Было:

> - **Инерция** — быстрый флик, лента едет по инерции, финальная перемотка одна.
> - **Джамп** — точный режим: без инерции, маркер следует за пальцем, перемотка на отпускании.

Стало:

> - **Инерция** — обычный флик: лента едет с ограничением скорости 8×/8× и профилем fast-slow-fast, после отпускания — один финальный seek.
> - **Джамп** — без ограничения скорости и без fast-slow-fast профиля: после отпускания лента продолжает катиться по инерции с экспоненциальным затуханием; промежуточные seek не отправляются, финальный — один.

Не возвращать формулировку «Джамп — без инерции». После 12.57 инерция в Джампе есть; убраны именно лимит скорости и профиль, а не сама инерция.

### 3. Положение кнопки режима

Было:

> Режим переключается кнопкой рядом с лентой.

Стало:

> Кнопка режима — внизу сбоку, у края видео. В Clearview она сдвинута на 60 dp под боковую колонку.

Не описывать её как кнопку по центру 160dp-скраббера.

### 4. Clearview: боковая колонка только в ландскейпе

В списке «В нём остаётся»:

Было:

> - боковая колонка управления: play/pause, переходы, zoom, cover, выход из фулскрина;
> - скраббер, вертикальный прогресс и горизонтальный прогресс — на 15% прозрачности;

Стало:

> - боковая колонка управления (только в ландскейпе): play/pause, переходы, zoom, cover, выход из фулскрина;
> - скраббер, вертикальный прогресс, горизонтальный прогресс и боковая панель (в ландскейпе) — после 3 с воспроизведения без действий гаснут до 15%, касание возвращает панели;

Также добавить после списка:

> В портретном Clearview боковой колонки нет. Точка возврата — внизу по центру; кнопка режима — внизу сбоку. Иконки Clearview — белые 75%, в обычном фулскрине — серые `#6C6F7E`.

В разделе «Вертикальный фулскрин» описание `портретный Clearview` заменить на:

> **портретный Clearview**: тот же вертикальный кадр, но без боковой колонки; остаются скраббер, прогресс, кнопка режима и точка возврата по центру.

### 5. Лимиты в локальном плеере

Было:

> Для сравнения: в веб-фулскрине — 56 dp, режимы «Инерция / Джамп» и лимиты по умолчанию 8/8.

Стало:

> Для сравнения: в веб-фулскрине — 48 dp и лимиты обычной инерции 8/8; в Джампе лимита скорости нет. В локальном плеере — вся ширина ленты и лимиты 15/5.

### 6. Подпись под картинкой Clearview

Было:

> Показаны элементы Clearview; в самом режиме скраббер и прогрессы приглушены до 15%.

Стало:

> Показан Clearview в ландскейпе; иконки боковой панели белые (75%). После 3 с воспроизведения без действий скраббер, прогресс, боковая панель и кнопка режима гаснут до 15%; касание возвращает панели. В портрете боковой колонки нет, точка возврата — внизу по центру.

### 7. Финальный шаг по инерции

В bullet про перетаскивание можно уточнить:

> Тяните палец вверх или вниз: маркер идёт за ним. После отпускания в режиме «Инерция» или «Джамп» лента может докатиться по инерции, но финальный seek отправляется один раз.

## Какие картинки перегенерировать

Не рисовать PNG руками. Использовать исправленные компоненты:

```bash
cd docs/ui-kit
node render.mjs --fixture tutorial-hero --scale 2 --out /tmp/tutorial-fix
node render.mjs --fixture tutorial-portrait --scale 2 --out /tmp/tutorial-fix
node render.mjs --fixture tutorial-clearview --scale 2 --out /tmp/tutorial-fix
node render.mjs --fixture tutorial-clearview-portrait --scale 2 --out /tmp/tutorial-fix
node render.mjs --fixture tutorial-local --scale 2 --out /tmp/tutorial-fix
node render.mjs --fixture tutorial-tabs --scale 2 --out /tmp/tutorial-fix
```

Затем заменить в `docs/scrubber/images/`:

| render | файл |
|---|---|
| `tutorial-hero@x2.png` | `hero.png` |
| `tutorial-portrait@x2.png` | `portrait.png` |
| `tutorial-clearview@x2.png` | `clearview.png` |
| `tutorial-clearview-portrait@x2.png` | `clearview-portrait.png` |
| `tutorial-local@x2.png` | `local.png` |
| `tutorial-tabs@x2.png` | `tabs.png` |

Что должно измениться на картинках:

- `clearview.png`: иконки боковой панели белые (75%), кнопка режима внизу сбоку с отступом, restore dot у нижнего края;
- `clearview-portrait.png`: боковой колонки нет; restore dot внизу по центру; кнопка режима внизу сбоку;
- `portrait.png` и `hero.png`: кнопка режима внизу у бокового края, а не у левого края 160dp-скраббера;
- `hero.png`: последовательность controlBar — play, forward, rewind, zoom, fill, fullscreen, mute; navBar — сторона, back, add, tabs, скрыть панели, pin (без reload);
- `hero.png`/pan-scan: pin отсутствует; mute — волна; шаги — градиентные pill/circle без цифр;
- `clearview.png`: шаги — градиентные, белые; mute нет, pin нет;
- `local.png`, `tabs.png` перегенерировать для единообразия; визуальных изменений быть не должно.

Если в ветке есть отдельная карточка «landscape» (не fullscreen) — это новое состояние `screen-landscape`, а не `fullscreenLandscape`:

```bash
node render.mjs --fixture screen-landscape --scale 2 --out /tmp/tutorial-fix
```

`playpanel.png`, `x2.png`, `scrubber.png` не перегенерировать: их разметка и цвета в этой правке не менялись.

## Проверка

```bash
cd docs/ui-kit
node render.mjs --list
node render.mjs --fixture tutorial-clearview-portrait --scale 2 --out /tmp/check
```

Чек-лист:

- [ ] в Clearview портрете нет боковой колонки;
- [ ] restore dot в портретном Clearview по центру;
- [ ] в Clearview иконки белые 75%, в обычном fullscreen — `#6C6F7E`;
- [ ] кнопка режима не находится в центре 160dp-скраббера;
- [ ] в обычном landscape только navBar; controlBar отсутствует;
- [ ] в landscape fullscreen controlBar: play, forward, rewind, zoom, fill, fullscreen, mute; navBar без reload;
- [ ] в Clearview landscape только fsControlBar: play, forward, rewind, zoom, cover, exit; navBar/controlBar отсутствуют;
- [ ] в Clearview portrait баров нет; боковой колонки нет;
- [ ] в fullscreen/landscape-иллюстрациях pin отсутствует;
- [ ] mute в controlBar — волна/таблетка, в playPanel — speaker; в Clearview mute нет;
- [ ] шаги — градиентные forward/replay без цифр 30/10;
- [ ] везде про зону касания написано 48 dp, а не 56;
- [ ] Джамп описан как режим с инерцией без лимита скорости, а не как режим без инерции;
- [ ] README.md и index.html содержат одинаковые исправления;
- [ ] Android-код не менялся.

## Ориентиры в Android-коде

- `ScrubberView.kt`: `inTapeStrip` — 48 dp; `instantMode`; после 12.57 инерция в Джампе не ограничена по скорости.
- `MainFragment.kt`: `applyOverlayLayout` — кнопка режима внизу сбоку, в Clearview offset 60 dp, restore в портрете `BOTTOM | CENTER_HORIZONTAL`; `applyControlTint` — `0xBFFFFFFF` в Clearview.
- `LocalPlayerFragment.kt`: `fullTouch = true`, лимиты 15/5.

## Короткий промпт для соседней сессии

> В `docs/ui-kit` уже исправлены компоненты Clearview и скраббера. Прочитай `docs/ui-kit/README.md`, `USAGE.md` и `CORRECTION.md`. Исправь `docs/scrubber/README.md` и `docs/scrubber/index.html` по разделу «Что исправить в тексте», приведи наборы и порядок кнопок к разделу «Наборы кнопок и последовательность», перегенерируй указанные картинки из `tutorial-*` фикстур и пройди чек-лист. Android-код не меняй.
