# Plllay

[English](README.md) · **Русский**

Plllay полностью переосмысляет то, как вы смотрите видео, предлагая новые способы контроля над процессом. Интерфейс предлагает совершенно новый опыт, исходя из особенностей и специфики мобильных экранов, человеческой анатомии и психологии.

## Layout

### Fullscreen

<p align="center">
  <img src="docs/scrubber-intro/images/fullscreen.png" width="100%" alt="Ландшафтный фулскрин Plllay с открытым видео">
</p>

На современных экранах видео Full HD 16:9 в фулскрине оставляет чёрные полосы по бокам. Мы не оставляем это место пустым: в нём живут элементы управления видео и браузера. Так нужное действие всегда под рукой, а количество тапов заметно сокращается.

### Переключение руки

<p align="center">
  <img src="docs/scrubber-intro/images/hand-left.png" width="100%" alt="Ландшафтный фулскрин Plllay с управлением слева">
</p>

Сторону управления можно переключить под левую руку. Это перманентная настройка: она сохраняется и после перезапуска. Поворот экрана работает даже при заблокированном автоповороте.

### Clear View

<p align="center">
  <img src="docs/scrubber-intro/images/clearview.png" width="100%" alt="Clearview в ландшафтном фулскрине">
</p>

Хочется полностью погрузиться в повествование и забыть про управление? Включите Clearview. Он убирает панели браузера, а управление видео оставляет привычным: оно появляется по касанию и снова скрывается через 3 секунды.

### Pan & Scan

У каждого должен быть выбор, как смотреть видео. Для широкоформатных фильмов вроде Digital IMAX можно обрезать чёрные полосы и отдать контенту весь экран.

<p align="center">
  <img src="docs/scrubber-intro/images/pan-scan-off.png" width="100%" alt="Pan & Scan выключен">
</p>

<p align="center"><em>Pan &amp; Scan выключен</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/pan-scan-on.png" width="100%" alt="Pan & Scan включён">
</p>

<p align="center"><em>Pan &amp; Scan включён</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/pan-scan-clearview.png" width="100%" alt="Clearview с включённым Pan & Scan">
</p>

<p align="center"><em>Clearview с включённым Pan &amp; Scan</em></p>

### Zoom

Zoom — это 1.5× цифровой зум, который включается удержанием кнопки. Зажмите — кадр приближается, ведите палец — смещайте акцент, отпустите — возвращается полный кадр. Это не pinch-зум и не постоянная настройка: зум живёт, пока вы держите кнопку.

Почувствуйте себя режиссёром: приблизьте лицо, деталь или момент, который важно не пропустить. В фулскрине кнопка Zoom — в control bar, в Clearview — в боковой панели. В Clearview с скрытыми панелями зум стартует с противоположной стороны, чтобы пальцу было куда двигаться.

По горизонтали зона перетаскивания при увеличении ограничена специально.

<p align="center">
  <img src="docs/scrubber-intro/images/zoom-before.png" width="100%" alt="До зума">
</p>

<p align="center"><em>До зума</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/zoom-after.png" width="100%" alt="Зум 1.5×: акцент смещён влево">
</p>

<p align="center"><em>Зум 1.5×: акцент смещён влево</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/zoom-area.png" width="100%" alt="Площадь увеличения">
</p>

<p align="center"><em>Площадь увеличения</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/zoom-bounds.png" width="100%" alt="Границы перетаскивания">
</p>

<p align="center"><em>Границы перетаскивания</em></p>

## Управление

### Скраббер и прогресс

<p align="center">
  <img src="docs/scrubber-intro/images/scrubber.png" style="height:300px;width:auto;vertical-align:middle" alt="Скраббер и вертикальный прогрессбар">
  <img src="docs/scrubber-intro/images/fullscreen.png" style="height:300px;width:auto;vertical-align:middle" alt="Тот же скраббер в фулскрине">
</p>

Скраббер — сердце Plllay. Это не полоса внизу, а вертикальная лента у края видео: она показывает не весь фильм, а окно секунд вокруг текущей позиции. Так перемотка остаётся под большим пальцем.

Рядом с ней живёт вертикальный прогрессбар. Скраббер — это лупа времени, а вертикальный прогресс показывает, где вы относительно всего видео. В обычном фулскрине оба видны всегда.

<p align="center">
  <img src="docs/scrubber-intro/images/clearview-faded.png" width="49%" alt="Clearview после 3 секунд без действий: панели гаснут">
</p>

<p align="center"><em>Clearview после 3 секунд без действий.</em></p>

В Clearview скраббер и вертикальный прогресс не видны всегда: через 3 секунды без действий скраббер, прогресс, боковая панель и кнопка режима гаснут до 15%. Касание возвращает панели.

### Два режима

По умолчанию включён режим с просмотром кадров — «Инерция». Во время движения показываются промежуточные кадры, средняя скорость — x6. Такое ограничение связано с вычислительными возможностями мобильных устройств.

Если нужна более длинная перемотка, переключитесь на второй режим — «Джамп». Скраббер двигается быстрее, но без промежуточных кадров. Это удобно для длинных видео.

Кнопка режима — у края видео; в Clearview она сдвинута под боковую панель.

<p align="center">
  <img src="docs/scrubber-intro/images/mode-default.png" width="26%" alt="Скраббер с иконкой режима по умолчанию">
  <img src="docs/scrubber-intro/images/mode-jump.png" width="26%" alt="Скраббер с изменённой иконкой режима">
</p>

<p align="center"><em>Слева — иконка по умолчанию, справа — изменённая.</em></p>

### Вертикальные видео

<p align="center">
  <img src="docs/scrubber-intro/images/portrait.png" width="29%" alt="Вертикальный фулскрин">
  <img src="docs/scrubber-intro/images/clearview-portrait.png" width="29%" alt="Вертикальный Clearview">
</p>

<p align="center"><em>Слева — вертикальный фулскрин, справа — вертикальный Clearview.</em></p>

Скраббер открывает новую эру для вертикальных длинных видео. В портретном фулскрине лента остаётся у края, а управление не требует поворота телефона. Смотреть длинные вертикальные ролики, интервью и лекции и контролировать их становится по-настоящему удобно.

### Кнопки перемотки

<p>Назад <img src="docs/scrubber-intro/images/button-replay.png" width="40" style="vertical-align:middle" alt="Назад"> — −10 секунд. Вперёд <img src="docs/scrubber-intro/images/button-forward.png" width="40" style="vertical-align:middle" alt="Вперёд"> — +30 секунд. Вперёд мы чаще пропускаем кусок, назад — возвращаемся точнее.</p>

<p align="center">
  <img src="docs/scrubber-intro/images/control-normal.png" style="height:300px;width:auto;vertical-align:middle" alt="Скраббер, control bar и вертикальный прогресс в обычном состоянии">
  <img src="docs/scrubber-intro/images/control-x2.png" style="height:300px;width:auto;vertical-align:middle" alt="Скраббер, control bar и вертикальный прогресс в состоянии x2">
</p>

<p align="center"><em>Слева — обычное состояние, справа — x2.</em></p>

### x2

Удержание forward включает x2. Отпустили внутри кнопки — скорость вернулась к 1x. Увели палец за кнопку и отпустили — x2 остаётся. На кнопке play появляется бейдж `x2`.

Сброс — тап по бейджу `x2` или по play. В этот момент play не ставит паузу, а возвращает скорость 1x.

## Play Panel

Play panel — панель управления, которая появляется поверх видео в обычном портрете. Это не отдельный плеер и не привязка к одной площадке: панель — слой, который подключается к сервису.

В фулскрине её сменяют control bar, навигация и скраббер.

<p align="center">
  <img src="docs/scrubber-intro/images/playpanel.png" width="88%" alt="Play panel: mute, ratio, ±15, play, quality, fullscreen, progress, timecode и Next">
</p>

<table>
  <thead>
    <tr><th>Элемент</th><th>Что делает</th></tr>
  </thead>
  <tbody>
    <tr><td>mute</td><td>звук вкл/выкл</td></tr>
    <tr><td>ratio</td><td>16:9 / 4:3 / 5:4</td></tr>
    <tr><td>−15 / +15</td><td>перемотка</td></tr>
    <tr><td>play/pause</td><td>play/pause; при x2 — бейдж <code>x2</code></td></tr>
    <tr><td>quality</td><td>переключение качества</td></tr>
    <tr><td>fullscreen</td><td>вход в фулскрин</td></tr>
    <tr><td>progress</td><td>полоса с метками таймкодов</td></tr>
    <tr><td>elapsed / remaining</td><td>текущее и оставшееся время</td></tr>
    <tr><td>timecode</td><td>текущая глава; тап открывает список</td></tr>
    <tr><td>Next</td><td>переход к следующей главе</td></tr>
  </tbody>
</table>

Все элементы — под задачу. Ничего лишнего.

Сейчас поддерживается ограниченное количество сервисов, но список пополняется. Подход модульный: панель и поведение сервиса можно адаптировать и модифицировать под конкретную площадку.

Такой подход позволяет модифицировать сами сервисы: убирать лишние элементы, переключать пропорции, добавлять таймкоды и свои элементы управления. Панель не привязана к одному сервису.

### Пропорции

Пропорции переключаются прямо из панели: 16:9 → 4:3 → 5:4. Кадр меняется, панель остаётся на месте.

<p align="center">
  <img src="docs/scrubber-intro/images/playpanel-ratio-169.png" width="31%" alt="Play panel, пропорции 16:9">
  <img src="docs/scrubber-intro/images/playpanel-ratio-43.png" width="31%" alt="Play panel, пропорции 4:3">
  <img src="docs/scrubber-intro/images/playpanel-ratio-54.png" width="31%" alt="Play panel, пропорции 5:4">
</p>

<p align="center"><em>Одно видео в 16:9, 4:3 и 5:4.</em></p>


## Локальные файлы

<p align="center">
  <img src="docs/scrubber-intro/images/local.png" width="34%" alt="Локальный плеер">
  <img src="docs/scrubber-intro/images/tabs.png" width="34%" alt="Экран табов с локальным табом">
</p>

<p align="center"><em>Слева — локальный плеер, справа — экран табов с локальным табом.</em></p>

Локальные файлы открываются в том же экране, что и табы: файл становится локальным табом.

В локальном плеере нет ограничения на узкую 48 dp-полосу: лента работает по всей ширине. Скорости выше: вперёд до 15×, назад до 5×; лимиты 15/5 секунд. Перемотка плавная в обе стороны — и вперёд, и назад.

## Табы

<p align="center">
  <img src="docs/scrubber-intro/images/tabs-web.png" width="34%" alt="Экран табов: веб-табы, избранное, локальные файлы и расширения">
  <img src="docs/scrubber-intro/images/tabs.png" width="34%" alt="Экран табов с локальным табом">
</p>

<p align="center"><em>Веб-табы и локальный таб в одном экране.</em></p>

<p align="center">
  <img src="docs/scrubber-intro/images/extensions.png" width="34%" alt="Экран расширений: установленное расширение">
  <img src="docs/scrubber-intro/images/extensions-install.png" width="34%" alt="Экран расширений: доступное расширение">
</p>

<p align="center"><em>Установленное и доступное расширение.</em></p>

Табы — один экран для веба и локальных файлов.

- Сверху — избранные сайты.
- В списке — веб-табы и локальные табы; активный отмечен, крестик закрывает.
- Внизу — локальные файлы и расширения; справа — новая вкладка.
- Локальный фильм открывается как локальный таб в этом же экране.

**Расширения.** Кнопка с иконкой пазла открывает экран расширений.

- Вверху — обновить каталог и обновить все.
- В списке — карточки с названием, версией и описанием.
- Для установленных — обновить, удалить и переключатель включения; для доступных — установить.
- Сейчас в каталоге uBlock Origin; список пополняется.

Экран расширений показывает установленное расширение и доступное к установке. Включённое расширение работает в браузере; выключенное остаётся установленным.

---

**Веб-версия:** [docs/scrubber-intro/index.html](docs/scrubber-intro/index.html)

**Технические детали и сборка:** [github/plllay.ru.md](github/plllay.ru.md)

Проект распространяется по лицензии MIT. См. [LICENSE](LICENSE).
