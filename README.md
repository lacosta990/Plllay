# Plllay

**English** · [Русский](README.ru.md)

Plllay completely reimagines how you watch video, offering new ways to control the process. Its interface is built around modern mobile screens, human anatomy and psychology.

## Layout

### Fullscreen

<p align="center">
  <img src="docs/scrubber-intro-en/images/fullscreen.png" width="100%" alt="Plllay landscape fullscreen with a video playing">
</p>

On modern screens, Full HD 16:9 video in fullscreen leaves black bars on the sides. We do not leave that space empty: video and browser controls live there. The action you need is always within reach, and the number of taps drops noticeably.

### Switching hands

<p align="center">
  <img src="docs/scrubber-intro-en/images/hand-left.png" width="100%" alt="Plllay landscape fullscreen with controls on the left">
</p>

The controls can be switched to the left hand. This is a permanent setting: it survives a restart. Screen rotation works even when auto-rotate is locked.

### Clear View

<p align="center">
  <img src="docs/scrubber-intro-en/images/clearview.png" width="100%" alt="Clearview in landscape fullscreen">
</p>

Want to immerse yourself in the story and forget about controls? Turn on Clearview. It hides browser panels while video controls stay familiar: they appear on tap and disappear again after 3 seconds.

### Pan & Scan

Everyone should be able to choose how they watch. For widescreen films like Digital IMAX, the black bars can be cropped and the content can fill the screen.

<p align="center">
  <img src="docs/scrubber-intro-en/images/pan-scan-off.png" width="100%" alt="Pan & Scan off">
</p>

<p align="center"><em>Pan &amp; Scan off</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/pan-scan-on.png" width="100%" alt="Pan & Scan on">
</p>

<p align="center"><em>Pan &amp; Scan on</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/pan-scan-clearview.png" width="100%" alt="Clearview with Pan & Scan on">
</p>

<p align="center"><em>Clearview with Pan &amp; Scan on</em></p>

### Zoom

Zoom is a 1.5× digital zoom that activates while you hold the button. Hold — the frame zooms in; drag — move the focus; release — the full frame returns. It is not pinch-to-zoom and not a permanent setting: zoom exists while you hold the button.

Feel like a director: zoom in on a face, a detail, or a moment you do not want to miss. In fullscreen, Zoom is in the control bar; in Clearview, it is in the side panel. In Clearview with hidden panels, zoom starts from the opposite side so your finger has room to move.

Horizontally, the panning area at zoom is intentionally limited.

<p align="center">
  <img src="docs/scrubber-intro-en/images/zoom-before.png" width="100%" alt="Before zoom">
</p>

<p align="center"><em>Before zoom</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/zoom-after.png" width="100%" alt="Zoom 1.5×: focus shifted left">
</p>

<p align="center"><em>Zoom 1.5×: focus shifted left</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/zoom-area.png" width="100%" alt="Magnification area">
</p>

<p align="center"><em>Magnification area</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/zoom-bounds.png" width="100%" alt="Drag boundaries">
</p>

<p align="center"><em>Drag boundaries</em></p>

## Controls

### Scrubber and progress

<p align="center">
  <img src="docs/scrubber-intro-en/images/scrubber.png" style="height:300px;width:auto;vertical-align:middle" alt="Scrubber and vertical progress bar">
  <img src="docs/scrubber-intro-en/images/fullscreen.png" style="height:300px;width:auto;vertical-align:middle" alt="The same scrubber in fullscreen">
</p>

The scrubber is Plllay's heart. It is not a bar at the bottom but a vertical tape at the edge of the video: it shows not the whole film but a window of seconds around the current position. Playback control stays under your thumb.

The vertical progress bar lives next to it. The scrubber is a time magnifier; the vertical progress shows where you are in the whole video. In normal fullscreen both are always visible.

<p align="center">
  <img src="docs/scrubber-intro-en/images/clearview-faded.png" width="49%" alt="Clearview after 3 seconds without interaction: panels dim">
</p>

<p align="center"><em>Clearview after 3 seconds without interaction.</em></p>

In Clearview the scrubber and vertical progress are not always visible: after 3 seconds without interaction, the scrubber, progress, side panel and mode button dim to 15%. A tap brings the panels back.

### Two modes

By default, playback uses the frame-preview mode — Inertia. Intermediate frames are shown while you move; average speed is x6. This limit is due to the computational power of mobile devices.

For longer scrubbing, switch to the second mode — Jump. The scrubber moves faster, but without intermediate frames. This is convenient for long videos.

The mode button sits at the video edge; in Clearview it shifts under the side panel.

<p align="center">
  <img src="docs/scrubber-intro-en/images/mode-default.png" width="26%" alt="Scrubber with the default mode icon">
  <img src="docs/scrubber-intro-en/images/mode-jump.png" width="26%" alt="Scrubber with the changed mode icon">
</p>

<p align="center"><em>Left: default icon. Right: changed icon.</em></p>

### Vertical video

<p align="center">
  <img src="docs/scrubber-intro-en/images/portrait.png" width="29%" alt="Portrait fullscreen">
  <img src="docs/scrubber-intro-en/images/clearview-portrait.png" width="29%" alt="Portrait Clearview">
</p>

<p align="center"><em>Left: portrait fullscreen. Right: portrait Clearview.</em></p>

The scrubber opens a new era for long vertical videos. In portrait fullscreen the tape stays at the edge, and control does not require rotating the phone. Long vertical clips, interviews and lectures become genuinely comfortable to watch and control.

### Rewind buttons

<p>Back <img src="docs/scrubber-intro-en/images/button-replay.png" width="40" style="vertical-align:middle" alt="Back"> — −10 seconds. Forward <img src="docs/scrubber-intro-en/images/button-forward.png" width="40" style="vertical-align:middle" alt="Forward"> — +30 seconds. We more often skip a chunk forward and go back a little.</p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/control-normal.png" style="height:300px;width:auto;vertical-align:middle" alt="Scrubber, control bar and vertical progress in the normal state">
  <img src="docs/scrubber-intro-en/images/control-x2.png" style="height:300px;width:auto;vertical-align:middle" alt="Scrubber, control bar and vertical progress in the x2 state">
</p>

<p align="center"><em>Left: normal state. Right: x2.</em></p>

### x2

Holding forward enables x2. Release inside the button — speed returns to 1x. Move your finger outside the button and release — x2 stays on. The play button shows an `x2` badge.

Reset: tap the `x2` badge or play. In that moment play does not pause; it returns playback to 1x.

## Play Panel

Play panel is a control panel that appears over the video in normal portrait. It is not a separate player and not tied to one platform: the panel is a layer connected to a service.

In fullscreen it is replaced by the control bar, navigation and scrubber.

<p align="center">
  <img src="docs/scrubber-intro-en/images/playpanel.png" width="88%" alt="Play panel: mute, ratio, ±15, play, quality, fullscreen, progress, timecode and Next">
</p>

<table>
  <thead>
    <tr><th>Element</th><th>What it does</th></tr>
  </thead>
  <tbody>
    <tr><td>mute</td><td>sound on/off</td></tr>
    <tr><td>ratio</td><td>16:9 / 4:3 / 5:4</td></tr>
    <tr><td>−15 / +15</td><td>rewind and forward</td></tr>
    <tr><td>play/pause</td><td>play/pause; with x2 — an <code>x2</code> badge</td></tr>
    <tr><td>quality</td><td>quality switch</td></tr>
    <tr><td>fullscreen</td><td>enter fullscreen</td></tr>
    <tr><td>progress</td><td>bar with timecode markers</td></tr>
    <tr><td>elapsed / remaining</td><td>current and remaining time</td></tr>
    <tr><td>timecode</td><td>current chapter; tap opens the list</td></tr>
    <tr><td>Next</td><td>go to the next chapter</td></tr>
  </tbody>
</table>

All elements serve a purpose. Nothing extra.

Currently a limited number of services are supported, but the list is growing. The approach is modular: the panel and the service behaviour can be adapted and modified for a specific platform.

This approach makes it possible to modify the services themselves: remove extra elements, switch aspect ratios, add timecodes and custom controls. The panel is not tied to one service.

### Aspect ratios

Aspect ratios switch directly from the panel: 16:9 → 4:3 → 5:4. The frame changes; the panel stays in place.

<p align="center">
  <img src="docs/scrubber-intro-en/images/playpanel-ratio-169.png" width="31%" alt="Play panel, 16:9 aspect ratio">
  <img src="docs/scrubber-intro-en/images/playpanel-ratio-43.png" width="31%" alt="Play panel, 4:3 aspect ratio">
  <img src="docs/scrubber-intro-en/images/playpanel-ratio-54.png" width="31%" alt="Play panel, 5:4 aspect ratio">
</p>

<p align="center"><em>One video at 16:9, 4:3 and 5:4.</em></p>

## Local files

<p align="center">
  <img src="docs/scrubber-intro-en/images/local.png" width="34%" alt="Local player">
  <img src="docs/scrubber-intro-en/images/tabs.png" width="34%" alt="Tabs screen with a local tab">
</p>

<p align="center"><em>Left: local player. Right: tabs screen with a local tab.</em></p>

Local files open in the same screen as tabs: a file becomes a local tab.

The local player has no narrow 48 dp touch strip: the tape works across the full width. Speeds are higher: up to 15× forward and 5× backward; limits are 15/5 seconds. Scrubbing is smooth in both directions — forward and backward.

## Tabs

<p align="center">
  <img src="docs/scrubber-intro-en/images/tabs-web.png" width="34%" alt="Tabs screen: web tabs, favorites, local files and extensions">
  <img src="docs/scrubber-intro-en/images/tabs.png" width="34%" alt="Tabs screen with a local tab">
</p>

<p align="center"><em>Web tabs and a local tab in one screen.</em></p>

<p align="center">
  <img src="docs/scrubber-intro-en/images/extensions.png" width="34%" alt="Extensions screen: an installed extension">
  <img src="docs/scrubber-intro-en/images/extensions-install.png" width="34%" alt="Extensions screen: an available extension">
</p>

<p align="center"><em>Installed and available extension.</em></p>

Tabs are one screen for the web and local files.

## PS1 games

The tabs screen has a gamepad button next to local files. It opens the PS1 library. Tap + to add a
PlayStation disc image: `.chd`/`.iso`, or `.cue` together with its `.bin` files. A single
`.bin`/`.img` is wrapped in a generated cue sheet automatically. Library entries keep their SAF
permissions, can be launched with a tap, and can be removed from the trash button (or by long
press). Long-press the gamepad button in the tabs screen to import an optional PS1 BIOS file.

The game runs in a separate landscape player using the native libretro frontend (PCSX-ReARMed by
default; Beetle PSX HW for texture correction and 3x/4x resolution). The
on-screen controller is built with RetroTouch: D-pad, △○×□, L1/R1, L2/R2, Start/Select, with a
PS1 profile, per-game layout storage and a built-in layout editor (the sliders button at the top
right). The core is driven by a native JNI frontend: frames are drawn by an EGL/GLES2 renderer
into a SurfaceView and audio goes through AAudio; no Java bitmap/canvas or JNA bridge is in the
hot path. The default build packages arm64-v8a; a legacy 32-bit build can be made with
`-PtargetAbi=armeabi-v7a`.

The library's gear button and the in-game Settings entry open PS1 settings: 1x/2x/3x/4x upscale
resolution, aspect ratio, Linear/Nearest upscale filter, dithering, auto frameskip, FPS overlay,
auto-save, fast boot and BIOS import. Changes are stored locally and applied on the next game start.
1x/2x use PCSX-ReARMed unless PGXP is enabled; 3x/4x and PGXP use Beetle PSX HW.

**Fast boot.** Enabled by default. It skips the PS1 boot animation (the 3D cube) and the
memory-card check. It can be disabled in PS1 settings if a game needs the original boot sequence.

**Texture correction.** The "Perspective-correct textures (PGXP)" switch switches the emulator from
PCSX-ReARMed to Beetle PSX HW (GLES3 hardware renderer with Lightrec CPU dynarec) and enables PGXP
perspective-correct texturing. This removes the PS1's affine texture warping. The setting is opt-in
and applies on the next game start; saves are kept per core. On the test device Need for Speed:
High Stakes runs around 50-60 fps with PGXP (1x or 2x), while PCSX-ReARMed remains at 60 fps.
Higher internal resolutions cost more. The bundled Beetle core is arm64 only.

The in-game menu button is available immediately, including while the game is copying/booting.
The menu has Resume, Load states, Save states, Settings and Exit game. Load states can be chosen
while the base game is still starting and are applied as soon as the core is ready; Save states
become available when the game is running. Save states are stored per game: an automatic slot and
five manual slots. Each slot can be saved, loaded or deleted. Auto-save is configured in PS1
settings (it can be turned off or set to 1/3/5/10 minutes) and also writes when a game exits.
Settings opened from a running game apply on the next game start. The PS1 settings, load/save
screens and dialogs use the dark app palette. Removing a library entry removes its save states.

The app does not bundle ROMs or BIOS files. Debug builds log the game lifecycle, core loading,
resolution changes, settings, save states and input events under the `Sollor` logcat tag.

- Favorites sit at the top.
- The list contains web tabs and local tabs; the active one is marked, the cross closes a tab.
- At the bottom are local files and extensions; a new tab button sits on the right.
- A local film opens as a local tab in the same screen.

**Extensions.** The puzzle-piece button opens the extensions screen.

- At the top are refresh catalog and update all.
- The list contains cards with a name, version and description.
- Installed extensions can be updated, deleted and toggled; available extensions can be installed.
- The catalog currently contains uBlock Origin; the list is growing.

The extensions screen shows an installed extension and an available one. An enabled extension works in the browser; a disabled one stays installed.

---

**Web version:** [docs/scrubber-intro-en/index.html](docs/scrubber-intro-en/index.html)

**Technical details and build instructions:** [github/plllay.md](github/plllay.md)

Released under the MIT License. See [LICENSE](LICENSE).
