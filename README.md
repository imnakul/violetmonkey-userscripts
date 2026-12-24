# violetmonkey-userscripts

Personal, lightweight, zero-bloat [Violentmonkey](https://violentmonkey.github.io/) / Tampermonkey userscripts with automatic updates via GitHub Raw (`@updateURL` / `@downloadURL`).

## Scripts

| Script | Version | Description | One-Click Install |
| :--- | :--- | :--- | :--- |
| **Frontend Dev HUD** | `3.2.0` | Works on all websites, hidden until you turn it on (`Alt+Shift+D` or the Violentmonkey menu), then stays on that site after reloads. Collapsible side panel with Inspect (padding, margin and gap indicators, distances, live tweaks by typing or with sliders, compare, Copy for AI), Viewports (synced, resizable side-by-side previews with device frames, switchable backgrounds and content stress test), Audit (overflow, contrast, alt text, tap targets, images, spacing scale, style summary, tab order) and Review (notes and style changes copied as one list). | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js) |
| **Frosted Glass Wallpaper (All Sites)** | `3.0.2` | Ultra-light blurred wallpaper backdrop with cheap alpha-tinted translucent cards across all sites (zero per-card `backdrop-filter`), YouTube & Greasy Fork support, per-site toggle, custom URL, and local wallpaper upload. | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frosted-glass-all-sites.user.js) |
| **Custom Web Fonts** | `1.0.2` | Clean sans-serif (`Inter` / `Geist` / `Segoe UI`) + monospace (`JetBrains Mono` / `Cascadia Code`) font override without breaking icon fonts. | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/custom-web-fonts.user.js) |

## Frontend Dev HUD Shortcuts

- `Alt+Shift+D` — Show or hide the HUD on this site
- `Alt+Shift+P` — Open or collapse the side panel
- `Alt+Shift+I` — Inspect elements (`Shift`+click selects more, `↑` / `↓` move to the parent or child)
- `Alt+Shift+V` — Open the Viewport Studio
- `Alt+Shift+O` — Layout outlines
- `Alt+Shift+G` — 12-column grid
- `Alt+Shift+H` — Show or hide the guides on the selected element
- `Esc` — Close the menu, stop inspecting, or close the studio
- Right-click the HUD or the studio background for backgrounds and options

## Updating

1. Bump `@version` in the script header.
2. Commit and push to `main`.
3. Click the **↻** button in Violentmonkey (or wait for its automatic update check).

## License

MIT
