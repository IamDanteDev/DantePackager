# Switch controller mapping

[← Back to README](../README.md)

Dante Packager maps the Nintendo Switch controller to Scratch keys so homebrew
games built from Scratch projects are playable without the Gamepad extension.
The mapping is edited in the website with an on-screen controller editor
(WASD and Retro presets, fully customizable) and travels inside the bundle as
`project.sb3.json`.

## Key difference vs Xbox / PC layouts

- **A and B are swapped compared to Xbox controllers.** On a Switch controller,
  **A** is on the right (accept/confirm) and **B** is at the bottom
  (back/jump) — the opposite of Xbox pads. If you map controls for PC or your
  own project, keep in mind that Switch games jump with **B** and confirm with
  **A**.
- The presets in Dante Packager already follow the Switch convention: in the
  WASD preset, `A` maps to `e` (accept) and `B` maps to `space` (jump/cancel).

## Emulators (Eden, Ryujinx, Sudachi)

The NRO reads the controller through the standard SDL2/hid layer, so whatever
you configure in the emulator is what reaches the mapper. Emulator profiles
usually assign A to X or C, B to Z, and movement to the arrow keys or WASD by
default; you can change this easily in **Settings → Controls**. No Dante
Packager configuration is needed for this.

## The Scratch key set

Scratch only understands a fixed set of keys for the "key pressed" block:

- Letters `a`–`z`
- Digits `0`–`9`
- `up arrow`, `down arrow`, `left arrow`, `right arrow`
- `space` and `enter`

Keys like `Esc`, `Shift`, `Ctrl`, `Backspace`, `Tab` or function keys do not
exist in Scratch and cannot be mapped. Buttons that would need them (for
example `−`/Select or Home on the controller) are left unmapped or bound to a
valid key instead.

## How the mapping reaches the console

1. The web app generates `project.sb3.json` from the editor state
   (`src/packager/switch-controls.js`).
2. The `.switch.zip` bundle carries it next to `project.sb3`.
3. `tools/switch/build-nro.js` patches ScratchEverywhere 1.3 so embedded
   projects also load the controls file (upstream only did this for projects
   opened from the main menu), then embeds it into the NRO romfs.
4. At boot, ScratchEverywhere reads `romfs:/project.sb3.json`, applies the
   mapping, and auto-starts the project (green flag) with no menu or loading
   screen.

## Runtime quirk: swapped trigger names

ScratchEverywhere reports the physical triggers with swapped names: the **left
trigger (ZL)** arrives as `RT` and the **right trigger (ZR)** as `LT`. The
generator in `switch-controls.js` encodes this (`SE_BUTTON_NAMES`), so the
editor can use plain ZL/ZR while the file contains the names the runtime
expects. Shoulder buttons are named `shoulderL` / `shoulderR`.
