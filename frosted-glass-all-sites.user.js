// ==UserScript==
// @name         Frosted Glass Wallpaper (All Sites)
// @namespace    https://github.com/imnakul/violetmonkey-userscripts
// @version      3.0.2
// @description  Ultra-light blurred wallpaper backdrop with cheap translucent cards across all websites (zero per-card backdrop-filter). Includes per-site toggle, custom URL, and local upload.
// @author       Nakul Srivastava
// @homepageURL  https://github.com/imnakul/violetmonkey-userscripts
// @updateURL    https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frosted-glass-all-sites.user.js
// @downloadURL  https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frosted-glass-all-sites.user.js
// @match        *://*/*
// @exclude      *://www.figma.com/*
// @exclude      *://excalidraw.com/*
// @exclude      *://www.canva.com/*
// @exclude      *://docs.google.com/spreadsheets/*
// @exclude      *://docs.google.com/drawings/*
// @run-at       document-idle
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  const DEFAULT_WALLPAPER_URL =
    'https://images.unsplash.com/photo-1574610758891-5b809b6e6e2e?auto=format&fit=crop&w=1920&q=80';
  const DEFAULT_BLUR_PX = 20;
  const DEFAULT_DIM = 0.52;
  const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

  const KEYS = {
    wallpaperUrl: 'vm_glass_wallpaper_url',
    wallpaperData: 'vm_glass_wallpaper_data',
    wallpaperDataSrc: 'vm_glass_wallpaper_data_src',
    blurPx: 'vm_glass_blur_px',
    dim: 'vm_glass_dim',
    disabledHosts: 'vm_glass_disabled_hosts',
  };

  const host = location.hostname;
  const isGreasyFork = /(^|\.)greasyfork\.org$/i.test(host);
  const isYouTube = /(^|\.)youtube\.com$/i.test(host);

  function getDisabledHosts() {
    const raw = GM_getValue(KEYS.disabledHosts, []);
    return Array.isArray(raw) ? raw : [];
  }

  function isHostDisabled() {
    return getDisabledHosts().includes(host);
  }

  function registerMenus() {
    const disabled = isHostDisabled();
    GM_registerMenuCommand(
      disabled
        ? `Enable Frosted Glass on ${host}`
        : `Disable Frosted Glass on ${host}`,
      () => {
        const list = new Set(getDisabledHosts());
        if (disabled) {
          list.delete(host);
        } else {
          list.add(host);
        }
        GM_setValue(KEYS.disabledHosts, Array.from(list));
        location.reload();
      }
    );

    GM_registerMenuCommand('Set wallpaper URL…', () => {
      const current = GM_getValue(KEYS.wallpaperUrl, DEFAULT_WALLPAPER_URL);
      const next = window.prompt(
        'Paste a direct image URL (JPG/PNG/WebP):',
        current
      );
      if (next === null) return;
      const trimmed = next.trim();
      if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
        window.alert('Please enter a valid http:// or https:// image URL.');
        return;
      }
      GM_setValue(KEYS.wallpaperUrl, trimmed);
      GM_setValue(KEYS.wallpaperData, '');
      GM_setValue(KEYS.wallpaperDataSrc, '');
      loadAndApplyWallpaper(trimmed);
    });

    GM_registerMenuCommand('Upload local wallpaper image…', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.style.display = 'none';
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) return;
        if (file.size > MAX_UPLOAD_BYTES) {
          window.alert(
            'Image is larger than 4 MB. Please use a smaller/compressed wallpaper to keep Violentmonkey storage fast.'
          );
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;
          GM_setValue(KEYS.wallpaperUrl, 'local-upload');
          GM_setValue(KEYS.wallpaperData, dataUrl);
          GM_setValue(KEYS.wallpaperDataSrc, 'local-upload');
          applyBackdropImage(dataUrl);
        };
        reader.readAsDataURL(file);
      });
      document.body.appendChild(input);
      input.click();
    });

    GM_registerMenuCommand('Adjust blur & brightness…', () => {
      const curBlur = Number(GM_getValue(KEYS.blurPx, DEFAULT_BLUR_PX));
      const curDim = Number(GM_getValue(KEYS.dim, DEFAULT_DIM));
      const raw = window.prompt(
        'Enter "blurPx, brightness" (example: 20, 0.52):',
        `${curBlur}, ${curDim}`
      );
      if (raw === null) return;
      const parts = raw.split(',').map((s) => Number(s.trim()));
      const nextBlur = Number.isFinite(parts[0])
        ? Math.min(60, Math.max(0, parts[0]))
        : curBlur;
      const nextDim = Number.isFinite(parts[1])
        ? Math.min(1.2, Math.max(0.15, parts[1]))
        : curDim;
      GM_setValue(KEYS.blurPx, nextBlur);
      GM_setValue(KEYS.dim, nextDim);
      updateFilterVars();
    });

    GM_registerMenuCommand('Reset to default wallpaper', () => {
      GM_setValue(KEYS.wallpaperUrl, DEFAULT_WALLPAPER_URL);
      GM_setValue(KEYS.wallpaperData, '');
      GM_setValue(KEYS.wallpaperDataSrc, '');
      GM_setValue(KEYS.blurPx, DEFAULT_BLUR_PX);
      GM_setValue(KEYS.dim, DEFAULT_DIM);
      updateFilterVars();
      loadAndApplyWallpaper(DEFAULT_WALLPAPER_URL);
    });
  }

  registerMenus();

  if (isHostDisabled() || window.top !== window.self) {
    return;
  }

  function parseRgba(colorStr) {
    if (!colorStr) return null;
    const m = colorStr.match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i
    );
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4]),
    };
  }

  function getLuminance(c) {
    return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
  }

  function detectSiteTheme() {
    if (isGreasyFork) {
      return { isDark: true, rootBg: null };
    }
    if (isYouTube) {
      const ytDark = document.documentElement.hasAttribute('dark');
      if (ytDark) return { isDark: true, rootBg: null };
      const ytdApp = document.querySelector('ytd-app');
      const appBg = ytdApp ? parseRgba(getComputedStyle(ytdApp).backgroundColor) : null;
      return {
        isDark: appBg && appBg.a > 0.1 ? getLuminance(appBg) < 0.45 : true,
        rootBg: appBg,
      };
    }
    const bodyBg = parseRgba(getComputedStyle(document.body).backgroundColor);
    const htmlBg = parseRgba(
      getComputedStyle(document.documentElement).backgroundColor
    );
    const chosen =
      bodyBg && bodyBg.a > 0.1 ? bodyBg : htmlBg && htmlBg.a > 0.1 ? htmlBg : null;
    if (!chosen) {
      return { isDark: false, rootBg: null };
    }
    return {
      isDark: getLuminance(chosen) < 0.45,
      rootBg: chosen,
    };
  }

  const theme = detectSiteTheme();

  function isSameColor(a, b, tolerance = 18) {
    if (!a || !b) return false;
    return (
      Math.abs(a.r - b.r) <= tolerance &&
      Math.abs(a.g - b.g) <= tolerance &&
      Math.abs(a.b - b.b) <= tolerance
    );
  }

  function ensureBackdrop() {
    let wrap = document.getElementById('vm-glass-backdrop');
    if (wrap) return wrap;

    wrap = document.createElement('div');
    wrap.id = 'vm-glass-backdrop';
    wrap.setAttribute('aria-hidden', 'true');

    const img = document.createElement('div');
    img.id = 'vm-glass-backdrop-img';
    const scrim = document.createElement('div');
    scrim.id = 'vm-glass-backdrop-scrim';

    wrap.appendChild(img);
    wrap.appendChild(scrim);
    document.documentElement.prepend(wrap);
    return wrap;
  }

  function applyBackdropImage(src) {
    ensureBackdrop();
    const img = document.getElementById('vm-glass-backdrop-img');
    if (!img || !src) return;
    img.style.backgroundImage = `url("${src}")`;
  }

  function updateFilterVars() {
    const blurPx = Number(GM_getValue(KEYS.blurPx, DEFAULT_BLUR_PX));
    const dim = Number(GM_getValue(KEYS.dim, DEFAULT_DIM));
    document.documentElement.style.setProperty('--vm-glass-blur', `${blurPx}px`);
    document.documentElement.style.setProperty('--vm-glass-dim', String(dim));
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function loadAndApplyWallpaper(url) {
    const cachedData = GM_getValue(KEYS.wallpaperData, '');
    const cachedSrc = GM_getValue(KEYS.wallpaperDataSrc, '');

    if (cachedData && (cachedSrc === url || url === 'local-upload')) {
      applyBackdropImage(cachedData);
      return;
    }

    if (!/^https?:\/\//i.test(url)) {
      return;
    }

    // Use GM_xmlhttpRequest so strict site CSP (img-src) never blocks the wallpaper
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      responseType: 'blob',
      onload: async (res) => {
        if (res.status >= 200 && res.status < 300 && res.response) {
          try {
            const dataUrl = await blobToDataUrl(res.response);
            if (dataUrl) {
              GM_setValue(KEYS.wallpaperData, dataUrl);
              GM_setValue(KEYS.wallpaperDataSrc, url);
              applyBackdropImage(dataUrl);
              return;
            }
          } catch (_) {
            // Fall through to direct URL
          }
        }
        applyBackdropImage(url);
      },
      onerror: () => {
        applyBackdropImage(url);
      },
    });
  }

  // Base wallpaper & scrim styles
  updateFilterVars();
  ensureBackdrop();

  const surfaceBg = theme.isDark
    ? 'rgba(16, 18, 26, 0.62)'
    : 'rgba(255, 255, 255, 0.68)';
  const surfaceHoverBg = theme.isDark
    ? 'rgba(26, 28, 38, 0.72)'
    : 'rgba(255, 255, 255, 0.78)';
  const surfaceBorder = theme.isDark
    ? 'rgba(255, 255, 255, 0.1)'
    : 'rgba(255, 255, 255, 0.45)';
  const scrimBg = theme.isDark
    ? 'rgba(8, 10, 18, 0.28)'
    : 'rgba(245, 247, 252, 0.34)';

  GM_addStyle(`
    #vm-glass-backdrop {
      position: fixed !important;
      inset: 0 !important;
      z-index: -1 !important;
      pointer-events: none !important;
      overflow: hidden !important;
    }

    #vm-glass-backdrop-img {
      position: absolute !important;
      inset: 0 !important;
      background-size: cover !important;
      background-position: center center !important;
      background-repeat: no-repeat !important;
      transform: scale(1.08) !important;
      filter: blur(var(--vm-glass-blur, 20px)) brightness(var(--vm-glass-dim, 0.52)) !important;
    }

    #vm-glass-backdrop-scrim {
      position: absolute !important;
      inset: 0 !important;
      background: ${scrimBg} !important;
    }

    html {
      background: transparent !important;
      background-color: transparent !important;
      background-image: none !important;
    }

    body {
      position: relative !important;
      z-index: 0 !important;
      background: transparent !important;
      background-color: transparent !important;
      background-image: none !important;
    }

    /* Tagged large wrapper elements made transparent so the wallpaper shines through */
    [data-vm-glass="clear"] {
      background: transparent !important;
      background-color: transparent !important;
      background-image: none !important;
    }

    /* Tagged semantic/card surfaces: cheap alpha-tinted cards (zero per-card backdrop-filter GPU cost) */
    [data-vm-glass="surface"] {
      background: ${surfaceBg} !important;
      border-color: ${surfaceBorder} !important;
    }
  `);

  if (isGreasyFork) {
    GM_addStyle(`
      :root {
        color-scheme: dark;
      }

      body {
        color: #f4f4f5 !important;
      }

      #main-header {
        background: rgba(14, 16, 24, 0.68) !important;
        border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3) !important;
      }

      #main-header a,
      #main-header h1 a {
        color: #fafafa !important;
      }

      #browse-script-list {
        display: flex !important;
        flex-direction: column !important;
        gap: 12px !important;
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
      }

      #browse-script-list > li {
        background: ${surfaceBg} !important;
        border: 1px solid ${surfaceBorder} !important;
        border-radius: 14px !important;
        padding: 16px 20px !important;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22) !important;
        transition: border-color 160ms ease, background 160ms ease !important;
      }

      #browse-script-list > li:hover {
        background: ${surfaceHoverBg} !important;
        border-color: rgba(147, 197, 253, 0.38) !important;
      }

      #browse-script-list > li.ad-entry,
      #browse-script-list > li:empty {
        display: none !important;
      }

      .sidebar,
      .sidebarred-main-content,
      .text-content,
      .list-option-groups > div,
      #script-content,
      #script-info,
      .code-container,
      pre.prettyprint {
        background: ${surfaceBg} !important;
        border: 1px solid ${surfaceBorder} !important;
        border-radius: 14px !important;
        color: #e4e4e7 !important;
      }

      input,
      select,
      textarea {
        background: rgba(12, 14, 22, 0.68) !important;
        color: #f4f4f5 !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        border-radius: 8px !important;
      }

      a {
        color: #93c5fd !important;
        text-decoration-color: rgba(147, 197, 253, 0.35) !important;
      }

      a:hover {
        color: #bfdbfe !important;
      }

      .script-description,
      .script-list-meta,
      .script-list-meta dt,
      .script-list-meta dd {
        color: #d4d4d8 !important;
      }

      .script-link {
        color: #fafafa !important;
        font-weight: 600 !important;
      }
    `);
  } else if (isYouTube) {
    GM_addStyle(`
      html,
      html[dark],
      body,
      ytd-app,
      #content.ytd-app,
      ytd-page-manager,
      #page-manager,
      ytd-watch-flexy,
      ytd-browse,
      ytd-search,
      ytd-two-column-browse-results-renderer,
      ytd-two-column-watch-next-results-renderer,
      ytd-rich-grid-renderer,
      ytd-section-list-renderer,
      #columns.ytd-watch-flexy,
      #primary.ytd-watch-flexy,
      #secondary.ytd-watch-flexy,
      #below.ytd-watch-flexy,
      ytd-comments,
      ytd-item-section-renderer,
      #contents.ytd-item-section-renderer,
      #chips-content.ytd-feed-filter-chip-bar-renderer,
      #scroll-container.ytd-feed-filter-chip-bar-renderer,
      ytd-feed-filter-chip-bar-renderer {
        --yt-spec-base-background: transparent !important;
        --yt-spec-general-background-a: transparent !important;
        --yt-spec-general-background-b: transparent !important;
        --yt-spec-general-background-c: transparent !important;
        --yt-spec-frosted-glass-desktop: ${surfaceBg} !important;
        --yt-spec-menu-background: ${surfaceBg} !important;
        --yt-spec-raised-background: ${surfaceBg} !important;
        background: transparent !important;
        background-color: transparent !important;
      }

      /* Disable YouTube ambient glow so the custom blurred wallpaper shows cleanly */
      #cinematics,
      #cinematics-container,
      #cinematics-full-bleed-container {
        display: none !important;
      }

      /* Frosted top bar */
      ytd-masthead,
      #masthead-container.ytd-app {
        background: transparent !important;
      }

      #background.ytd-masthead,
      #frosted-glass.ytd-masthead {
        background: rgba(14, 16, 24, 0.72) !important;
        border-bottom: 1px solid ${surfaceBorder} !important;
      }

      /* Sidebar / drawers */
      tp-yt-app-drawer #contentContainer,
      ytd-mini-guide-renderer,
      #guide-content.ytd-app,
      ytd-guide-renderer,
      ytd-mini-guide-entry-renderer {
        background: transparent !important;
      }

      ytd-mini-guide-renderer,
      tp-yt-app-drawer #contentContainer {
        background: ${surfaceBg} !important;
        border-right: 1px solid ${surfaceBorder} !important;
      }

      /* Playlist panel, description box, chips bar, popups & dialogs */
      ytd-playlist-panel-renderer #container,
      ytd-playlist-panel-renderer .header,
      ytd-playlist-panel-renderer .playlist-items,
      ytd-watch-metadata #description,
      ytd-watch-metadata #description-inner,
      ytd-engagement-panel-section-list-renderer,
      ytd-menu-popup-renderer,
      tp-yt-paper-dialog,
      #chips-wrapper.ytd-feed-filter-chip-bar-renderer,
      ytd-searchbox #container,
      #search-form #container {
        background: ${surfaceBg} !important;
        border: 1px solid ${surfaceBorder} !important;
      }

      ytd-playlist-panel-renderer #container,
      ytd-watch-metadata #description {
        border-radius: 14px !important;
      }

      ytd-playlist-panel-renderer .header,
      ytd-playlist-panel-renderer .playlist-items,
      ytd-watch-metadata #description-inner {
        background: transparent !important;
        border: none !important;
      }

      /* Keep the video player crisp & untouched */
      #player,
      #ytd-player,
      .html5-video-player {
        background-color: #000 !important;
      }
    `);
  } else {
    const SKIP_TAGS = new Set([
      'HTML',
      'BODY',
      'IMG',
      'VIDEO',
      'CANVAS',
      'SVG',
      'PATH',
      'IFRAME',
      'INPUT',
      'TEXTAREA',
      'SELECT',
      'BUTTON',
      'CODE',
      'PRE',
      'SCRIPT',
      'STYLE',
    ]);

    const SURFACE_SELECTORS =
      'header, nav, aside, footer, article, [role="banner"], [role="navigation"], [role="dialog"], [role="menu"]';

    const scanPage = () => {
      const vw = window.innerWidth;
      const rootBg = theme.rootBg;
      const candidates = document.querySelectorAll(
        'header:not([data-vm-glass]), nav:not([data-vm-glass]), main:not([data-vm-glass]), aside:not([data-vm-glass]), footer:not([data-vm-glass]), section:not([data-vm-glass]), article:not([data-vm-glass]), [role="main"]:not([data-vm-glass]), [role="banner"]:not([data-vm-glass]), [role="navigation"]:not([data-vm-glass]), [role="dialog"]:not([data-vm-glass]), div:not([data-vm-glass])'
      );

      for (const el of candidates) {
        if (el.id === 'vm-glass-backdrop' || el.closest('#vm-glass-backdrop')) {
          continue;
        }
        if (el.dataset.vmGlass || SKIP_TAGS.has(el.tagName)) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 40) continue;

        const bg = parseRgba(getComputedStyle(el).backgroundColor);
        if (!bg || bg.a < 0.72) continue;

        // Avoid turning tiny colored chips or bright accent bars into grey glass
        const isNeutral =
          Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b) < 32;
        if (!isNeutral) continue;

        const matchesTheme = theme.isDark
          ? getLuminance(bg) < 0.35
          : getLuminance(bg) > 0.72;
        if (!matchesTheme) continue;

        const isFullWidthWrapper =
          rect.width >= vw * 0.88 &&
          (el.tagName === 'DIV' || el.tagName === 'MAIN' || el.tagName === 'SECTION') &&
          (rootBg ? isSameColor(bg, rootBg, 14) : true);

        if (isFullWidthWrapper && el.matches && !el.matches(SURFACE_SELECTORS)) {
          el.dataset.vmGlass = 'clear';
        } else if (
          el.matches(SURFACE_SELECTORS) ||
          (rect.width >= 200 && rect.height >= 64)
        ) {
          el.dataset.vmGlass = 'surface';
        }
      }
    };

    scanPage();

    let timer = null;
    const observer = new MutationObserver(() => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = null;
        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(scanPage, { timeout: 500 });
        } else {
          scanPage();
        }
      }, 750);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  const activeUrl = GM_getValue(KEYS.wallpaperUrl, DEFAULT_WALLPAPER_URL);
  loadAndApplyWallpaper(activeUrl);
})();
