# Коррекция `docs/scrubber-intro`

Цель — заменить картинки интро на состояния из исправленного UI kit. Текст `README.md` и `index.html` в `docs/scrubber-intro` менять не нужно: он остаётся про Fullscreen, Clear View и Pan & Scan.

Словарь сущностей и иконок — `ENTITIES.md`. Ключевые ошибки текущих изображений:

- в `fullscreen.png` **не должно быть pin**: это unpinned-состояние;
- иконки +30/−10 нарисованы с подписями `30`/`10`; у приложения это **градиентные** pill/circle без цифр;
- mute в `controlBar` нарисован material-динамиком; в баре должен быть **волна/таблетка** из `ic_volume_up/off_24px`;
- у шаговых иконок отсутствует исходный градиент;
- в Clearview шаги должны быть белыми градиентными; mute и pin там отсутствуют.

## Что сделать

### 1. Перегенерировать четыре изображения

```bash
cd docs/ui-kit
node render.mjs --fixture tutorial-hero --scale 2 --out /tmp/intro-fix
node render.mjs --fixture tutorial-clearview --scale 2 --out /tmp/intro-fix
node render.mjs --fixture tutorial-pan-scan-on --scale 2 --out /tmp/intro-fix
node render.mjs --fixture tutorial-pan-scan-off --scale 2 --out /tmp/intro-fix
```

Заменить:

| render | файл |
|---|---|
| `tutorial-hero@x2.png` | `docs/scrubber-intro/images/fullscreen.png` |
| `tutorial-clearview@x2.png` | `docs/scrubber-intro/images/clearview.png` |
| `tutorial-pan-scan-on@x2.png` | `docs/scrubber-intro/images/pan-scan-on.png` |
| `tutorial-pan-scan-off@x2.png` | `docs/scrubber-intro/images/pan-scan-off.png` |

Фикстуры уже содержат:

- pin отсутствует в `tutorial-hero` и pan-scan-состояниях (unpinned);
- реальные иконки `forward`/`replay` с градиентом из `ic_forward_10_24px` / `ic_replay_10_24px`;
- кастомный mute `vol`/`voloff` (волна/таблетка) в control bar;
- material-динамик только в `playPanel`;
- `steps30` удалён.

### 2. Не добавлять лишнее

- Не добавлять pin в `clearview.png`: в Clearview navBar скрыт.
- Не добавлять mute в `clearview.png`: в Clearview `fsBar` состоит из play, forward, rewind, zoom, cover, fullscreen-exit.
- Не рисовать подписи `30`/`10` на иконках.
- Не менять `README.md`/`index.html`: правка касается изображений и точности интерфейса.
- Если нужен отдельный кадр обычного landscape, использовать `screen-landscape`, а не `fullscreenLandscape`.

## Проверка

- [ ] `fullscreen.png`: pin отсутствует;
- [ ] все step-иконки градиентные, без цифр;
- [ ] mute в fullscreen/pan-scan — волна, не speaker;
- [ ] в clearview нет pin и mute;
- [ ] панели и их порядок соответствуют `README.md` → «Наборы кнопок по состояниям»;
- [ ] размеры файлов 1664×768.

## Короткий промпт для соседней сессии

> В `docs/ui-kit` исправлены иконки и компоненты; см. `ENTITIES.md` и `INTRO-CORRECTION.md`. Перегенерируй четыре изображения `docs/scrubber-intro` из `tutorial-hero`, `tutorial-clearview`, `tutorial-pan-scan-on`, `tutorial-pan-scan-off`; не меняй текст. В fullscreen должен быть pin, mute — волна (не speaker), шаги — градиентные иконки без цифр; в Clearview pin и mute отсутствуют.
