# Сущности интерфейса и иконки

Этот файл — словарь для сборки картинок и инструкций. Источник истины — Android-разметка и `app/src/main/res/drawable/*`; UI kit только повторяет их.

## Бары и оверлеи

| Сущность | Где есть | Что это |
|---|---|---|
| `urlBar` | Портрет, обычный браузер | адресная строка + сердце |
| `navBar` | Браузер: портрет, landscape, fullscreen; локальный плеер | навигация браузера/плеера |
| `controlBar` | Браузер только в fullscreen; локальный плеер | play/pause, ±30/10, zoom, cover, fullscreen, mute |
| `playPanel` | VK-видео в портрете, не в fullscreen | отдельная панель: mute, ratio, ±15, play, quality, fullscreen, прогресс, timecode |
| `fsBar` / `fsControlBar` | Clearview в ландскейпе | боковая панель управления видео |
| `localControlBar` | Локальный плеер | свой control bar (без fullscreen-кнопки) |
| `localNavBar` | Локальный плеер | своя навигация, есть local-files и pin нет |
| `localFsBar` | Локальный Clearview в ландскейпе | play, ±30/10, zoom, cover, mute |
| `scrubber` | Fullscreen / Clearview / локальный | вертикальная лента времени |
| `modeButton` | Fullscreen / Clearview / локальный | переключение инерции и Джампа |
| `verticalProgress` | Fullscreen / Clearview | тонкая полоса общего прогресса |
| `seekBar` | Fullscreen / Clearview / локальный | горизонтальный прогресс с метками |
| `barsRestoreButton` | Clearview | точка возврата панелей |
| `pinButton` | `navBar` браузера | favicon закреплённого сайта; **не вектор**, а картинка сайта; условная кнопка |

## Наборы баров

Полная матрица по состояниям — в `README.md`, раздел «Наборы кнопок по состояниям». Коротко:

- **Обычный landscape** — только `navBar`; `controlBar` и `urlBar` отсутствуют.
- **Landscape fullscreen** — `controlBar` + `navBar`; `urlBar` отсутствует.
- **Clearview landscape** — только `fsBar`; `controlBar` и `navBar` отсутствуют.
- **Clearview portrait** — баров нет; только scrubber, progress, mode и restore.
- **Портрет, обычный** — `urlBar` + `navBar`; `controlBar` отсутствует.
- **Портрет, fullscreen** — `controlBar` + `navBar`; `urlBar` отсутствует.

Порядок в вертикальных барах — сверху вниз:

- landscape fullscreen control: `play/pause → forward → rewind → zoom → fill → fullscreen → mute`
- landscape fullscreen nav: `side → back → add → tabs → spacer → bars-toggle`; pin только отдельно в pinned-состоянии
- clearview fsBar: `play/pause → forward → rewind → zoom → cover → fullscreen-exit`

Порядок в горизонтальных барах — слева направо: см. README.

## Иконки

`vol`/`voloff` и `vol_material`/`voloff_material` — не взаимозаменяемые пары. В одном приложении они разные.

| Роль | UI key | Источник | Цвет | Состояние |
|---|---|---|---|---|
| play/pause | `play`, `pause` | `ic_play_arrow_24px`, `ic_pause_24px` | текущий tint | playing → pause, paused → play |
| +30 | `forward` | `ic_forward_10_24px` | текущий tint; **градиент** 100% → 30% | статичный |
| −10 | `replay` | `ic_replay_10_24px` | текущий tint; **градиенты** дуг 100→60% и 60→0% | статичный |
| mute в `controlBar`/локальном | `vol`, `voloff` | `ic_volume_up_24px` (волна), `ic_volume_off_24px` (таблетка) | текущий tint | muted → `voloff`, иначе `vol` |
| mute в `playPanel` | `vol_material`, `voloff_material` | `ic_volume_up_material_24px`, `ic_volume_off_material_24px` | текущий tint | muted → off; **не** заменять на волну |
| cover/fill | `cover_on`, `cover_off` | `ic_cover_on_24px`, `ic_cover_off_24px` | текущий tint | state |
| fullscreen | `fullscreen`, `fullscreen_exit` | `ic_fullscreen_24px`, `ic_fullscreen_exit_24px` | текущий tint | fullscreen → exit |
| zoom | `zoom` | `ic_zoom_24px` | текущий tint | статичный |
| сторона | `right_side`, `left_side` | `ic_right_side_24px`, `ic_left_side_24px` | текущий tint | сторона скраббера |
| reload | `refresh` | `ic_refresh_24px` | текущий tint | только портрет |
| скрыть панели | `dot` | `ic_dot_white_24px` | текущий tint | статичный |
| back/add/tabs | `back`, `add`, `tab` | соответствующие `ic_*` | текущий tint | статичные |
| режим | `swipe`, `down` | `ic_swipe_vertical_24px`, `ic_keyboard_double_arrow_down_24px` | текущий tint | inertia → swipe, jump → down |
| restore | `dot` (black) | `ic_dot_white_24px` | `icon_tint` | только Clearview |
| pin | — | favicon сайта | цвет favicon | **только в pinned-состоянии; в обычных иллюстрациях отсутствует** |

Пин — это не вектор и не буква `VK`. Это условная кнопка: по умолчанию в иллюстрациях её нет; отдельно показывается только pinned-состояние с favicon закреплённого сайта.

## Цвета

| Контекст | Цвет |
|---|---|
| обычный fullscreen, `controlBar`/`navBar` | `#6C6F7E` (`icon_tint`) |
| disabled | `#406C6F7E` |
| Clearview `fsBar` и mode button | `#BFFFFFFF` (белый 75%) |
| локальный fullscreen `fsBar` | `#FFFFFF` |
| playPanel | `#6C6F7E` |
| progress fill | `#E2104C` |

Градиент шаговых иконок использует `currentColor` и прозрачность, чтобы в Clearview он становился белым, а в обычном fullscreen — серым. Не заменять его плоской заливкой и не добавлять числа `30`/`10` поверх иконок.

## Обязательные правила для иллюстраций

1. По умолчанию pin не показывать. Для отдельного pinned-состояния — `pin: true`; в Clearview navBar скрыт, поэтому pin нет даже в pinned-состоянии.
2. Не использовать `steps30` и doc-only `forward_30`/`replay_10`; реальные иконки — градиентные `forward`/`replay` без цифр.
3. В `controlBar` и локальном плеере mute — волна/таблетка; в playPanel — material speaker. Не путать.
4. В Clearview нет mute и нет navBar.
5. В обычном landscape нет controlBar и URL.
6. Иконки не заменять похожими из Material: `play`, `pause`, `zoom`, `cover`, `fullscreen`, `volume` — из исходных drawables.

## Связанные файлы

- `README.md` — устройство UI kit, размеры, статусы и матрица баров.
- `USAGE.md` — как передать kit в другую сессию.
- `CORRECTION.md` — правка старого туториала `docs/scrubber`.
- `INTRO-CORRECTION.md` — правка `docs/scrubber-intro`.
- `fixtures.js` — готовые состояния для рендера.
