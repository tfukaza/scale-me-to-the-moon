# Game controls

The root layout loads 98.css through `lunar.css`. `controls.css` applies the game font, black primary, compact desktop sizing and larger touch targets. Use the shared components from `$lib/ui` for game interfaces.

- Use `GameWindow` for a dialog with focus and dismissal handling. A persistent HUD window uses `window desktop-panel desktop-window` with a `title-bar game-titlebar`. Pair `window` with `desktop-frame` for an edge without inner padding.
- Every window has a Windows 98 title bar with a title and a × button, and moves by that bar. Use `GameWindow` for a dialog and `kit/Window` for a non-modal window. A window whose root must keep its own scoped class puts `kit/TitleBar` first inside it and adds `{@attach dragWindow({ key })}` from `kit/drag-window` to the root. When a window has no natural close, × hides it and something nearby brings it back. The title bar stays reachable on screen, the position is remembered per key for the session, and pressing a non-modal window raises it through `raiseWindow` in `window-stack`. Pass `remember={false}` to open at the default position each time, as the stage intro and goal result do. Dragging is off at 680px and narrower, where windows are full-width sheets.
- Use `GameButton` for actions and `GameTabs` for keyboard navigable views. A compact group of native buttons can use `desktop-panel game-keys` with `aria-pressed` for toggles. Keep this class off floor hit targets.
- Use `GameSelect` for an indexed setting. Supply the socket label, help, options, current index and an onselect callback to the existing edit action. Use the icon snippet for a registered part.
- Use `HelpTip` for details on an icon. Give the button its own accessible name.

Keep the font's default letter spacing for labels, headings and values. Use the control's padding and layout gap to adjust its fit.

Use the 2px seam between related keys, the 4px gap between controls and the 8px inset around reading areas via `--ui-seam`, `--ui-gap` and `--ui-inset`. Use `--desktop-gap` for the viewport edge. The panel sets the monochrome palette locally so the world can retain payload colors.

For desktop controls use `--ui-key-height` and `--ui-key-padding` for text actions and `--ui-tool-size` for square toolbar keys. Playback and construction share `--ui-bar-height` and `--ui-bar-inset`. Their compact sizes apply at 960px and wider with a fine pointer. Preserve larger touch targets and the floor's projected hit areas.

## Kit (`$lib/ui/kit`)

- `Toolbar` + `ToolButton`: fixed key strips. Every key is a `--ui-tool-size` square holding an icon or a contained thumbnail.
- `PickerWindow`: a gallery of thumbnail cards in a modeless window. Each card carries `data-ui="picker.<id>"`.
- `Window`, `TitleBar`, `drag-window.ts`: every window has a title bar with a × and drags by it.
- Callouts: put `data-callout` and `data-side` on a positioned box and set `--pointer`. The pointer shares the box's border.
- `tutorial-script.ts`: tutorial tooltips are data, one JSON file per level (`pallet/works/tutorials/`). A step names a target, e.g. `tool.buildings`, `picker.nodejs`, `building.nodejs` or `transport.run`, and says when it applies with `when`/`until` facts. The runner shows the first step that applies. `pallet/works/campaign-lessons.ts` maps target names to controls and facts to the visible bench, and checks every script at load.
