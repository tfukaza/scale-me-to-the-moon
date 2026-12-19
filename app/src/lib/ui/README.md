# Game controls

The root layout loads 98.css through `lunar.css`. `controls.css` applies the game font, black primary, compact desktop sizing and larger touch targets. Use the shared components from `$lib/ui` for game interfaces.

- Use `GameWindow` for a dialog with focus and dismissal handling. A persistent HUD window uses `window desktop-panel desktop-window` with a `title-bar game-titlebar`. Pair `window` with `desktop-frame` for an edge without inner padding.
- Use `GameButton` for actions and `GameTabs` for keyboard navigable views. A compact group of native buttons can use `desktop-panel game-keys` with `aria-pressed` for toggles. Keep this class off floor hit targets.
- Use `GameSelect` for an indexed setting. Supply the socket label, help, options, current index and an onselect callback to the existing edit action. Use the icon snippet for a registered part.
- Use `HelpTip` for details on an icon. Give the button its own accessible name.

Keep the font's default letter spacing for labels, headings and values. Use the control's padding and layout gap to adjust its fit.

Use the 2px seam between related keys, the 4px gap between controls and the 8px inset around reading areas via `--ui-seam`, `--ui-gap` and `--ui-inset`. Use `--desktop-gap` for the viewport edge. The panel sets the monochrome palette locally so the world can retain payload colors.

For desktop controls use `--ui-key-height` and `--ui-key-padding` for text actions and `--ui-tool-size` for square toolbar keys. Playback and construction share `--ui-bar-height` and `--ui-bar-inset`. Their compact sizes apply at 960px and wider with a fine pointer. Preserve larger touch targets and the floor's projected hit areas.
