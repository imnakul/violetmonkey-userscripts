// ==UserScript==
// @name         Frontend Dev HUD (Viewports + Tailwind + Layout Debug)
// @namespace    https://github.com/imnakul/violetmonkey-userscripts
// @version      2.2.0
// @description  Ultra-light frontend dev HUD for all websites (hidden by default everywhere including localhost; toggle via Alt+Shift+D or Violentmonkey menu). Includes centered single & 3-up Viewport Studio with Light/Dark studio themes, Tailwind breakpoint, env badge, overflow alert, outlines, and 12-col grid.
// @author       Nakul Srivastava
// @homepageURL  https://github.com/imnakul/violetmonkey-userscripts
// @updateURL    https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js
// @downloadURL  https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js
// @match        *://*/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  // Never mount inside preview iframes
  if (window.top !== window.self) return;

  const STORAGE_KEY_HOSTS = 'vm_devhud_enabled_hosts';
  const STORAGE_KEY_STUDIO_THEME = 'vm_devhud_studio_theme';

  const PRESETS = [
    { id: 'mobile', label: 'Mobile', w: 390, h: 844 },
    { id: 'mobile-s', label: 'Small', w: 375, h: 667 },
    { id: 'tablet', label: 'Tablet', w: 768, h: 1024 },
    { id: 'laptop', label: 'Laptop', w: 1024, h: 768 },
    { id: 'desktop', label: 'Desktop', w: 1280, h: 800 },
    { id: 'macbook', label: 'Macbook', w: 1400, h: 900 },
    { id: 'wide', label: 'Wide', w: 1440, h: 900 },
    { id: 'showcase', label: 'Showcase', w: 1440, h: 960 },
  ];

  const MULTI_SET = [
    { label: 'Mobile', w: 390, h: 844 },
    { label: 'Tablet', w: 768, h: 1024 },
    { label: 'Desktop', w: 1280, h: 800 },
  ];

  const host = location.hostname;
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.localhost') ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host);

  function getEnvInfo() {
    if (isLocalHost) return { label: 'LOCAL', color: '#34d399' };
    if (/\.vercel\.app$/i.test(host)) return { label: 'PREVIEW', color: '#a78bfa' };
    if (/(^|\.)(staging|stg|dev|qa)\./i.test(host)) {
      return { label: 'STAGING', color: '#fbbf24' };
    }
    return { label: 'LIVE', color: '#94a3b8' };
  }

  function getTailwindBp(width) {
    if (width >= 1536) return { name: '2XL', color: '#c084fc' };
    if (width >= 1280) return { name: 'XL', color: '#60a5fa' };
    if (width >= 1024) return { name: 'LG', color: '#34d399' };
    if (width >= 768) return { name: 'MD', color: '#fbbf24' };
    if (width >= 640) return { name: 'SM', color: '#f472b6' };
    return { name: 'BASE', color: '#94a3b8' };
  }

  function shouldAutoShow() {
    const enabled = GM_getValue(STORAGE_KEY_HOSTS, []);
    return Array.isArray(enabled) && enabled.includes(host);
  }

  let visible = shouldAutoShow();
  let outlinesOn = false;
  let gridOn = false;
  let studioOpen = false;
  let studioMode = 'single'; // 'single' | 'multi'
  let activePreset = PRESETS[0];
  let customW = activePreset.w;
  let customH = activePreset.h;
  let rotated = false;
  let autoFit = true;
  let studioTheme = GM_getValue(STORAGE_KEY_STUDIO_THEME, 'dark') === 'light' ? 'light' : 'dark';

  let hostEl = null;
  let shadowRoot = null;
  let outlineStyleEl = null;
  let gridEl = null;
  let studioHostEl = null;
  let studioShadow = null;
  let prevBodyOverflow = '';
  let resizeRaf = null;
  let studioResizeRaf = null;
  let els = {};

  function persistVisibility(nextVisible) {
    const enabled = new Set(GM_getValue(STORAGE_KEY_HOSTS, []));
    if (nextVisible) enabled.add(host);
    else enabled.delete(host);
    GM_setValue(STORAGE_KEY_HOSTS, Array.from(enabled));
  }

  function setOutlines(next) {
    outlinesOn = next;
    if (outlinesOn) {
      if (!outlineStyleEl) {
        outlineStyleEl = document.createElement('style');
        outlineStyleEl.id = 'vm-devhud-outlines';
        outlineStyleEl.textContent = `
          *:not(#vm-devhud-host):not(#vm-devhud-grid):not(#vm-devhud-grid *):not(#vm-devhud-studio) {
            outline: 1px solid rgba(56, 189, 248, 0.35) !important;
          }
          header, nav, main, section, article, aside, footer {
            outline: 1px solid rgba(251, 191, 36, 0.55) !important;
          }
        `;
        document.head.appendChild(outlineStyleEl);
      }
    } else if (outlineStyleEl) {
      outlineStyleEl.remove();
      outlineStyleEl = null;
    }
    if (els.outlineBtn) {
      els.outlineBtn.classList.toggle('active', outlinesOn);
      els.outlineBtn.setAttribute('aria-pressed', String(outlinesOn));
    }
  }

  function setGrid(next) {
    gridOn = next;
    if (gridOn) {
      if (!gridEl) {
        gridEl = document.createElement('div');
        gridEl.id = 'vm-devhud-grid';
        gridEl.setAttribute('aria-hidden', 'true');
        Object.assign(gridEl.style, {
          position: 'fixed',
          inset: '0',
          pointerEvents: 'none',
          zIndex: '2147483644',
          display: 'grid',
          gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
          gap: '16px',
          padding: '0 24px',
        });
        for (let i = 0; i < 12; i += 1) {
          const col = document.createElement('div');
          col.style.background = 'rgba(244, 63, 94, 0.08)';
          col.style.borderLeft = '1px solid rgba(244, 63, 94, 0.22)';
          col.style.borderRight = '1px solid rgba(244, 63, 94, 0.22)';
          gridEl.appendChild(col);
        }
        document.documentElement.appendChild(gridEl);
      }
    } else if (gridEl) {
      gridEl.remove();
      gridEl = null;
    }
    if (els.gridBtn) {
      els.gridBtn.classList.toggle('active', gridOn);
      els.gridBtn.setAttribute('aria-pressed', String(gridOn));
    }
  }

  function getActiveDimensions() {
    return rotated ? { w: customH, h: customW } : { w: customW, h: customH };
  }

  function openPopupViewport(w, h) {
    const left = Math.max(0, Math.round((window.screen.availWidth - w) / 2));
    const top = Math.max(0, Math.round((window.screen.availHeight - h) / 2));
    window.open(
      location.href,
      `vm_vp_${w}x${h}`,
      `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
  }

  function renderStudioFrames() {
    if (!studioShadow) return;
    const stage = studioShadow.querySelector('[data-el="stage"]');
    if (!stage) return;

    const items =
      studioMode === 'multi'
        ? MULTI_SET.map((p) => (rotated ? { label: p.label, w: p.h, h: p.w } : p))
        : [{ label: activePreset ? activePreset.label : 'Custom', ...getActiveDimensions() }];

    const availW = Math.max(320, window.innerWidth - 48);
    const availH = Math.max(240, window.innerHeight - 108);
    const gap = 24;
    const labelH = 26;

    let scale = 1;
    if (autoFit) {
      if (studioMode === 'multi') {
        const totalW = items.reduce((sum, p) => sum + p.w, 0) + gap * (items.length - 1);
        const maxH = Math.max(...items.map((p) => p.h)) + labelH;
        scale = Math.min(1, availW / totalW, availH / maxH);
      } else {
        scale = Math.min(1, availW / items[0].w, availH / (items[0].h + labelH));
      }
      scale = Math.max(0.25, Math.floor(scale * 100) / 100);
    }

    stage.innerHTML = '';
    for (const item of items) {
      const bp = getTailwindBp(item.w);
      const wrap = document.createElement('div');
      wrap.className = 'pane';
      wrap.style.width = `${Math.round(item.w * scale)}px`;
      wrap.style.height = `${Math.round(item.h * scale + labelH)}px`;

      const head = document.createElement('div');
      head.className = 'pane-head';
      head.innerHTML = `
        <span class="pane-name">${item.label}</span>
        <span class="pane-bp" style="color:${bp.color}">${bp.name}</span>
        <span class="pane-dim">${item.w}×${item.h} · ${Math.round(scale * 100)}%</span>
        <button type="button" class="pane-pop" aria-label="Open ${item.label} in popup window" title="Open real resized popup window">↗</button>
      `;
      head.querySelector('.pane-pop').addEventListener('click', () => {
        openPopupViewport(item.w, item.h);
      });

      const scaler = document.createElement('div');
      scaler.className = 'frame-box';
      scaler.style.width = `${Math.round(item.w * scale)}px`;
      scaler.style.height = `${Math.round(item.h * scale)}px`;

      const iframe = document.createElement('iframe');
      iframe.src = location.href;
      iframe.title = `${item.label} ${item.w}x${item.h}`;
      iframe.style.width = `${item.w}px`;
      iframe.style.height = `${item.h}px`;
      iframe.style.transform = `scale(${scale})`;
      iframe.style.transformOrigin = 'top left';

      scaler.appendChild(iframe);
      wrap.appendChild(head);
      wrap.appendChild(scaler);
      stage.appendChild(wrap);
    }

    const scaleBtn = studioShadow.querySelector('[data-el="fitBtn"]');
    if (scaleBtn) {
      scaleBtn.textContent = autoFit ? `Fit (${Math.round(scale * 100)}%)` : '100%';
      scaleBtn.classList.toggle('active', autoFit);
    }
    const multiBtn = studioShadow.querySelector('[data-el="multiBtn"]');
    if (multiBtn) {
      multiBtn.classList.toggle('active', studioMode === 'multi');
      multiBtn.setAttribute('aria-pressed', String(studioMode === 'multi'));
    }
    const rotBtn = studioShadow.querySelector('[data-el="rotBtn"]');
    if (rotBtn) {
      rotBtn.classList.toggle('active', rotated);
      rotBtn.setAttribute('aria-pressed', String(rotated));
    }
    const dims = getActiveDimensions();
    const wInput = studioShadow.querySelector('[data-el="wInput"]');
    const hInput = studioShadow.querySelector('[data-el="hInput"]');
    if (wInput) wInput.value = String(dims.w);
    if (hInput) hInput.value = String(dims.h);

    studioShadow.querySelectorAll('[data-preset]').forEach((btn) => {
      const isMatch =
        studioMode === 'single' &&
        activePreset &&
        btn.getAttribute('data-preset') === activePreset.id;
      btn.classList.toggle('active', Boolean(isMatch));
      btn.setAttribute('aria-pressed', String(Boolean(isMatch)));
    });
  }

  function scheduleStudioResize() {
    if (!studioOpen || studioResizeRaf) return;
    studioResizeRaf = window.requestAnimationFrame(() => {
      studioResizeRaf = null;
      renderStudioFrames();
    });
  }

  function closeStudio() {
    if (!studioOpen) return;
    studioOpen = false;
    window.removeEventListener('resize', scheduleStudioResize);
    if (studioHostEl) {
      studioHostEl.remove();
      studioHostEl = null;
      studioShadow = null;
    }
    document.body.style.overflow = prevBodyOverflow;
    if (els.viewBtn) {
      els.viewBtn.classList.remove('active');
      els.viewBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function openStudio() {
    if (studioOpen) return;
    studioOpen = true;
    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    studioHostEl = document.createElement('div');
    studioHostEl.id = 'vm-devhud-studio';
    Object.assign(studioHostEl.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      fontFamily: '"Geist", "Segoe UI", system-ui, sans-serif',
    });

    studioShadow = studioHostEl.attachShadow({ mode: 'open' });
    const presetButtons = PRESETS.map(
      (p) =>
        `<button type="button" data-preset="${p.id}" aria-pressed="false" title="${p.w}×${p.h}">${p.label} <span class="dim">${p.w}</span></button>`
    ).join('');

    studioShadow.innerHTML = `
      <style>
        .overlay {
          position: fixed;
          inset: 0;
          background-color: #0b0e18;
          background-image:
            radial-gradient(rgba(255, 255, 255, 0.13) 1px, transparent 1px),
            radial-gradient(circle at 16% 15%, rgba(99, 102, 241, 0.4) 0%, transparent 45%),
            radial-gradient(circle at 84% 20%, rgba(20, 184, 166, 0.3) 0%, transparent 42%),
            radial-gradient(circle at 50% 90%, rgba(168, 85, 247, 0.26) 0%, transparent 50%);
          background-size: 24px 24px, 100% 100%, 100% 100%, 100% 100%;
          display: flex;
          flex-direction: column;
          color: #e4e4e7;
          font-size: 11px;
          font-family: "Geist", "Segoe UI", system-ui, sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .overlay[data-theme="light"] {
          background-color: #f4f6fb;
          background-image:
            radial-gradient(rgba(15, 23, 42, 0.09) 1px, transparent 1px),
            radial-gradient(circle at 14% 12%, rgba(99, 102, 241, 0.14) 0%, transparent 42%),
            radial-gradient(circle at 86% 18%, rgba(14, 165, 233, 0.13) 0%, transparent 40%),
            radial-gradient(circle at 52% 92%, rgba(168, 85, 247, 0.11) 0%, transparent 48%);
          color: #0f172a;
        }
        .pane-dim,
        .pane-bp,
        input,
        .hint {
          font-family: "Geist Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace;
          font-variant-numeric: tabular-nums;
        }
        .bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          padding: 8px 14px;
          background: rgba(13, 16, 26, 0.92);
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .overlay[data-theme="light"] .bar {
          background: rgba(255, 255, 255, 0.92);
          border-bottom-color: rgba(15, 23, 42, 0.1);
        }
        .sep {
          width: 1px;
          height: 16px;
          background: rgba(255, 255, 255, 0.12);
          margin: 0 2px;
        }
        .overlay[data-theme="light"] .sep {
          background: rgba(15, 23, 42, 0.12);
        }
        .dim {
          color: #94a3b8;
        }
        .overlay[data-theme="light"] .dim {
          color: #64748b;
        }
        button {
          appearance: none;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.05);
          color: #e4e4e7;
          font: inherit;
          font-size: 11px;
          font-weight: 600;
          padding: 4px 8px;
          border-radius: 6px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        button:hover {
          background: rgba(255, 255, 255, 0.12);
        }
        button.active {
          background: rgba(56, 189, 248, 0.2);
          border-color: rgba(56, 189, 248, 0.55);
          color: #7dd3fc;
        }
        .overlay[data-theme="light"] button {
          border-color: rgba(15, 23, 42, 0.12);
          background: rgba(15, 23, 42, 0.035);
          color: #1e293b;
        }
        .overlay[data-theme="light"] button:hover {
          background: rgba(15, 23, 42, 0.08);
        }
        .overlay[data-theme="light"] button.active {
          background: rgba(79, 70, 229, 0.12);
          border-color: rgba(79, 70, 229, 0.45);
          color: #4338ca;
        }
        input {
          width: 56px;
          background: #090b10;
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 6px;
          color: #f4f4f5;
          font: inherit;
          padding: 3px 6px;
          text-align: center;
        }
        .overlay[data-theme="light"] input {
          background: #ffffff;
          border-color: rgba(15, 23, 42, 0.16);
          color: #0f172a;
        }
        .spacer {
          flex: 1;
        }
        .stage {
          flex: 1;
          overflow: auto;
          display: flex;
          align-items: safe center;
          justify-content: safe center;
          gap: 24px;
          padding: 20px 24px;
        }
        .pane {
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
        }
        .pane-head {
          height: 26px;
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11px;
          color: #cbd5e1;
        }
        .overlay[data-theme="light"] .pane-head {
          color: #475569;
        }
        .pane-name {
          font-weight: 700;
          color: #f8fafc;
        }
        .overlay[data-theme="light"] .pane-name {
          color: #0f172a;
        }
        .pane-bp {
          font-weight: 700;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.55);
          font-size: 10px;
        }
        .overlay[data-theme="light"] .pane-bp {
          background: rgba(15, 23, 42, 0.86);
        }
        .pane-dim {
          color: #94a3b8;
        }
        .overlay[data-theme="light"] .pane-dim {
          color: #64748b;
        }
        .pane-pop {
          margin-left: auto;
          padding: 2px 6px;
          font-size: 10px;
        }
        .frame-box {
          overflow: hidden;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.2);
          background: #ffffff;
          box-shadow:
            0 20px 48px rgba(0, 0, 0, 0.55),
            0 0 0 1px rgba(148, 163, 184, 0.12);
        }
        .overlay[data-theme="light"] .frame-box {
          border-color: rgba(15, 23, 42, 0.1);
          box-shadow:
            0 24px 60px rgba(15, 23, 42, 0.14),
            0 4px 16px rgba(15, 23, 42, 0.06);
        }
        iframe {
          border: none;
          display: block;
          background: #ffffff;
        }
        .hint {
          padding: 5px 14px;
          font-size: 10px;
          color: #94a3b8;
          background: rgba(14, 16, 25, 0.92);
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          justify-content: space-between;
          gap: 12px;
        }
        .overlay[data-theme="light"] .hint {
          color: #64748b;
          background: rgba(255, 255, 255, 0.92);
          border-top-color: rgba(15, 23, 42, 0.08);
        }
        .close {
          background: rgba(239, 68, 68, 0.16);
          border-color: rgba(248, 113, 113, 0.4);
          color: #fca5a5;
        }
        .overlay[data-theme="light"] .close {
          background: rgba(239, 68, 68, 0.1);
          border-color: rgba(220, 38, 38, 0.3);
          color: #dc2626;
        }
      </style>
      <div class="overlay" data-theme="${studioTheme}" role="dialog" aria-modal="true" aria-label="Responsive Viewport Studio">
        <div class="bar">
          ${presetButtons}
          <span class="sep"></span>
          <button type="button" data-el="multiBtn" aria-pressed="false" title="Side-by-side Mobile + Tablet + Desktop">Multi 3-up</button>
          <button type="button" data-el="rotBtn" aria-pressed="false" title="Rotate width and height">↻ Rotate</button>
          <span class="sep"></span>
          <input type="number" data-el="wInput" min="240" max="3840" aria-label="Custom viewport width" />
          <span class="dim">×</span>
          <input type="number" data-el="hInput" min="240" max="2400" aria-label="Custom viewport height" />
          <button type="button" data-el="applyBtn" aria-label="Apply custom viewport size">Go</button>
          <span class="sep"></span>
          <button type="button" data-el="fitBtn">Fit</button>
          <button type="button" data-el="reloadBtn" title="Reload preview panes">⟳ Reload</button>
          <button type="button" data-el="popBtn" title="Open active viewport in a real resized popup window (works when iframes are blocked)">↗ Win</button>
          <button type="button" data-el="themeBtn" aria-label="Toggle light and dark studio background" title="Switch Light / Dark studio background"></button>
          <span class="spacer"></span>
          <button type="button" class="close" data-el="closeBtn" aria-label="Close Viewport Studio (Esc)">Esc ×</button>
        </div>
        <div class="stage" data-el="stage"></div>
        <div class="hint">
          <span>Previewing: ${location.href}</span>
          <span>Blank pane? Some sites block iframes (X-Frame-Options) — click <strong>↗ Win</strong> for a real resized window.</span>
        </div>
      </div>
    `;

    studioShadow.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = PRESETS.find((p) => p.id === btn.getAttribute('data-preset'));
        if (!preset) return;
        activePreset = preset;
        customW = preset.w;
        customH = preset.h;
        studioMode = 'single';
        renderStudioFrames();
      });
    });

    studioShadow.querySelector('[data-el="multiBtn"]').addEventListener('click', () => {
      studioMode = studioMode === 'multi' ? 'single' : 'multi';
      renderStudioFrames();
    });

    studioShadow.querySelector('[data-el="rotBtn"]').addEventListener('click', () => {
      rotated = !rotated;
      renderStudioFrames();
    });

    studioShadow.querySelector('[data-el="applyBtn"]').addEventListener('click', () => {
      const wVal = Number(studioShadow.querySelector('[data-el="wInput"]').value);
      const hVal = Number(studioShadow.querySelector('[data-el="hInput"]').value);
      if (!Number.isFinite(wVal) || !Number.isFinite(hVal)) return;
      customW = Math.min(3840, Math.max(240, Math.round(wVal)));
      customH = Math.min(2400, Math.max(240, Math.round(hVal)));
      rotated = false;
      activePreset = null;
      studioMode = 'single';
      renderStudioFrames();
    });

    studioShadow.querySelector('[data-el="fitBtn"]').addEventListener('click', () => {
      autoFit = !autoFit;
      renderStudioFrames();
    });

    studioShadow.querySelector('[data-el="reloadBtn"]').addEventListener('click', () => {
      studioShadow.querySelectorAll('iframe').forEach((f) => {
        f.src = location.href;
      });
    });

    studioShadow.querySelector('[data-el="popBtn"]').addEventListener('click', () => {
      const d = getActiveDimensions();
      openPopupViewport(d.w, d.h);
    });

    const overlayEl = studioShadow.querySelector('.overlay');
    const themeBtn = studioShadow.querySelector('[data-el="themeBtn"]');
    const syncThemeBtn = () => {
      const isLight = studioTheme === 'light';
      overlayEl.setAttribute('data-theme', studioTheme);
      themeBtn.innerHTML = isLight
        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> Dark'
        : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg> Light';
      themeBtn.setAttribute('aria-pressed', String(isLight));
    };
    syncThemeBtn();
    themeBtn.addEventListener('click', () => {
      studioTheme = studioTheme === 'light' ? 'dark' : 'light';
      GM_setValue(STORAGE_KEY_STUDIO_THEME, studioTheme);
      syncThemeBtn();
    });

    studioShadow.querySelector('[data-el="closeBtn"]').addEventListener('click', closeStudio);

    document.documentElement.appendChild(studioHostEl);
    window.addEventListener('resize', scheduleStudioResize, { passive: true });
    renderStudioFrames();

    if (els.viewBtn) {
      els.viewBtn.classList.add('active');
      els.viewBtn.setAttribute('aria-pressed', 'true');
    }
  }

  function toggleStudio() {
    if (studioOpen) closeStudio();
    else {
      if (!visible) toggleHud(true);
      openStudio();
    }
  }

  function updateMetrics() {
    if (!visible || !els.bp) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const bp = getTailwindBp(w);
    const dpr = window.devicePixelRatio || 1;
    const overflowPx = Math.max(
      0,
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    );

    els.dot.style.backgroundColor = bp.color;
    els.bp.textContent = bp.name;
    els.bp.style.color = bp.color;
    els.size.textContent = `${w}×${h}`;
    els.dpr.textContent = `${Number.isInteger(dpr) ? dpr : dpr.toFixed(1)}x`;

    if (overflowPx > 0) {
      els.overflow.textContent = `X+${overflowPx}px`;
      els.overflow.hidden = false;
    } else {
      els.overflow.hidden = true;
    }
  }

  function scheduleUpdate() {
    if (!visible || resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(() => {
      resizeRaf = null;
      updateMetrics();
    });
  }

  function mountHud() {
    if (hostEl) return;

    const env = getEnvInfo();
    hostEl = document.createElement('div');
    hostEl.id = 'vm-devhud-host';
    Object.assign(hostEl.style, {
      position: 'fixed',
      bottom: '14px',
      right: '14px',
      zIndex: '2147483646',
      fontFamily: '"Geist", "Segoe UI", system-ui, sans-serif',
    });

    shadowRoot = hostEl.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `
      <style>
        .hud {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 6px 11px;
          border-radius: 999px;
          background: rgba(12, 14, 22, 0.92);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.32);
          color: #e4e4e7;
          font-family: "Geist", "Segoe UI", system-ui, sans-serif;
          font-size: 11px;
          line-height: 1;
          user-select: none;
          -webkit-font-smoothing: antialiased;
        }
        .bp,
        .env,
        .dim,
        .overflow,
        [data-el="size"] {
          font-family: "Geist Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace;
          font-variant-numeric: tabular-nums;
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          flex-shrink: 0;
        }
        .bp {
          font-weight: 700;
          letter-spacing: 0.04em;
        }
        .sep {
          color: rgba(255, 255, 255, 0.22);
        }
        .dim {
          color: #a1a1aa;
        }
        .env {
          font-weight: 700;
          font-size: 10px;
          letter-spacing: 0.06em;
          color: ${env.color};
        }
        .overflow {
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(239, 68, 68, 0.22);
          border: 1px solid rgba(248, 113, 113, 0.55);
          color: #fca5a5;
          font-weight: 700;
          font-size: 10px;
        }
        button {
          appearance: none;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.06);
          color: #d4d4d8;
          font: inherit;
          font-size: 10px;
          font-weight: 600;
          padding: 3px 6px;
          border-radius: 999px;
          cursor: pointer;
        }
        button:hover {
          background: rgba(255, 255, 255, 0.14);
          color: #ffffff;
        }
        button.active {
          background: rgba(56, 189, 248, 0.22);
          border-color: rgba(56, 189, 248, 0.55);
          color: #7dd3fc;
        }
        .close {
          padding: 3px 5px;
          border-color: transparent;
          background: transparent;
          color: #a1a1aa;
        }
      </style>
      <div class="hud" role="region" aria-label="Frontend Developer HUD" title="Frontend Dev HUD v2.2.0">
        <span class="env">${env.label}</span>
        <span class="sep">|</span>
        <span class="dot" data-el="dot"></span>
        <span class="bp" data-el="bp"></span>
        <span data-el="size"></span>
        <span class="dim" data-el="dpr"></span>
        <span class="overflow" data-el="overflow" hidden></span>
        <span class="sep">|</span>
        <button type="button" data-el="viewBtn" aria-label="Open Responsive Viewport Studio (Alt+Shift+V)" aria-pressed="false" title="Viewports (Alt+Shift+V)">View</button>
        <button type="button" data-el="outlineBtn" aria-label="Toggle layout outlines (Alt+Shift+O)" aria-pressed="false" title="Outlines (Alt+Shift+O)">Box</button>
        <button type="button" data-el="gridBtn" aria-label="Toggle 12-column grid (Alt+Shift+G)" aria-pressed="false" title="12-col grid (Alt+Shift+G)">Grid</button>
        <button type="button" class="close" data-el="closeBtn" aria-label="Hide Dev HUD (Alt+Shift+D)" title="Hide (Alt+Shift+D)">×</button>
      </div>
    `;

    els = {
      dot: shadowRoot.querySelector('[data-el="dot"]'),
      bp: shadowRoot.querySelector('[data-el="bp"]'),
      size: shadowRoot.querySelector('[data-el="size"]'),
      dpr: shadowRoot.querySelector('[data-el="dpr"]'),
      overflow: shadowRoot.querySelector('[data-el="overflow"]'),
      viewBtn: shadowRoot.querySelector('[data-el="viewBtn"]'),
      outlineBtn: shadowRoot.querySelector('[data-el="outlineBtn"]'),
      gridBtn: shadowRoot.querySelector('[data-el="gridBtn"]'),
      closeBtn: shadowRoot.querySelector('[data-el="closeBtn"]'),
    };

    els.viewBtn.addEventListener('click', toggleStudio);
    els.outlineBtn.addEventListener('click', () => setOutlines(!outlinesOn));
    els.gridBtn.addEventListener('click', () => setGrid(!gridOn));
    els.closeBtn.addEventListener('click', () => toggleHud(false));

    document.documentElement.appendChild(hostEl);
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    updateMetrics();
  }

  function unmountHud() {
    closeStudio();
    setOutlines(false);
    setGrid(false);
    window.removeEventListener('resize', scheduleUpdate);
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadowRoot = null;
      els = {};
    }
  }

  function toggleHud(nextState) {
    visible = typeof nextState === 'boolean' ? nextState : !visible;
    persistVisibility(visible);
    if (visible) mountHud();
    else unmountHud();
  }

  GM_registerMenuCommand('Toggle Dev HUD (Alt+Shift+D)', () => toggleHud());
  GM_registerMenuCommand('Open Viewport Studio (Alt+Shift+V)', toggleStudio);
  GM_registerMenuCommand('Toggle Layout Outlines (Alt+Shift+O)', () => {
    if (!visible) toggleHud(true);
    setOutlines(!outlinesOn);
  });
  GM_registerMenuCommand('Toggle 12-Col Grid (Alt+Shift+G)', () => {
    if (!visible) toggleHud(true);
    setGrid(!gridOn);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && studioOpen) {
      e.preventDefault();
      closeStudio();
      return;
    }
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toUpperCase();
    if (key === 'D') {
      e.preventDefault();
      toggleHud();
    } else if (key === 'V') {
      e.preventDefault();
      toggleStudio();
    } else if (key === 'O') {
      e.preventDefault();
      if (!visible) toggleHud(true);
      setOutlines(!outlinesOn);
    } else if (key === 'G') {
      e.preventDefault();
      if (!visible) toggleHud(true);
      setGrid(!gridOn);
    }
  });

  if (visible) {
    mountHud();
  }
})();
