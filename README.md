# violetmonkey-userscripts

Personal, lightweight, zero-bloat [Violentmonkey](https://violentmonkey.github.io/) / Tampermonkey userscripts with automatic updates via GitHub Raw (`@updateURL` / `@downloadURL`).

## Scripts

| Script | Version | Description | One-Click Install |
| :--- | :--- | :--- | :--- |
| **Frontend Dev HUD** | `2.2.0` | Works on all websites (hidden by default everywhere, including `localhost`; toggle with `Alt+Shift+D` or Violentmonkey menu). Centered single & 3-up Viewport Studio (`390` / `375` / `768` / `1024` / `1280` / `1400 Macbook` / `1440` / `1440×960 Showcase`, rotate, custom `W×H`, `↗ Win` popup fallback, Light/Dark studio theme toggle), live Tailwind breakpoint, env badge, horizontal-overflow alert, wireframe outlines, and 12-col grid. Zero `backdrop-filter`. | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js) |
| **Frosted Glass Wallpaper (All Sites)** | `3.0.2` | Ultra-light blurred wallpaper backdrop with cheap alpha-tinted translucent cards across all sites (zero per-card `backdrop-filter`), YouTube & Greasy Fork support, per-site toggle, custom URL, and local wallpaper upload. | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frosted-glass-all-sites.user.js) |
| **Custom Web Fonts** | `1.0.2` | Clean sans-serif (`Inter` / `Geist` / `Segoe UI`) + monospace (`JetBrains Mono` / `Cascadia Code`) font override without breaking icon fonts. | [Install](https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/custom-web-fonts.user.js) |

## Frontend Dev HUD Shortcuts

- `Alt+Shift+D` — Toggle Dev HUD on any site
- `Alt+Shift+V` — Open Responsive Viewport Studio (`Esc` closes)
- `Alt+Shift+O` — Toggle layout wireframe outlines
- `Alt+Shift+G` — Toggle 12-column responsive grid

## Updating

1. Bump `@version` in the script header.
2. Commit and push to `main`.
3. Click the **↻** button in Violentmonkey (or wait for its automatic update check).

## License

MIT
