// ==UserScript==
// @name         Frontend Dev HUD (Inspect + Viewports + Audit + Review)
// @namespace    https://github.com/imnakul/violetmonkey-userscripts
// @version      3.2.0
// @description  Frontend dev toolkit for any website (hidden until you turn it on with Alt+Shift+D). Collapsible side panel that survives reloads, element inspector with padding/margin/gap indicators, live tweaks by typing or with sliders, review notes, Copy for AI, synced Viewport Studio with switchable backgrounds, page audit, style summary, tab order and content stress test.
// @author       Nakul Srivastava
// @license      MIT
// @homepageURL  https://github.com/imnakul/violetmonkey-userscripts
// @supportURL   https://github.com/imnakul/violetmonkey-userscripts/issues
// @updateURL    https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js
// @downloadURL  https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/frontend-dev-hud.user.js
// @match        *://*/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  // Never mount inside iframes. The studio reaches into its own previews from the top page.
  if (window.top !== window.self) return;
  if (!document.body || !document.documentElement.style) return;

  const VERSION = '3.2.0';

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------

  const KEYS = {
    enabledHosts: 'vm_devhud_enabled_hosts',
    hiddenHosts: 'vm_devhud_hidden_hosts',
    theme: 'vm_devhud_studio_theme',
    prefs: 'vm_devhud_prefs',
    sites: 'vm_devhud_sites',
    review: 'vm_devhud_review',
    wallpaper: 'vm_devhud_wallpaper',
  };
  const SESSION_STUDIO = 'vm_devhud_studio_open';
  const POPUP_PREFIX = 'vm_vp_';
  const MAX_REVIEW_PAGES = 60;
  const MAX_SCAN = 8000;
  const MAX_LISTED = 40;

  const PRESETS = [
    { id: 'mobile', label: 'Mobile', w: 390, h: 844, kind: 'phone' },
    { id: 'mobile-s', label: 'Small', w: 375, h: 667, kind: 'phone' },
    { id: 'tablet', label: 'Tablet', w: 768, h: 1024, kind: 'tablet' },
    { id: 'laptop', label: 'Laptop', w: 1024, h: 768, kind: 'window' },
    { id: 'desktop', label: 'Desktop', w: 1280, h: 800, kind: 'window' },
    { id: 'macbook', label: 'Macbook', w: 1400, h: 900, kind: 'window' },
    { id: 'wide', label: 'Wide', w: 1440, h: 900, kind: 'window' },
    { id: 'showcase', label: 'Showcase', w: 1440, h: 960, kind: 'window' },
  ];
  const MAX_SIDE_BY_SIDE = 4;

  const BACKGROUNDS = [
    { id: 'graphite', label: 'Graphite' },
    { id: 'paper', label: 'Warm paper' },
    { id: 'dots', label: 'Dot grid' },
    { id: 'gradient', label: 'Soft gradient' },
    { id: 'spotlight', label: 'Spotlight' },
    { id: 'plain', label: 'Plain (off)' },
    { id: 'image', label: 'My image' },
  ];

  const TABS = [
    { id: 'inspect', label: 'Inspect' },
    { id: 'tweak', label: 'Tweak' },
    { id: 'viewports', label: 'Viewports' },
    { id: 'audit', label: 'Audit' },
    { id: 'review', label: 'Review' },
  ];

  const DEFAULT_PREFS = {
    everywhere: false,
    side: 'right',
    tab: 'inspect',
    spacingBase: 4,
    tweakMode: 'written',
    guides: false, // colour padding and margin on the page while tweaking
    bg: 'graphite',
    blur: 24,
    brightness: 70,
    frames: false,
    fit: true,
    rotated: false,
    mode: 'single',
    single: { id: 'mobile', w: 390, h: 844 },
    multi: ['mobile', 'tablet', 'desktop'],
    syncScroll: true,
    syncClick: true,
    syncType: true,
    colors: [],
  };

  // Space each device frame adds around the preview: top, side, bottom.
  const FRAME_SPACE = {
    none: { t: 0, s: 0, b: 0 },
    phone: { t: 10, s: 10, b: 10 },
    tablet: { t: 14, s: 14, b: 14 },
    window: { t: 28, s: 0, b: 0 },
  };

  const SIDES = ['top', 'right', 'bottom', 'left'];

  const COMPARE_PROPS = [
    'width', 'height', 'display', 'position',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'row-gap', 'column-gap', 'align-items', 'justify-content',
    'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
    'text-transform', 'text-align', 'color', 'background-color', 'background-image',
    'border-top-width', 'border-top-style', 'border-top-color',
    'border-top-left-radius', 'box-shadow', 'opacity', 'cursor',
  ];

  const ICONS = {
    inspect: ['M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z', 'M13 13l6 6'],
    viewports: ['M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 21h8', 'M12 17v4'],
    audit: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'M22 4L12 14.01l-3-3'],
    review: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
    panel: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M15 3v18'],
    collapse: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
    swap: ['M8 3L4 7l4 4', 'M4 7h16', 'M16 21l4-4-4-4', 'M20 17H4'],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
    dropper: ['M2 22l1-1h3l9-9', 'M3 21v-3l9-9', 'M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4z'],
    external: ['M15 3h6v6', 'M10 14L21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
    reload: ['M23 4v6h-6', 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10'],
    rotate: ['M12 5H6a2 2 0 0 0-2 2v3', 'M9 8l3-3-3-3', 'M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2'],
    chevron: ['M9 6l6 6-6 6'],
    outlines: ['M3 3h18v18H3z', 'M8 8h8v8H8z'],
    grid: ['M3 3h18v18H3z', 'M9 3v18', 'M15 3v18'],
    up: ['M12 19V5', 'M5 12l7-7 7 7'],
    check: ['M20 6L9 17l-5-5'],
    sun: ['M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z', 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41'],
    moon: ['M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z'],
  };

  // ---------------------------------------------------------------------------
  // Storage
  // ---------------------------------------------------------------------------

  const host = location.hostname || 'local-file';
  const isPopup = String(window.name || '').startsWith(POPUP_PREFIX);

  function readObject(key) {
    const value = GM_getValue(key, null);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function readList(key) {
    const value = GM_getValue(key, []);
    return Array.isArray(value) ? value : [];
  }

  let prefs = { ...DEFAULT_PREFS, ...readObject(KEYS.prefs) };
  let theme = GM_getValue(KEYS.theme, 'dark') === 'light' ? 'light' : 'dark';

  // Re-read before writing so two open tabs don't overwrite each other's settings.
  function setPref(name, value) {
    prefs[name] = value;
    GM_setValue(KEYS.prefs, { ...readObject(KEYS.prefs), [name]: value });
  }

  function readSite() {
    const site = readObject(KEYS.sites)[host];
    return site && typeof site === 'object' ? site : {};
  }

  function setSite(name, value) {
    if (isPopup) return;
    const all = readObject(KEYS.sites);
    all[host] = { ...(all[host] || {}), [name]: value };
    GM_setValue(KEYS.sites, all);
  }

  function toggleInList(key, on) {
    const list = new Set(readList(key));
    if (on) list.add(host);
    else list.delete(host);
    GM_setValue(key, Array.from(list));
  }

  function isEnabledHere() {
    if (readList(KEYS.enabledHosts).includes(host)) return true;
    return Boolean(prefs.everywhere) && !readList(KEYS.hiddenHosts).includes(host);
  }

  function rememberVisible(on) {
    toggleInList(KEYS.enabledHosts, on);
    toggleInList(KEYS.hiddenHosts, !on);
  }

  function pageKey() {
    return location.origin + location.pathname;
  }

  function loadReview() {
    const page = readObject(KEYS.review)[pageKey()] || {};
    return {
      key: pageKey(),
      notes: Array.isArray(page.notes) ? page.notes : [],
      changes: Array.isArray(page.changes) ? page.changes : [],
    };
  }

  function saveReview() {
    const all = readObject(KEYS.review);
    if (!review.notes.length && !review.changes.length) {
      delete all[review.key];
    } else {
      all[review.key] = { notes: review.notes, changes: review.changes, at: Date.now() };
      const keys = Object.keys(all);
      if (keys.length > MAX_REVIEW_PAGES) {
        keys
          .sort((a, b) => (all[a].at || 0) - (all[b].at || 0))
          .slice(0, keys.length - MAX_REVIEW_PAGES)
          .forEach((k) => delete all[k]);
      }
    }
    GM_setValue(KEYS.review, all);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const site = readSite();
  let visible = isEnabledHere();
  let view = !isPopup && site.view === 'panel' ? 'panel' : 'pill';
  let outlinesOn = Boolean(site.outlines);
  let gridOn = Boolean(site.grid);
  let review = loadReview();

  let hostEl = null;
  let root = null; // themed wrapper inside the shadow root
  let ui = {};

  let studioOpen = false;
  let panes = [];
  let leader = null; // the preview you're currently using
  let paneSizes = {}; // sizes changed by dragging, side-by-side mode
  let prevBodyOverflow = '';

  let inspecting = false;
  let hoverEl = null;
  let pins = [];
  let flash = null;
  let sideModes = {}; // how padding and margin sliders are split, until you pick another element
  let tabOrderOn = false;
  let tabEls = [];
  let stressMode = '';
  let audit = { status: 'idle' };
  let auditRun = 0;

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  // Listeners look their handler up here, so updating a control in place can swap it.
  const handlers = new WeakMap();

  function runHandler(e) {
    const own = handlers.get(e.currentTarget);
    if (own && own[e.type]) own[e.type](e);
  }

  function setHandlers(el, own) {
    handlers.set(el, own);
    for (const type of Object.keys(own)) el.addEventListener(type, runHandler);
  }

  // Marks elements that code keeps a reference to. They are swapped whole, never updated in place.
  const live = new WeakSet();
  function keep(el) {
    live.add(el);
    return el;
  }

  // Builds elements without innerHTML, which strict sites block (Trusted Types).
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    const own = {};
    for (const [key, value] of Object.entries(props || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (key.startsWith('on')) own[key.slice(2)] = value;
      else if (key === 'style') {
        for (const [p, v] of Object.entries(value)) el.style.setProperty(p, v);
      } else if (key === 'value') el.value = value;
      else el.setAttribute(key, value === true ? '' : String(value));
    }
    setHandlers(el, own);
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      el.append(child.nodeType ? child : String(child));
    }
    return el;
  }

  function icon(name, size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const attrs = {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    };
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
    for (const d of ICONS[name]) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  // Constructed stylesheets keep working on sites whose CSP blocks inline <style>.
  function addSheet(target, css) {
    const doc = target.nodeType === 9 ? target : target.ownerDocument;
    try {
      const Sheet = doc.defaultView.CSSStyleSheet;
      const sheet = new Sheet();
      sheet.replaceSync(css);
      target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
      return () => {
        target.adoptedStyleSheets = [...target.adoptedStyleSheets].filter((s) => s !== sheet);
      };
    } catch {
      const style = doc.createElement('style');
      style.textContent = css;
      (target.nodeType === 9 ? target.head || target.documentElement : target).appendChild(style);
      return () => style.remove();
    }
  }

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const px = (value) => Number.parseFloat(value) || 0;
  const round = (n) => Math.round(n * 10) / 10;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const newId = () => Math.random().toString(36).slice(2, 9);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
  const reducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function styleOf(el) {
    return el.ownerDocument.defaultView.getComputedStyle(el);
  }

  function isLive(el) {
    return Boolean(el && el.isConnected && el.ownerDocument.defaultView);
  }

  function isOwnUi(event) {
    return Boolean(hostEl) && event.composedPath().includes(hostEl);
  }

  // With a button, the confirmation shows on the button itself. Otherwise it's a toast.
  function copyText(text, message, el) {
    const done = () => {
      if (el) showCopied(el, message);
      else toast(message);
    };
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text/plain');
      done();
      return;
    }
    if (!navigator.clipboard) {
      toast("Couldn't copy. This page blocks clipboard access.");
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(done, () => toast("Couldn't copy. This page blocks clipboard access."));
  }

  const copiedTimers = new WeakMap();
  function showCopied(el, message) {
    clearTimeout(copiedTimers.get(el));
    el.dataset.copied = '';
    if (ui.say) ui.say.textContent = message;
    copiedTimers.set(el, setTimeout(() => {
      delete el.dataset.copied;
      if (ui.say) ui.say.textContent = '';
    }, 1500));
  }

  let toastTimer = 0;
  let toastLeft = 0;
  let toastFrom = 0;
  function toast(message, action) {
    if (!ui.toast) return;
    ui.toast.replaceChildren(
      h('span', {}, message),
      action
        ? h('button', { type: 'button', class: 'btn small', onclick: () => { hideToast(); action.run(); } }, action.label)
        : ''
    );
    ui.toast.classList.add('show');
    toastLeft = action ? 7000 : 2600;
    runToast();
  }

  function runToast() {
    clearTimeout(toastTimer);
    toastTimer = 0;
    if (!toastLeft || document.hidden) return;
    toastFrom = Date.now();
    toastTimer = setTimeout(hideToast, toastLeft);
  }

  // Time stops while you point at the toast or look at another tab, so Undo can't slip away.
  function holdToast() {
    if (!toastTimer) return;
    clearTimeout(toastTimer);
    toastTimer = 0;
    toastLeft = Math.max(1500, toastLeft - (Date.now() - toastFrom));
  }

  function onPageShown() {
    if (document.hidden) holdToast();
    else runToast();
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = 0;
    toastLeft = 0;
    if (ui.toast) ui.toast.classList.remove('show');
  }

  // --- Tooltips: a short wait for the first one, none for its neighbours ---

  const TIP_WAIT = 450;
  let tipTimer = 0;
  let tipOwner = null;
  let tipClosedAt = 0;

  function hideTip() {
    clearTimeout(tipTimer);
    if (!ui.hint || !ui.hint.classList.contains('show')) return;
    ui.hint.classList.remove('show');
    tipClosedAt = Date.now();
  }

  function showTip(el, instant) {
    if (!ui.hint || !el.isConnected) return;
    const { tip, keys } = el.dataset;
    ui.hint.replaceChildren(h('span', {}, tip), keys ? h('kbd', {}, keys) : '');
    ui.hint.toggleAttribute('data-instant', instant);
    const box = el.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: hgt } = ui.hint;
    const above = box.top - hgt - 6 >= 8;
    const middle = box.left + box.width / 2;
    const left = clamp(middle - w / 2, 8, Math.max(8, window.innerWidth - w - 8));
    ui.hint.style.left = `${left}px`;
    ui.hint.style.top = `${above ? box.top - hgt - 6 : box.bottom + 6}px`;
    ui.hint.style.transformOrigin = `${middle - left}px ${above ? '100%' : '0'}`;
    ui.hint.classList.add('show');
  }

  function wantTip(e) {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (el === tipOwner) return;
    hideTip();
    tipOwner = el;
    if (!el || (e.type === 'focusin' && !el.matches(':focus-visible'))) return;
    if (Date.now() - tipClosedAt < 300) showTip(el, true);
    else tipTimer = setTimeout(() => showTip(el, false), TIP_WAIT);
  }

  function leaveTip(e) {
    if (e.relatedTarget && root && root.contains(e.relatedTarget)) return;
    hideTip();
    tipOwner = null;
  }

  // ---------------------------------------------------------------------------
  // Page info
  // ---------------------------------------------------------------------------

  function getEnv() {
    if (
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|local-file)$/.test(host) ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(host)
    ) {
      return 'LOCAL';
    }
    if (/\.(vercel|netlify|pages)\.(app|dev)$/i.test(host)) return 'PREVIEW';
    if (/(^|\.)(staging|stg|dev|qa)\./i.test(host)) return 'STAGING';
    return 'LIVE';
  }

  function getBreakpoint(width) {
    if (width >= 1536) return { name: '2XL', color: '#c084fc' };
    if (width >= 1280) return { name: 'XL', color: '#60a5fa' };
    if (width >= 1024) return { name: 'LG', color: '#34d399' };
    if (width >= 768) return { name: 'MD', color: '#fbbf24' };
    if (width >= 640) return { name: 'SM', color: '#f472b6' };
    return { name: 'BASE', color: '#94a3b8' };
  }

  function overflowAmount(doc) {
    const el = doc.documentElement;
    return Math.max(0, el.scrollWidth - el.clientWidth);
  }

  // ---------------------------------------------------------------------------
  // Colours
  // ---------------------------------------------------------------------------

  const colorCache = new Map();
  let colorCtx = null;

  // Returns {r,g,b,a}. Newer formats such as oklch() are converted by drawing one pixel.
  function parseColor(value) {
    if (!value) return null;
    if (colorCache.has(value)) return colorCache.get(value);
    let result = null;
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+)(%?))?\s*\)$/i.exec(value);
    if (m) {
      const alpha = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
      result = { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: alpha };
    } else if (value === 'transparent') {
      result = { r: 0, g: 0, b: 0, a: 0 };
    } else {
      try {
        if (!colorCtx) {
          const canvas = document.createElement('canvas');
          canvas.width = 1;
          canvas.height = 1;
          colorCtx = canvas.getContext('2d', { willReadFrequently: true });
        }
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = value;
        colorCtx.fillRect(0, 0, 1, 1);
        const d = colorCtx.getImageData(0, 0, 1, 1).data;
        result = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
      } catch {
        result = null;
      }
    }
    if (colorCache.size > 2000) colorCache.clear();
    colorCache.set(value, result);
    return result;
  }

  function toHex(c) {
    if (!c) return '';
    const part = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
    const base = `#${part(c.r)}${part(c.g)}${part(c.b)}`;
    return c.a < 1 ? base + part(c.a * 255) : base;
  }

  function blend(top, bottom) {
    const mix = (a, b) => a * top.a + b * (1 - top.a);
    return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
  }

  function luminance(c) {
    const f = (n) => {
      const v = n / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }

  function contrastRatio(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  // Background actually behind the text. Null when an image or gradient makes it unknowable.
  function backgroundBehind(el) {
    const layers = [];
    for (let node = el; node; node = node.parentElement) {
      const cs = styleOf(node);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = parseColor(cs.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    return layers.reverse().reduce((under, c) => blend(c, under), { r: 255, g: 255, b: 255, a: 1 });
  }

  function contrastOf(el) {
    const cs = styleOf(el);
    const text = parseColor(cs.color);
    const bg = backgroundBehind(el);
    if (!text || !bg) return null;
    const size = px(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const needed = large ? 3 : 4.5;
    // Round down so 4.48 never reads as a passing 4.5.
    const ratio = Math.floor(contrastRatio(blend(text, bg), bg) * 100) / 100;
    return { ratio, needed, pass: ratio >= needed, text: toHex(blend(text, bg)), bg: toHex(bg) };
  }

  // ---------------------------------------------------------------------------
  // Describing elements
  // ---------------------------------------------------------------------------

  function classList(el) {
    return (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  }

  function nameOf(el) {
    const tag = el.tagName.toLowerCase();
    if (el.id && el.id.length < 30) return `${tag}#${el.id}`;
    const classes = classList(el).filter((c) => c.length < 24 && !/[[\]:/]/.test(c)).slice(0, 2);
    return classes.length ? `${tag}.${classes.join('.')}` : tag;
  }

  function textOf(el, max = 60) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }

  function cssEscape(value) {
    return window.CSS && CSS.escape ? CSS.escape(value) : value.replace(/[^\w-]/g, '\\$&');
  }

  function cssPath(el) {
    const doc = el.ownerDocument;
    const unique = (selector) => {
      try {
        return doc.querySelectorAll(selector).length === 1;
      } catch {
        return false;
      }
    };
    // Generated ids change between renders, so they make poor addresses.
    const byId = (node) => {
      if (!node.id || /[:«»]|_r_|\d{3,}/.test(node.id)) return '';
      const selector = `#${cssEscape(node.id)}`;
      return unique(selector) ? selector : '';
    };
    for (const attr of ['data-testid', 'data-test', 'data-cy']) {
      const value = el.getAttribute(attr);
      const selector = value ? `[${attr}="${value.replace(/["\\]/g, '\\$&')}"]` : '';
      if (selector && unique(selector)) return selector;
    }
    const parts = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const id = byId(node);
      if (id) {
        parts.unshift(id);
        break;
      }
      const tag = node.tagName.toLowerCase();
      if (node === doc.body || node === doc.documentElement) {
        parts.unshift(tag);
        break;
      }
      const twins = node.parentElement
        ? Array.from(node.parentElement.children).filter((c) => c.tagName === node.tagName)
        : [node];
      parts.unshift(twins.length > 1 ? `${cssEscape(tag)}:nth-of-type(${twins.indexOf(node) + 1})` : cssEscape(tag));
    }
    return parts.join(' > ');
  }

  function findIn(doc, selector) {
    try {
      return doc.querySelector(selector);
    } catch {
      return null;
    }
  }

  // React keeps the component on the element; readable names only exist in dev builds.
  function componentOf(el) {
    try {
      const key = Object.keys(el).find((k) => /^__react(Fiber|InternalInstance)\$/.test(k));
      let fiber = key ? el[key] : null;
      for (let i = 0; fiber && i < 40; i += 1, fiber = fiber.return) {
        const type = fiber.type;
        const name =
          typeof type === 'function'
            ? type.displayName || type.name
            : type && typeof type === 'object'
              ? type.displayName || (type.render && type.render.name) || (type.type && type.type.name)
              : '';
        if (name && name.length > 2 && !/^(Slot|Primitive|Fragment|Suspense)/.test(name)) return name;
      }
    } catch {
      /* not a React page, or the site hides it */
    }
    return '';
  }

  function boxOf(el) {
    const cs = styleOf(el);
    const read = (name, suffix = '') =>
      Object.fromEntries(SIDES.map((s) => [s, px(cs.getPropertyValue(`${name}-${s}${suffix}`))]));
    const margin = read('margin');
    if (cs.display === 'inline') {
      margin.top = 0;
      margin.bottom = 0;
    }
    return { margin, padding: read('padding'), border: read('border', '-width'), cs };
  }

  function sidesText(box) {
    const { top, right, bottom, left } = box;
    if (top === bottom && left === right) {
      return top === left ? `${round(top)}px` : `${round(top)}px ${round(left)}px`;
    }
    return SIDES.map((s) => `${round(box[s])}px`).join(' ');
  }

  // --- Tailwind ---

  const TW_FONT = { 12: 'xs', 14: 'sm', 16: 'base', 18: 'lg', 20: 'xl', 24: '2xl', 30: '3xl', 36: '4xl', 48: '5xl', 60: '6xl', 72: '7xl' };
  const TW_WEIGHT = { 100: 'thin', 200: 'extralight', 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold', 900: 'black' };
  // 2px and 4px have different names in Tailwind 3 and 4, so they stay as exact values.
  const TW_RADIUS = { 0: 'none', 6: 'md', 8: 'lg', 12: 'xl', 16: '2xl', 24: '3xl' };

  function twSpace(prefix, value) {
    const sign = value < 0 ? '-' : '';
    const n = Math.abs(value);
    if (n === 1) return `${sign}${prefix}-px`;
    if (n % 2 === 0 && n <= 384) return `${sign}${prefix}-${n / 4}`;
    return `${sign}${prefix}-[${round(n)}px]`;
  }

  function twSides(prefix, box) {
    const has = (s) => box[s] !== undefined;
    const { top, right, bottom, left } = box;
    if (SIDES.every(has) && top === right && right === bottom && bottom === left) return [twSpace(prefix, top)];
    const out = [];
    if (has('left') && left === right) out.push(twSpace(`${prefix}x`, left));
    else {
      if (has('left')) out.push(twSpace(`${prefix}l`, left));
      if (has('right')) out.push(twSpace(`${prefix}r`, right));
    }
    if (has('top') && top === bottom) out.push(twSpace(`${prefix}y`, top));
    else {
      if (has('top')) out.push(twSpace(`${prefix}t`, top));
      if (has('bottom')) out.push(twSpace(`${prefix}b`, bottom));
    }
    return out;
  }

  // values: { 'padding-top': '12px', color: '#fff' … } → Tailwind classes
  function toTailwind(values) {
    const out = [];
    for (const name of ['padding', 'margin']) {
      const box = {};
      for (const s of SIDES) {
        if (values[`${name}-${s}`] !== undefined) box[s] = px(values[`${name}-${s}`]);
      }
      if (Object.keys(box).length) out.push(...twSides(name[0], box));
    }
    const lookup = (value, map, prefix) => (map[value] !== undefined ? `${prefix}-${map[value]}` : '');
    if (values.gap !== undefined) out.push(twSpace('gap', px(values.gap)));
    if (values['border-radius'] !== undefined) {
      const r = px(values['border-radius']);
      out.push(r >= 999 ? 'rounded-full' : lookup(r, TW_RADIUS, 'rounded') || `rounded-[${round(r)}px]`);
    }
    if (values['font-size'] !== undefined) {
      const f = px(values['font-size']);
      out.push(lookup(f, TW_FONT, 'text') || `text-[${round(f)}px]`);
    }
    if (values['font-weight'] !== undefined) {
      out.push(lookup(values['font-weight'], TW_WEIGHT, 'font') || `font-[${values['font-weight']}]`);
    }
    if (values['line-height'] !== undefined) out.push(twSpace('leading', px(values['line-height'])));
    if (values.color !== undefined) out.push(`text-[${values.color}]`);
    if (values['background-color'] !== undefined) out.push(`bg-[${values['background-color']}]`);
    return out;
  }

  function spacingClasses(el) {
    const { padding, margin, cs } = boxOf(el);
    const out = [];
    if (SIDES.some((s) => padding[s])) out.push(...twSides('p', padding));
    if (SIDES.some((s) => margin[s]) && !autoMargins(el).size) out.push(...twSides('m', margin));
    if (/flex|grid/.test(cs.display) && px(cs.columnGap)) out.push(twSpace('gap', px(cs.columnGap)));
    return out.filter((c) => !/-0$/.test(c));
  }

  // --- Spacing check ---

  // Browsers report `auto` margins as a pixel value, which would be flagged by mistake.
  function autoMargins(el) {
    const auto = new Set();
    if (typeof el.computedStyleMap === 'function') {
      const map = el.computedStyleMap();
      for (const s of SIDES) {
        if (String(map.get(`margin-${s}`)) === 'auto') auto.add(s);
      }
      return auto;
    }
    const cs = styleOf(el);
    const left = px(cs.marginLeft);
    if (left > 0 && Math.abs(left - px(cs.marginRight)) < 1 && left % 4 !== 0) {
      auto.add('left');
      auto.add('right');
    }
    return auto;
  }

  function isOffScale(value, base) {
    const n = Math.abs(value);
    if (n <= 2) return false; // hairline nudges are deliberate
    const rest = n % base;
    return Math.min(rest, base - rest) > 0.05;
  }

  function offScaleSpacing(el) {
    const base = prefs.spacingBase;
    const { padding, margin, cs } = boxOf(el);
    const auto = autoMargins(el);
    const found = [];
    for (const s of SIDES) {
      if (isOffScale(padding[s], base)) found.push({ prop: `${s} padding`, value: round(padding[s]) });
      if (!auto.has(s) && isOffScale(margin[s], base)) found.push({ prop: `${s} margin`, value: round(margin[s]) });
    }
    if (/flex|grid/.test(cs.display)) {
      if (isOffScale(px(cs.rowGap), base)) found.push({ prop: 'row gap', value: round(px(cs.rowGap)) });
      if (isOffScale(px(cs.columnGap), base)) found.push({ prop: 'column gap', value: round(px(cs.columnGap)) });
    }
    return found;
  }

  function viewportText(doc) {
    const win = doc.defaultView || window;
    return `${win.innerWidth}×${win.innerHeight} (${getBreakpoint(win.innerWidth).name})`;
  }

  function safeHtml(el, max = 1500) {
    const clone = el.cloneNode(true);
    const inputs = [clone, ...clone.querySelectorAll('input')].filter((n) => n.tagName === 'INPUT');
    for (const input of inputs) {
      if (/^(password|hidden)$/i.test(input.type)) input.removeAttribute('value');
    }
    const html = clone.outerHTML;
    return html.length > max ? `${html.slice(0, max)}\n<!-- shortened -->` : html;
  }

  function describeForAi(el) {
    const { margin, padding, border, cs } = boxOf(el);
    const rect = el.getBoundingClientRect();
    const contrast = contrastOf(el);
    const component = componentOf(el);
    const classes = spacingClasses(el);
    const off = offScaleSpacing(el);
    const text = textOf(el);
    const lines = [
      `## Element: \`${nameOf(el)}\`${text ? ` ("${text}")` : ''}`,
      '',
      `- Page: ${el.ownerDocument.location.href}`,
      `- Viewport: ${viewportText(el.ownerDocument)}`,
      component ? `- React component: ${component}` : null,
      `- Selector: \`${cssPath(el)}\``,
      `- Size: ${round(rect.width)}×${round(rect.height)}px, display ${cs.display}, position ${cs.position}`,
      `- Padding: ${sidesText(padding)}`,
      `- Margin: ${sidesText(margin)}`,
      SIDES.some((s) => border[s]) && `- Border: ${sidesText(border)} ${cs.borderTopStyle} ${toHex(parseColor(cs.borderTopColor))}`,
      /flex|grid/.test(cs.display) && `- Gap: ${cs.rowGap} ${cs.columnGap}`,
      `- Radius: ${cs.borderTopLeftRadius}`,
      `- Font: ${cs.fontSize}/${cs.lineHeight}, weight ${cs.fontWeight}, ${cs.fontFamily}`,
      `- Text colour: ${toHex(parseColor(cs.color))}, background: ${toHex(parseColor(cs.backgroundColor)) || 'none'}`,
      contrast && `- Contrast: ${contrast.ratio}:1 (needs ${contrast.needed}:1)`,
      cs.boxShadow !== 'none' && `- Shadow: ${cs.boxShadow}`,
      classes.length && `- Spacing as Tailwind: \`${classes.join(' ')}\``,
      off.length && `- Off the ${prefs.spacingBase}px scale: ${off.map((o) => `${o.prop} ${o.value}px`).join(', ')}`,
      '',
      '```html',
      safeHtml(el),
      '```',
    ];
    return lines.filter((l) => l !== false && l !== undefined && l !== null && l !== 0).join('\n');
  }

  // ---------------------------------------------------------------------------
  // Documents we work on: the page itself, or the studio previews
  // ---------------------------------------------------------------------------

  function activeDocs() {
    if (!studioOpen) return [document];
    return panes.filter((p) => p.doc).map((p) => p.doc);
  }

  function mainDoc() {
    if (!studioOpen) return document;
    if (leader && leader.doc) return leader.doc;
    const docs = activeDocs();
    return docs[0] || document;
  }

  function paneOf(doc) {
    return panes.find((p) => p.doc === doc) || null;
  }

  // Where a document sits on screen, and how much it is scaled.
  function frameOf(doc) {
    if (doc === document) return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, scale: 1 };
    const pane = paneOf(doc);
    if (!pane) return null;
    const r = pane.iframe.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, scale: pane.scale };
  }

  function twinsOf(el) {
    const others = activeDocs().filter((d) => d !== el.ownerDocument);
    if (!others.length) return [];
    const selector = cssPath(el);
    return others.map((d) => findIn(d, selector)).filter((t) => t && t.tagName === el.tagName);
  }

  // --- Outlines, grid and the inspect cursor, applied to every active document ---

  const docEffects = new WeakMap();

  const EFFECT_CSS = {
    outlines: `
      *:not(#vm-devhud-host):not(#vm-devhud-grid):not(#vm-devhud-grid *) { outline: 1px solid rgba(56, 189, 248, 0.35) !important; }
      header, nav, main, section, article, aside, footer { outline: 1px solid rgba(251, 191, 36, 0.55) !important; }`,
    cursor: '*:not(#vm-devhud-host) { cursor: crosshair !important; }',
  };

  function syncDocEffects() {
    const wanted = { outlines: visible && outlinesOn, cursor: visible && inspecting };
    for (const doc of new Set([document, ...activeDocs()])) {
      const state = docEffects.get(doc) || {};
      docEffects.set(doc, state);
      for (const name of Object.keys(wanted)) {
        if (wanted[name] && !state[name]) state[name] = addSheet(doc, EFFECT_CSS[name]);
        else if (!wanted[name] && state[name]) {
          state[name]();
          state[name] = null;
        }
      }
      const grid = doc.getElementById('vm-devhud-grid');
      if (visible && gridOn && !grid) doc.documentElement.appendChild(buildGrid(doc));
      else if (!(visible && gridOn) && grid) grid.remove();
    }
  }

  function buildGrid(doc) {
    const grid = doc.createElement('div');
    grid.id = 'vm-devhud-grid';
    grid.setAttribute('aria-hidden', 'true');
    Object.assign(grid.style, {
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
      const col = doc.createElement('div');
      col.style.background = 'rgba(244, 63, 94, 0.08)';
      col.style.borderLeft = '1px solid rgba(244, 63, 94, 0.22)';
      col.style.borderRight = '1px solid rgba(244, 63, 94, 0.22)';
      grid.appendChild(col);
    }
    return grid;
  }

  function setOutlines(on) {
    outlinesOn = on;
    setSite('outlines', on);
    syncDocEffects();
    renderAll();
  }

  function setGrid(on) {
    gridOn = on;
    setSite('grid', on);
    syncDocEffects();
    renderAll();
  }

  // ---------------------------------------------------------------------------
  // Live tweaks
  // ---------------------------------------------------------------------------

  const originalInline = new WeakMap(); // element → { prop: { value, priority } }
  const changeEls = new Map(); // change id → element

  function applyStyle(el, prop, value) {
    const saved = originalInline.get(el) || {};
    if (!saved[prop]) {
      saved[prop] = { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
      originalInline.set(el, saved);
    }
    el.style.setProperty(prop, value, 'important');
  }

  function restoreStyle(el, prop) {
    const saved = (originalInline.get(el) || {})[prop];
    if (saved && saved.value) el.style.setProperty(prop, saved.value, saved.priority);
    else el.style.removeProperty(prop);
    if (saved) delete originalInline.get(el)[prop];
  }

  function changeFor(el, create) {
    const selector = cssPath(el);
    let change = review.changes.find((c) => c.selector === selector);
    if (!change && create) {
      change = { id: newId(), selector, name: nameOf(el), component: componentOf(el), viewport: viewportText(el.ownerDocument), props: {} };
      review.changes.push(change);
    }
    if (change) changeEls.set(change.id, el);
    return change;
  }

  // `dragging` applies the value but leaves saving and tidying up to the end of the drag.
  function tweak(el, prop, value, dragging) {
    const change = changeFor(el, true);
    if (!change.props[prop]) change.props[prop] = { from: readTweakable(el, prop), to: value };
    change.props[prop].to = value;
    const targets = [el, ...twinsOf(el)];
    if (change.props[prop].from === value && !dragging) {
      targets.forEach((t) => restoreStyle(t, prop));
      delete change.props[prop];
      if (!Object.keys(change.props).length) review.changes = review.changes.filter((c) => c !== change);
    } else {
      targets.forEach((t) => applyStyle(t, prop, value));
    }
    flash = null;
    markDirty();
    if (dragging) return;
    saveReview();
    renderCounts();
  }

  function readTweakable(el, prop) {
    const cs = styleOf(el);
    if (prop === 'color' || prop === 'background-color') {
      const c = parseColor(cs.getPropertyValue(prop));
      return c && c.a > 0 ? toHex(c) : 'transparent';
    }
    if (prop === 'border-radius') return cs.borderTopLeftRadius || '0px';
    if (prop === 'gap') return cs.columnGap === 'normal' ? '0px' : cs.columnGap;
    return cs.getPropertyValue(prop);
  }

  function changeTargets(change) {
    const docs = activeDocs();
    const known = changeEls.get(change.id);
    const found = docs.map((d) => findIn(d, change.selector)).filter(Boolean);
    if (isLive(known) && !found.includes(known)) found.push(known);
    return found;
  }

  function revertChange(change) {
    for (const el of changeTargets(change)) {
      Object.keys(change.props).forEach((prop) => restoreStyle(el, prop));
    }
    review.changes = review.changes.filter((c) => c !== change);
    changeEls.delete(change.id);
    saveReview();
    markDirty();
  }

  function reapplyChanges() {
    let missing = 0;
    for (const change of review.changes) {
      const targets = changeTargets(change);
      if (!targets.length) missing += 1;
      for (const el of targets) {
        for (const [prop, v] of Object.entries(change.props)) applyStyle(el, prop, v.to);
      }
    }
    markDirty();
    toast(missing ? `Reapplied. ${plural(missing, 'element')} not found on the page.` : 'Changes reapplied');
  }

  function toValues(change) {
    return Object.fromEntries(Object.entries(change.props).map(([p, v]) => [p, v.to]));
  }

  function changesAsCss() {
    return review.changes
      .map((c) => `/* ${c.name} */\n${c.selector} {\n${Object.entries(c.props).map(([p, v]) => `  ${p}: ${v.to};`).join('\n')}\n}`)
      .join('\n\n');
  }

  function changesAsTailwind() {
    return review.changes.map((c) => `${c.name}: ${toTailwind(toValues(c)).join(' ')}`).join('\n');
  }

  function reviewAsPrompt() {
    const lines = [`Please apply this UI review to ${review.key}.`];
    const where = (item) =>
      [`   - Element: \`${item.name}\`${item.text ? ` ("${item.text}")` : ''}`,
        item.component ? `   - React component: ${item.component}` : null,
        `   - Selector: \`${item.selector}\``,
        `   - Seen at: ${item.viewport}`].filter(Boolean);
    if (review.notes.length) {
      lines.push('', '## Notes', '');
      review.notes.forEach((n, i) => lines.push(`${i + 1}. ${n.comment}`, ...where(n)));
    }
    if (review.changes.length) {
      lines.push('', '## Style changes', '', "Use the project's existing tokens or classes where they match.", '');
      review.changes.forEach((c, i) => {
        lines.push(`${i + 1}. Update these styles:`, ...where(c));
        for (const [p, v] of Object.entries(c.props)) lines.push(`   - ${p}: ${v.from} → ${v.to}`);
        lines.push(`   - Tailwind equivalent: \`${toTailwind(toValues(c)).join(' ')}\``);
      });
    }
    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Review notes
  // ---------------------------------------------------------------------------

  function addNote(el, comment) {
    review.notes.push({
      id: newId(),
      comment,
      selector: cssPath(el),
      name: nameOf(el),
      text: textOf(el),
      component: componentOf(el),
      viewport: viewportText(el.ownerDocument),
    });
    saveReview();
    renderCounts();
    markDirty();
    toast(`Note ${review.notes.length} saved`);
  }

  function removeNote(note) {
    const index = review.notes.indexOf(note);
    const owner = review;
    owner.notes.splice(index, 1);
    saveReview();
    renderAll();
    toast('Note deleted', {
      label: 'Undo',
      run: () => {
        if (review !== owner) return;
        review.notes.splice(index, 0, note);
        saveReview();
        renderAll();
      },
    });
  }

  const noteLookups = new WeakMap(); // document → Map(note id → { el, at })

  function findNoteEl(note, doc) {
    let lookups = noteLookups.get(doc);
    if (!lookups) noteLookups.set(doc, (lookups = new Map()));
    const last = lookups.get(note.id);
    if (last && (isLive(last.el) || Date.now() - last.at < 1000)) return isLive(last.el) ? last.el : null;
    const el = findIn(doc, note.selector);
    lookups.set(note.id, { el, at: Date.now() });
    return el;
  }

  // ---------------------------------------------------------------------------
  // Content stress test
  // ---------------------------------------------------------------------------

  let stressed = []; // [{ node, before, after }]

  function resetStress() {
    for (const { node, before, after } of stressed) {
      if (node.nodeValue === after) node.nodeValue = before; // skip text the app has since changed
    }
    stressed = [];
    stressMode = '';
  }

  function stressText(text, mode) {
    const clean = text.trim();
    if (mode === 'empty') return '';
    if (mode === 'short') return Array.from(clean).slice(0, 2).join('');
    return Array.from({ length: Math.max(3, Math.ceil(24 / clean.length)) }, () => clean).join(' ');
  }

  function applyStress(mode, el) {
    resetStress();
    const roots = el ? [el, ...twinsOf(el)] : activeDocs().map((d) => d.body);
    const skip = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|TEMPLATE|TITLE)$/i;
    for (const start of roots.filter(Boolean)) {
      const walker = start.ownerDocument.createTreeWalker(start, 4);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        const before = node.nodeValue;
        if (!before.trim() || !node.parentElement || skip.test(node.parentElement.tagName)) continue;
        const after = stressText(before, mode);
        node.nodeValue = after;
        stressed.push({ node, before, after });
      }
    }
    stressMode = mode;
    updateMetrics();
    markDirty();
  }

  // ---------------------------------------------------------------------------
  // Inspecting
  // ---------------------------------------------------------------------------

  const INSPECT_EVENTS = ['pointermove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];

  function onInspectEvent(e) {
    if (!inspecting) return;
    if (isOwnUi(e)) {
      if (e.type === 'pointermove') hoverEl = null;
      return;
    }
    const doc = e.view ? e.view.document : document;
    if (e.type === 'pointermove') {
      const el = doc.elementFromPoint(e.clientX, e.clientY);
      hoverEl = el && el !== doc.documentElement ? el : null;
      kick();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== 'click' || e.button !== 0) return;
    const el = doc.elementFromPoint(e.clientX, e.clientY) || e.target;
    if (el && el.nodeType === 1) select(el, e.shiftKey);
  }

  function bindInspect(win) {
    INSPECT_EVENTS.forEach((type) => win.addEventListener(type, onInspectEvent, true));
  }

  function unbindInspect(win) {
    INSPECT_EVENTS.forEach((type) => win.removeEventListener(type, onInspectEvent, true));
  }

  function setInspecting(on) {
    inspecting = on;
    hoverEl = null;
    syncDocEffects();
    renderAll();
    kick();
  }

  // Guides belong to inspecting. The Tweak tab leaves the element uncovered unless you ask for them.
  function guidesShown() {
    return prefs.tab === 'tweak' ? prefs.guides : inspecting || (view === 'panel' && prefs.tab === 'inspect');
  }

  function select(el, add) {
    const toTweak = prefs.tab === 'tweak' && view === 'panel';
    if (toTweak) add = false;
    sideModes = {};
    if (add && pins.includes(el)) pins = pins.filter((p) => p !== el);
    else if (add) pins = [...pins.filter((p) => p.ownerDocument === el.ownerDocument), el];
    else pins = [el];
    if (view !== 'panel') setView('panel');
    if (!toTweak && prefs.tab !== 'inspect') setPref('tab', 'inspect');
    if (toTweak) {
      highlight([el]); // a short flash shows what you picked
      inspecting = false; // one pick, then the page works normally again
      hoverEl = null;
      syncDocEffects();
    }
    markDirty();
    renderAll();
  }

  function selected() {
    return pins[pins.length - 1] || null;
  }

  function moveSelection(direction) {
    const el = selected();
    if (!el) return;
    const next = direction === 'up' ? el.parentElement : el.firstElementChild;
    if (next && next !== el.ownerDocument.documentElement && next !== hostEl) select(next, false);
  }

  function reveal(el) {
    const smooth = !reducedMotion();
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    highlight([el]);
  }

  function highlight(els) {
    flash = { els: els.filter(isLive).slice(0, 200), until: Date.now() + 1800 };
    markDirty();
  }

  async function pickColor() {
    try {
      const { sRGBHex } = await new window.EyeDropper().open();
      setPref('colors', [sRGBHex, ...prefs.colors.filter((c) => c !== sRGBHex)].slice(0, 8));
      copyText(sRGBHex, `Copied ${sRGBHex}`);
      renderPanel();
    } catch {
      /* cancelled with Esc */
    }
  }

  // ---------------------------------------------------------------------------
  // Overlay drawing
  // ---------------------------------------------------------------------------

  let raf = 0;
  let lastSignature = '';

  function markDirty() {
    lastSignature = '';
    kick();
  }

  function kick() {
    if (!raf && visible && ui.layer) raf = window.requestAnimationFrame(tick);
  }

  function noteTargets() {
    if (view !== 'panel' || prefs.tab === 'tweak') return [];
    const out = [];
    review.notes.forEach((note, i) => {
      for (const doc of activeDocs()) {
        const el = findNoteEl(note, doc);
        if (el) out.push({ el, label: String(i + 1) });
      }
    });
    return out;
  }

  function tick() {
    raf = 0;
    if (!ui.layer) return;
    if (flash && Date.now() > flash.until) flash = null;
    if (!isLive(hoverEl)) hoverEl = null;
    if (pins.some((p) => !isLive(p))) {
      pins = pins.filter(isLive);
      renderPanel();
    }
    const showPins = guidesShown() ? pins : [];
    const notes = noteTargets();
    const tabs = tabOrderOn ? tabEls.filter(isLive) : [];
    const keepGoing =
      inspecting || showPins.length || tabs.length || flash || (view === 'panel' && review.notes.length);

    const geo = new Map();
    const measure = (el) => {
      if (geo.has(el)) return;
      const frame = frameOf(el.ownerDocument);
      if (!frame) return;
      const r = el.getBoundingClientRect();
      const s = frame.scale;
      geo.set(el, { frame, x: r.left * s, y: r.top * s, w: r.width * s, h: r.height * s, cssW: r.width, cssH: r.height });
    };
    [hoverEl, ...showPins, ...(flash ? flash.els : []), ...tabs, ...notes.map((n) => n.el)].filter(Boolean).forEach(measure);

    let signature = `${showPins.length}|${notes.length}|${flash ? 1 : 0}|${Boolean(hoverEl)}|`;
    for (const g of geo.values()) {
      signature += `${g.x.toFixed(1)},${g.y.toFixed(1)},${g.w.toFixed(1)},${g.h.toFixed(1)},${g.frame.x.toFixed(0)},${g.frame.y.toFixed(0)};`;
    }
    if (signature !== lastSignature) {
      lastSignature = signature;
      paint(geo, showPins, notes, tabs);
    }
    if (keepGoing) kick();
  }

  function paint(geo, showPins, notes, tabs) {
    const groups = new Map();
    const tips = [];
    // One clipped group per document, so marks never spill out of a preview.
    const groupFor = (el) => {
      const doc = el.ownerDocument;
      if (!groups.has(doc)) {
        const f = geo.get(el).frame;
        groups.set(doc, h('div', { class: 'group', style: rectStyle(f.x, f.y, f.w, f.h) }));
      }
      return groups.get(doc);
    };

    if (flash) {
      for (const el of flash.els) {
        const g = geo.get(el);
        if (g) groupFor(el).append(mark('flash', g.x, g.y, g.w, g.h));
      }
    }
    const main = showPins[showPins.length - 1] || null;
    for (const el of showPins) {
      const g = geo.get(el);
      if (!g) continue;
      drawBox(groupFor(el), el, g);
      groupFor(el).append(mark(el === main ? 'pin main' : 'pin', g.x, g.y, g.w, g.h));
      tips.push(tipFor(el, g));
    }
    if (inspecting && hoverEl && !showPins.includes(hoverEl) && geo.get(hoverEl)) {
      const g = geo.get(hoverEl);
      const group = groupFor(hoverEl);
      if (main && main.ownerDocument === hoverEl.ownerDocument) {
        group.append(mark('hover', g.x, g.y, g.w, g.h));
        drawDistance(group, geo.get(main), g);
      } else {
        if (guidesShown()) drawBox(group, hoverEl, g);
        group.append(mark('hover', g.x, g.y, g.w, g.h));
      }
      tips.push(tipFor(hoverEl, g));
    }
    tabs.forEach((el, i) => {
      const g = geo.get(el);
      if (g) groupFor(el).append(badge('tab', g.x, g.y, i + 1));
    });
    for (const { el, label } of notes) {
      const g = geo.get(el);
      if (g) groupFor(el).append(badge('note', g.x + g.w, g.y, label));
    }
    ui.layer.replaceChildren(...groups.values(), ...tips);
  }

  function rectStyle(x, y, w, hgt) {
    return { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, hgt)}px` };
  }

  function mark(cls, x, y, w, hgt, label) {
    return h('div', { class: `mark ${cls}`, style: rectStyle(x, y, w, hgt) }, label ? h('span', { class: 'num' }, label) : '');
  }

  function badge(cls, x, y, label) {
    return h('div', { class: `badge ${cls}`, style: { left: `${x}px`, top: `${y}px` } }, label);
  }

  function drawBox(group, el, g) {
    const { margin: m, padding: p, border: b, cs } = boxOf(el);
    const s = g.frame.scale;
    const roomy = g.w > 44 && g.h > 20;
    const strip = (cls, x, y, w, hgt, value) => {
      if (value > 0 && w > 0 && hgt > 0) group.append(mark(cls, x, y, w, hgt, roomy ? String(round(value)) : ''));
    };
    strip('margin', g.x, g.y - m.top * s, g.w, m.top * s, m.top);
    strip('margin', g.x, g.y + g.h, g.w, m.bottom * s, m.bottom);
    strip('margin', g.x - m.left * s, g.y, m.left * s, g.h, m.left);
    strip('margin', g.x + g.w, g.y, m.right * s, g.h, m.right);
    const ix = g.x + b.left * s;
    const iy = g.y + b.top * s;
    const iw = g.w - (b.left + b.right) * s;
    const ih = g.h - (b.top + b.bottom) * s;
    const innerH = ih - (p.top + p.bottom) * s;
    strip('padding', ix, iy, iw, p.top * s, p.top);
    strip('padding', ix, iy + ih - p.bottom * s, iw, p.bottom * s, p.bottom);
    strip('padding', ix, iy + p.top * s, p.left * s, innerH, p.left);
    strip('padding', ix + iw - p.right * s, iy + p.top * s, p.right * s, innerH, p.right);
    if (/flex|grid/.test(cs.display)) drawGaps(group, el, s);
  }

  // Marks the space between neighbouring children of a flex or grid container.
  function drawGaps(group, el, s) {
    const boxes = Array.from(el.children)
      .slice(0, 40)
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    for (const a of boxes) {
      let right = null;
      let below = null;
      for (const c of boxes) {
        if (c === a) continue;
        const sameRow = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
        const sameCol = Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1;
        if (sameRow && c.left >= a.right && (!right || c.left < right.left)) right = c;
        if (sameCol && c.top >= a.bottom && (!below || c.top < below.top)) below = c;
      }
      if (right && right.left - a.right > 0.5) {
        const top = Math.max(a.top, right.top);
        const gap = right.left - a.right;
        group.append(mark('gap', a.right * s, top * s, gap * s, (Math.min(a.bottom, right.bottom) - top) * s, String(round(gap))));
      }
      if (below && below.top - a.bottom > 0.5) {
        const left = Math.max(a.left, below.left);
        const gap = below.top - a.bottom;
        group.append(mark('gap', left * s, a.bottom * s, (Math.min(a.right, below.right) - left) * s, gap * s, String(round(gap))));
      }
    }
  }

  function drawDistance(group, a, b) {
    const s = a.frame.scale;
    const line = (x1, y1, x2, y2) => {
      const across = y1 === y2;
      const length = across ? x2 - x1 : y2 - y1;
      if (length < 0.5) return;
      group.append(
        mark(`dist ${across ? 'x' : 'y'}`, x1, y1, across ? length : 1, across ? 1 : length, String(round(length / s)))
      );
    };
    const A = { l: a.x, t: a.y, r: a.x + a.w, b: a.y + a.h };
    const B = { l: b.x, t: b.y, r: b.x + b.w, b: b.y + b.h };
    const inside = (i, o) => i.l >= o.l && i.r <= o.r && i.t >= o.t && i.b <= o.b;
    if (inside(A, B) || inside(B, A)) {
      const [i, o] = inside(A, B) ? [A, B] : [B, A];
      const cx = (i.l + i.r) / 2;
      const cy = (i.t + i.b) / 2;
      line(o.l, cy, i.l, cy);
      line(i.r, cy, o.r, cy);
      line(cx, o.t, cx, i.t);
      line(cx, i.b, cx, o.b);
      return;
    }
    const midX = (Math.max(A.l, B.l) + Math.min(A.r, B.r)) / 2;
    const midY = (Math.max(A.t, B.t) + Math.min(A.b, B.b)) / 2;
    if (B.l >= A.r) line(A.r, midY, B.l, midY);
    else if (A.l >= B.r) line(B.r, midY, A.l, midY);
    if (B.t >= A.b) line(midX, A.b, midX, B.t);
    else if (A.t >= B.b) line(midX, B.b, midX, A.t);
  }

  function tipFor(el, g) {
    const cs = styleOf(el);
    const { padding, margin } = boxOf(el);
    const classes = spacingClasses(el);
    const width = 250;
    const top = g.frame.y + g.y;
    const y = top > 76 ? top - 70 : Math.min(top + g.h + 8, window.innerHeight - 76);
    const x = clamp(g.frame.x + g.x, 8, Math.max(8, window.innerWidth - width - 8));
    const spacing = [
      SIDES.some((s) => padding[s]) && `padding ${sidesText(padding)}`,
      SIDES.some((s) => margin[s]) && `margin ${sidesText(margin)}`,
    ].filter(Boolean);
    return h(
      'div',
      { class: 'tip', style: { left: `${x}px`, top: `${Math.max(8, y)}px` } },
      h('div', { class: 'tip-name' }, nameOf(el), h('span', {}, `${round(g.cssW)}×${round(g.cssH)}`)),
      h('div', {}, `${cs.fontSize} · ${cs.fontWeight} · ${toHex(parseColor(cs.color))}`),
      h('div', {}, spacing.join(' · ') || 'No spacing', classes.length ? ` · ${classes.join(' ')}` : '')
    );
  }

  // ---------------------------------------------------------------------------
  // Audit, style summary and tab order
  // ---------------------------------------------------------------------------

  function isShown(rect, cs) {
    return rect.width > 0 && rect.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  }

  function isClipped(el) {
    const doc = el.ownerDocument;
    for (let n = el.parentElement; n && n !== doc.body && n !== doc.documentElement; n = n.parentElement) {
      if (styleOf(n).overflowX !== 'visible') return true;
    }
    return false;
  }

  async function runAudit() {
    const run = (auditRun += 1);
    const doc = mainDoc();
    const win = doc.defaultView;
    audit = { status: 'running', progress: 0 };
    renderPanel();

    const wide = doc.documentElement.clientWidth;
    const hasOverflow = overflowAmount(doc) > 0;
    const minTarget = win.innerWidth <= 820 ? 40 : 24;
    const issues = {
      overflow: { title: 'Wider than the screen', hint: 'Causes sideways scroll', items: [] },
      contrast: { title: 'Low contrast text', hint: 'Below WCAG AA', items: [] },
      alt: { title: 'Images without alt text', hint: 'Use alt="" if decorative', items: [] },
      target: { title: 'Small tap targets', hint: `Under ${minTarget}×${minTarget}px`, items: [] },
      image: { title: 'Oversized images', hint: 'Much larger than displayed', items: [] },
      spacing: { title: 'Off-scale spacing', hint: `Not on a ${prefs.spacingBase}px scale`, items: [] },
    };
    const styles = { colors: new Map(), sizes: new Map(), fonts: new Map(), radii: new Map(), shadows: new Map() };
    const count = (map, key, el) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(el);
    };

    const all = Array.from(doc.body.querySelectorAll('*'));
    const els = all.slice(0, MAX_SCAN);
    for (let i = 0; i < els.length; i += 1) {
      // Work in small batches so the page stays responsive.
      if (i && i % 300 === 0) {
        audit.progress = Math.round((i / els.length) * 100);
        if (ui.progress) {
          ui.progress.textContent = `Checking… ${audit.progress}%`;
          ui.progress.style.setProperty('--p', String(audit.progress / 100));
        }
        await pause();
        if (run !== auditRun || !visible) return;
      }
      const el = els[i];
      if (!isLive(el) || el === hostEl || el.closest('#vm-devhud-grid')) continue;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const rect = el.getBoundingClientRect();
      const cs = win.getComputedStyle(el);
      if (!isShown(rect, cs)) continue;

      const tag = el.tagName;
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim());

      if (hasOverflow && rect.right + win.scrollX > wide + 1 && cs.position !== 'fixed' && !isClipped(el)) {
        const parent = el.parentElement;
        // Only report where the overflow starts, not everything inside it.
        if (!parent || parent === doc.body || parent.getBoundingClientRect().right + win.scrollX <= wide + 1) {
          issues.overflow.items.push({ el, detail: `${Math.round(rect.right + win.scrollX - wide)}px too wide` });
        }
      }
      if (ownText) {
        const c = el.closest(':disabled, [aria-disabled="true"]') ? null : contrastOf(el);
        if (c && !c.pass) {
          issues.contrast.items.push({ el, detail: `${c.ratio}:1, needs ${c.needed}:1 (${c.text} on ${c.bg})` });
        }
        count(styles.colors, toHex(parseColor(cs.color)), el);
        count(styles.sizes, cs.fontSize, el);
        count(styles.fonts, cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), el);
      }
      if (tag === 'IMG') {
        const hidden = el.closest('[aria-hidden="true"]') || /^(presentation|none)$/.test(el.getAttribute('role') || '');
        if (!el.hasAttribute('alt') && !hidden) issues.alt.items.push({ el, detail: (el.currentSrc || el.src || '').split('/').pop().slice(0, 40) });
        const needed = rect.width * (win.devicePixelRatio || 1);
        if (el.naturalWidth > needed * 1.5 && el.naturalWidth - needed > 200 && !/\.svg(\?|$)/i.test(el.currentSrc || el.src)) {
          issues.image.items.push({ el, detail: `${el.naturalWidth}px file shown at ${Math.round(rect.width)}px` });
        }
      }
      if (el.matches('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"]')) {
        const inline = tag === 'A' && cs.display === 'inline'; // links inside a sentence are exempt
        if (!inline && (rect.width < minTarget - 0.5 || rect.height < minTarget - 0.5)) {
          issues.target.items.push({ el, detail: `${Math.round(rect.width)}×${Math.round(rect.height)}px` });
        }
      }
      const off = offScaleSpacing(el);
      if (off.length) issues.spacing.items.push({ el, detail: off.map((o) => `${o.prop} ${o.value}px`).join(', ') });

      const bg = parseColor(cs.backgroundColor);
      if (bg && bg.a > 0) count(styles.colors, toHex(bg), el);
      if (px(cs.borderTopWidth) > 0) count(styles.colors, toHex(parseColor(cs.borderTopColor)), el);
      if (px(cs.borderTopLeftRadius) > 0) count(styles.radii, cs.borderTopLeftRadius, el);
      if (cs.boxShadow && cs.boxShadow !== 'none') count(styles.shadows, cs.boxShadow, el);
    }

    audit = {
      status: 'done',
      at: viewportText(doc),
      issues: Object.values(issues),
      styles,
      similar: similarColors([...styles.colors.keys()]),
      skipped: Math.max(0, all.length - els.length),
    };
    renderPanel();
  }

  // Colours so close that they were probably meant to be the same.
  function similarColors(list) {
    const colors = list
      .filter((c) => c.length === 7)
      .map((c) => ({ c, v: [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) }));
    const near = new Set();
    colors.forEach((a, i) =>
      colors.slice(i + 1).forEach((b) => {
        if (Math.hypot(...a.v.map((n, k) => n - b.v[k])) < 12) near.add(a.c).add(b.c);
      })
    );
    return near;
  }

  function auditAsPrompt() {
    const lines = [`Please fix these UI issues on ${review.key} (checked at ${audit.at}).`];
    for (const group of audit.issues.filter((g) => g.items.length)) {
      lines.push('', `## ${group.title} (${group.items.length})`, group.hint, '');
      group.items.slice(0, MAX_LISTED).forEach(({ el, detail }) => {
        lines.push(`- \`${nameOf(el)}\`: ${detail}. Selector: \`${isLive(el) ? cssPath(el) : 'no longer on the page'}\``);
      });
      if (group.items.length > MAX_LISTED) lines.push(`- …and ${group.items.length - MAX_LISTED} more`);
    }
    return lines.join('\n');
  }

  function findTabOrder() {
    const selector = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]';
    const list = Array.from(mainDoc().querySelectorAll(selector)).filter(
      (el) => el !== hostEl && el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && isShown(el.getBoundingClientRect(), styleOf(el))
    );
    // Positive tabindex values come first, in order. Everything else follows page order.
    const first = list.filter((el) => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
    return [...first, ...list.filter((el) => el.tabIndex === 0)].slice(0, 300);
  }

  function setTabOrder(on) {
    tabOrderOn = on;
    tabEls = on ? findTabOrder() : [];
    markDirty();
    renderPanel();
  }

  // ---------------------------------------------------------------------------
  // Viewport Studio
  // ---------------------------------------------------------------------------

  function presetById(id) {
    return PRESETS.find((p) => p.id === id) || null;
  }

  function kindFor(w, hgt) {
    const short = Math.min(w, hgt);
    if (short < 500) return 'phone';
    return short <= 850 && Math.max(w, hgt) <= 1200 ? 'tablet' : 'window';
  }

  function currentSpecs() {
    const turn = (s) => (prefs.rotated ? { ...s, w: s.h, h: s.w } : s);
    if (prefs.mode === 'multi') {
      const picked = PRESETS.filter((p) => prefs.multi.includes(p.id));
      return (picked.length ? picked : [PRESETS[0]]).map((p) =>
        turn({ key: p.id, label: p.label, kind: p.kind, w: p.w, h: p.h, ...(paneSizes[p.id] || {}) })
      );
    }
    const { id, w, h: hgt } = prefs.single;
    const preset = presetById(id);
    return [turn({ key: 'single', label: preset ? preset.label : 'Custom', kind: preset ? preset.kind : kindFor(w, hgt), w, h: hgt })];
  }

  function setMode(mode) {
    if (mode === prefs.mode) return;
    // Keep one preview alive across the switch so it doesn't reload.
    if (mode === 'multi') {
      if (!prefs.multi.length) setPref('multi', DEFAULT_PREFS.multi);
      const single = panes.find((p) => p.key === 'single');
      if (single) single.key = prefs.multi.includes(prefs.single.id) ? prefs.single.id : prefs.multi[0];
    } else {
      const keep = panes.includes(leader) ? leader : panes[0];
      if (keep) {
        const preset = presetById(keep.key);
        if (preset) setPref('single', { id: preset.id, w: preset.w, h: preset.h });
        keep.key = 'single';
      }
    }
    setPref('mode', mode);
    layoutStudio();
    renderAll();
  }

  function pickPreset(id) {
    const preset = presetById(id);
    if (!preset) return;
    if (prefs.mode === 'multi' && studioOpen) {
      const on = prefs.multi.includes(id);
      if (on && prefs.multi.length === 1) {
        toast('Keep at least one size');
        return;
      }
      if (!on && prefs.multi.length >= MAX_SIDE_BY_SIDE) {
        toast(`Up to ${MAX_SIDE_BY_SIDE} sizes side by side. Turn one off first.`);
        return;
      }
      delete paneSizes[id];
      setPref('multi', on ? prefs.multi.filter((m) => m !== id) : [...prefs.multi, id]);
    } else {
      setPref('mode', 'single');
      setPref('single', { id, w: preset.w, h: preset.h });
    }
    if (studioOpen) {
      layoutStudio();
      renderAll();
    } else openStudio();
  }

  function setCustomSize(w, hgt) {
    const size = { w: clamp(Math.round(w), 240, 3840), h: clamp(Math.round(hgt), 240, 2400) };
    setPref('single', { id: null, ...(prefs.rotated ? { w: size.h, h: size.w } : size) });
    layoutStudio();
    setTimeout(renderStudioBar); // after Tab has moved focus on, so it isn't lost
  }

  function openPopup(w, hgt) {
    const left = Math.max(0, Math.round((window.screen.availWidth - w) / 2));
    const top = Math.max(0, Math.round((window.screen.availHeight - hgt) / 2));
    const popup = window.open(
      location.href,
      `${POPUP_PREFIX}${w}x${hgt}`,
      `popup=yes,width=${w},height=${hgt},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (!popup) toast('Your browser blocked the popup. Allow popups for this site and try again.');
  }

  function createPane(spec) {
    const pane = { key: spec.key, doc: null, win: null, state: 'loading', loaded: false, scale: 1, size: { w: spec.w, h: spec.h } };
    pane.name = h('span', { class: 'pane-name' });
    pane.dim = h('span', { class: 'pane-dim mono' });
    pane.message = h('div', { class: 'pane-msg' });
    // Src is set before the frame joins the page, so its first load event is the real one.
    pane.iframe = h('iframe', { src: location.href });
    pane.iframe.addEventListener('load', () => attachPane(pane));
    pane.screen = h('div', { class: 'screen' }, pane.iframe, pane.message);
    pane.device = h(
      'div',
      { class: 'device' },
      h('div', { class: 'chrome', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      pane.screen,
      ['e', 's', 'se'].map((edge) => resizeHandle(pane, edge))
    );
    pane.el = h(
      'div',
      { class: 'pane' },
      h(
        'div',
        { class: 'pane-head' },
        pane.name,
        pane.dim,
        h(
          'button',
          { type: 'button', class: 'btn icon', 'aria-label': 'Open this size in a real window', 'data-tip': 'Open in a real window', onclick: () => openPopup(pane.size.w, pane.size.h) },
          icon('external', 14)
        )
      ),
      pane.device
    );
    renderPaneState(pane);
    return pane;
  }

  function renderPaneState(pane) {
    const messages = {
      blocked: ["This site doesn't allow previews inside a page", 'Open it in a real window at this size instead.'],
    };
    const loading = pane.state === 'loading';
    const [title, body] = messages[pane.state] || [];
    pane.message.hidden = !title && !loading;
    pane.message.classList.toggle('loading', loading);
    if (loading) {
      pane.message.replaceChildren(
        h('span', { class: 'sr' }, 'Loading preview…'),
        h('div', { class: 'skeleton', 'aria-hidden': 'true' }, ['nav', 'title', 'line', 'line short', 'block'].map((part) => h('i', { class: part })))
      );
      return;
    }
    pane.message.replaceChildren(
      ...(title ? [h('strong', {}, title)] : []),
      ...(body
        ? [
            h('span', {}, body),
            h('button', { type: 'button', class: 'btn primary', onclick: () => openPopup(pane.size.w, pane.size.h) }, icon('external', 13), 'Open in window'),
          ]
        : [])
    );
  }

  function resizeHandle(pane, edge) {
    const label = { e: 'width', s: 'height', se: 'width and height' }[edge];
    const resizeBy = (dw, dh) => resizePane(pane, pane.size.w + dw, pane.size.h + dh);
    return h('div', {
      class: `rz rz-${edge}`,
      role: 'separator',
      tabindex: 0,
      'aria-label': `Resize ${label}. Use arrow keys.`,
      'aria-valuemin': 240,
      'aria-valuemax': edge === 's' ? 2400 : 3840,
      'aria-orientation': edge === 's' ? 'horizontal' : 'vertical',
      onkeydown: (e) => {
        const step = e.shiftKey ? 50 : 10;
        const move = { ArrowRight: [step, 0], ArrowLeft: [-step, 0], ArrowDown: [0, step], ArrowUp: [0, -step] }[e.key];
        if (!move) return;
        e.preventDefault();
        resizeBy(edge === 's' ? 0 : move[0], edge === 'e' ? 0 : move[1]);
        layoutStudio();
        renderStudioBar();
      },
      onpointerdown: (e) => {
        if (e.button !== 0 || root.querySelector('.rz.held')) return; // one finger at a time
        e.preventDefault();
        const handle = e.currentTarget;
        handle.setPointerCapture(e.pointerId);
        const start = { x: e.clientX, y: e.clientY, w: pane.size.w, h: pane.size.h };
        const scale = pane.scale;
        // Centred previews grow on both sides, so the edge only moves half as far.
        const pullX = ui.stage.scrollWidth > ui.stage.clientWidth ? 1 : 2;
        const pullY = ui.stage.scrollHeight > ui.stage.clientHeight ? 1 : 2;
        root.classList.add('dragging');
        handle.classList.add('held');
        const onMove = (ev) => {
          const dw = edge === 's' ? 0 : ((ev.clientX - start.x) * pullX) / scale;
          const dh = edge === 'e' ? 0 : ((ev.clientY - start.y) * pullY) / scale;
          resizePane(pane, start.w + dw, start.h + dh);
          layoutStudio(scale);
          // Past a limit the handle still gives a little, then springs back when you let go.
          handle.style.transform = `translate(${give(start.w + dw, 240, 3840)}px, ${give(start.h + dh, 240, 2400)}px)`;
        };
        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          handle.classList.remove('held');
          handle.style.transform = '';
          if (root) root.classList.remove('dragging');
          layoutStudio();
          renderStudioBar();
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      },
    });
  }

  // The further past the limit, the less it moves.
  function give(value, min, max) {
    const over = value - clamp(value, min, max);
    return over ? Math.round((Math.sign(over) * 24 * Math.abs(over)) / (Math.abs(over) + 120)) : 0;
  }

  function resizePane(pane, w, hgt) {
    const width = clamp(Math.round(w), 240, 3840);
    const height = clamp(Math.round(hgt), 240, 2400);
    const size = prefs.rotated ? { w: height, h: width } : { w: width, h: height };
    if (pane.key === 'single') setPref('single', { id: null, ...size });
    else paneSizes[pane.key] = size;
  }

  // Updates previews in place. Only sizes you add load, and only ones you remove are dropped.
  function layoutStudio(fixedScale) {
    if (!studioOpen || !ui.stage) return;
    if (!fixedScale) measureBar();
    const specs = currentSpecs();
    panes = panes.filter((pane) => {
      if (specs.some((s) => s.key === pane.key)) return true;
      if (leader === pane) leader = null;
      pane.el.remove();
      return false;
    });
    for (const spec of specs) {
      if (!panes.some((p) => p.key === spec.key)) {
        const pane = createPane(spec);
        panes.push(pane);
        ui.stage.appendChild(pane.el);
      }
    }

    const spaceOf = (spec) => FRAME_SPACE[prefs.frames ? spec.kind : 'none'];
    const gap = 28;
    const headH = 32;
    const docked = view === 'panel' ? ui.panel.offsetWidth + 12 : 0;
    ui.stage.style.setProperty(`padding-${prefs.side}`, `${docked + 28}px`);
    ui.stage.style.setProperty(`padding-${prefs.side === 'right' ? 'left' : 'right'}`, '28px');

    let scale = fixedScale || 1;
    if (!fixedScale && prefs.fit) {
      const extraW = specs.reduce((sum, s) => sum + spaceOf(s).s * 2, 0) + gap * (specs.length - 1) + 56 + docked;
      const availW = Math.max(200, window.innerWidth - extraW);
      const availH = Math.max(160, (ui.stage.clientHeight || window.innerHeight - 90) - 40 - headH);
      const byWidth = availW / specs.reduce((sum, s) => sum + s.w, 0);
      const byHeight = Math.min(...specs.map((s) => (availH - spaceOf(s).t - spaceOf(s).b) / s.h));
      scale = clamp(Math.floor(Math.min(1, byWidth, byHeight) * 100) / 100, 0.15, 1);
    }

    specs.forEach((spec, order) => {
      const pane = panes.find((p) => p.key === spec.key);
      const w = Math.round(spec.w * scale);
      const hgt = Math.round(spec.h * scale);
      pane.size = { w: spec.w, h: spec.h };
      pane.scale = scale;
      pane.el.style.order = String(order); // reorder visually; moving an iframe would reload it
      pane.el.dataset.frame = prefs.frames ? spec.kind : 'none';
      pane.name.textContent = spec.label;
      pane.dim.textContent = `${getBreakpoint(spec.w).name} · ${spec.w}×${spec.h} · ${Math.round(scale * 100)}%`;
      pane.iframe.title = `${spec.label} preview, ${spec.w} by ${spec.h}`;
      pane.screen.style.width = `${w}px`;
      pane.screen.style.height = `${hgt}px`;
      pane.iframe.style.width = `${spec.w}px`;
      pane.iframe.style.height = `${spec.h}px`;
      pane.iframe.style.transform = `scale(${scale})`;
      pane.device.querySelectorAll('.rz').forEach((el) => {
        el.setAttribute('aria-valuenow', String(el.classList.contains('rz-s') ? spec.h : spec.w));
        el.setAttribute('aria-valuetext', `${spec.w} by ${spec.h} pixels`);
      });
    });
    if (ui.fitBtn) ui.fitBtn.textContent = prefs.fit ? `Fit ${Math.round(scale * 100)}%` : 'Actual size';
    markDirty();
  }

  function attachPane(pane) {
    let doc = null;
    try {
      doc = pane.iframe.contentDocument;
      if (doc && (doc.URL === 'about:blank' || !doc.body)) doc = null;
    } catch {
      doc = null;
    }
    pane.doc = doc;
    pane.win = doc ? doc.defaultView : null;
    // No access on the first load means the site refused; later it means a link left this site.
    if (doc) pane.state = 'ready';
    else pane.state = pane.loaded ? 'away' : 'blocked';
    pane.loaded = true;
    renderPaneState(pane);
    if (!doc) {
      if (pane.state === 'away') toast('A preview moved to another site, so syncing stopped there');
      return;
    }

    const win = pane.win;
    const lead = (e) => {
      if (e.isTrusted) leader = pane;
      if (e.type === 'pointerdown') closeMenu(true);
    };
    for (const type of ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'keydown']) {
      win.addEventListener(type, lead, { capture: true, passive: true });
    }
    win.addEventListener('keydown', onKey, true);
    bindInspect(win);
    doc.addEventListener('scroll', (e) => mirrorScroll(pane, e), { capture: true, passive: true });
    doc.addEventListener('click', (e) => mirrorClick(pane, e), true);
    doc.addEventListener('input', (e) => mirrorValue(pane, e), true);
    doc.addEventListener('change', (e) => mirrorValue(pane, e), true);
    syncDocEffects();
    updateMetrics();
    markDirty();
  }

  function followersOf(pane) {
    return panes.filter((p) => p !== pane && p.doc);
  }

  function counterpart(el, pane) {
    const twin = findIn(pane.doc, cssPath(el));
    return twin && twin.tagName === el.tagName ? twin : null;
  }

  function mirrorScroll(pane, e) {
    // Only the preview you're using leads; the others would otherwise echo back.
    if (!prefs.syncScroll || leader !== pane) return;
    const doc = pane.doc;
    if (!doc) return;
    const isPage = e.target === doc;
    const from = isPage ? doc.scrollingElement || doc.documentElement : e.target;
    const ratio = (pos, full, seen) => (full > seen ? pos / (full - seen) : 0);
    const top = ratio(from.scrollTop, from.scrollHeight, from.clientHeight);
    const left = ratio(from.scrollLeft, from.scrollWidth, from.clientWidth);
    for (const other of followersOf(pane)) {
      const to = isPage ? other.doc.scrollingElement || other.doc.documentElement : counterpart(from, other);
      if (!to) continue;
      to.scrollTo({
        top: top * (to.scrollHeight - to.clientHeight),
        left: left * (to.scrollWidth - to.clientWidth),
        behavior: 'instant',
      });
    }
  }

  const CHECKABLE = 'input[type="checkbox"], input[type="radio"]';

  function mirrorClick(pane, e) {
    if (!prefs.syncClick || inspecting || !e.isTrusted || e.button !== 0) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    // Submitting once per preview would send the same form several times.
    const button = el.closest('button, input');
    if (button && button.form && /^(submit|image)$/.test(button.type)) return;
    const link = el.closest('a[href]');
    if (link && (link.hasAttribute('download') || (link.target && link.target !== '_self'))) return;
    // Checkboxes and radios follow the change event, so they can't flip twice.
    const label = el.closest('label');
    if (el.matches(CHECKABLE) || (label && label.control)) return;

    for (const other of followersOf(pane)) {
      const twin = counterpart(el, other);
      if (twin) pressElement(twin, other.win);
    }
    // A mirrored click can move focus into another preview; give it back.
    if (root && root.getRootNode().activeElement !== pane.iframe) pane.win.focus();
  }

  function pressElement(el, win) {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: win };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      const Ctor = type.startsWith('pointer') && win.PointerEvent ? win.PointerEvent : win.MouseEvent;
      el.dispatchEvent(new Ctor(type, init));
    }
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new win.MouseEvent('click', init));
  }

  function mirrorValue(pane, e) {
    if (!prefs.syncType || !e.isTrusted) return;
    const el = e.target;
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.type === 'file') return;
    for (const other of followersOf(pane)) {
      const twin = counterpart(el, other);
      if (!twin) continue;
      if (el.matches(CHECKABLE)) {
        if (twin.checked !== el.checked) twin.click();
        continue;
      }
      if (twin.value === el.value && e.type === 'input') continue;
      // The native setter is needed for React to notice the new value.
      const proto = { INPUT: 'HTMLInputElement', TEXTAREA: 'HTMLTextAreaElement', SELECT: 'HTMLSelectElement' }[el.tagName];
      Object.getOwnPropertyDescriptor(other.win[proto].prototype, 'value').set.call(twin, el.value);
      twin.dispatchEvent(new other.win.Event(e.type, { bubbles: true }));
    }
  }

  function openStudio() {
    if (studioOpen) return;
    if (!visible) setVisible(true);
    studioOpen = true;
    rememberStudio(true);
    resetWork();
    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    ui.canvas = h('canvas', { class: 'wall', 'aria-hidden': 'true' });
    ui.bar = h('div', { class: 'bar' });
    ui.stage = h('div', { class: 'stage' });
    ui.studio = h(
      'div',
      { class: 'studio bg', role: 'dialog', 'aria-label': 'Viewport Studio', oncontextmenu: openMenu },
      ui.canvas,
      ui.bar,
      ui.stage
    );
    root.insertBefore(ui.studio, ui.layer);
    applyBackground();
    renderAll();
    layoutStudio();
  }

  function closeStudio() {
    if (!studioOpen) return;
    studioOpen = false;
    rememberStudio(false);
    resetWork();
    panes = [];
    leader = null;
    paneSizes = {};
    if (ui.studio) ui.studio.remove();
    root.classList.remove('dragging');
    ui.studio = ui.stage = ui.bar = ui.canvas = ui.fitBtn = null;
    document.body.style.overflow = prevBodyOverflow;
    renderAll();
    markDirty();
  }

  function toggleStudio() {
    if (studioOpen) closeStudio();
    else openStudio();
  }

  // Selections and results belong to one document, so they reset when the target changes.
  function resetWork() {
    pins = [];
    hoverEl = null;
    flash = null;
    tabOrderOn = false;
    tabEls = [];
    resetStress();
    auditRun += 1;
    audit = { status: 'idle' };
  }

  // Remembered per tab, so a reload brings the studio back without opening it in other tabs.
  function rememberStudio(on) {
    try {
      if (on) sessionStorage.setItem(SESSION_STUDIO, '1');
      else sessionStorage.removeItem(SESSION_STUDIO);
    } catch {
      /* storage blocked on this site */
    }
  }

  function studioWasOpen() {
    try {
      return !isPopup && sessionStorage.getItem(SESSION_STUDIO) === '1';
    } catch {
      return false;
    }
  }

  // --- Backgrounds ---

  function setBackground(id) {
    if (id === 'image' && !GM_getValue(KEYS.wallpaper, '')) {
      uploadWallpaper();
      return;
    }
    setPref('bg', id);
    applyBackground();
    renderAll();
  }

  function applyBackground() {
    if (!ui.studio) return;
    ui.studio.dataset.bg = prefs.bg;
    ui.canvas.hidden = prefs.bg !== 'image';
    if (prefs.bg !== 'image') return;
    ui.canvas.style.filter = `blur(${prefs.blur}px) brightness(${prefs.brightness}%)`;
    drawWallpaper();
  }

  // Drawn on a canvas because many sites block CSS images from outside sources.
  async function drawWallpaper() {
    const canvas = ui.canvas;
    const data = GM_getValue(KEYS.wallpaper, '');
    if (!data || canvas.dataset.ready === String(data.length)) return;
    try {
      const bytes = Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: data.slice(5, data.indexOf(';')) }));
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      canvas.dataset.ready = String(data.length);
    } catch {
      toast("Couldn't show your image. Try uploading it again.");
    }
  }

  function uploadWallpaper() {
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('cancel', () => input.remove());
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.85);
        if (data.length > 4 * 1024 * 1024) {
          toast('That image is over 4 MB even after shrinking. Try a simpler one.');
          return;
        }
        GM_setValue(KEYS.wallpaper, data);
        if (ui.canvas) delete ui.canvas.dataset.ready;
        setBackground('image');
      } catch {
        toast("Couldn't read that image. Try a JPG, PNG or WebP.");
      }
    });
    root.appendChild(input);
    input.click();
  }

  function setTheme(next) {
    theme = next;
    GM_setValue(KEYS.theme, theme);
    // Swap colours in one step instead of letting every control fade at its own pace.
    root.classList.add('snap');
    root.dataset.theme = theme;
    renderAll();
    void root.offsetWidth;
    root.classList.remove('snap');
  }

  // ---------------------------------------------------------------------------
  // UI building blocks
  // ---------------------------------------------------------------------------

  // `k` names a control so it is updated in place, and keeps focus, across renders.
  function button(label, onclick, opts = {}) {
    return h(
      'button',
      {
        type: 'button',
        class: `btn ${opts.cls || ''}`,
        'data-k': opts.k || label,
        'aria-pressed': opts.pressed === undefined ? null : String(opts.pressed),
        'aria-label': opts.aria,
        'aria-description': opts.tip && opts.tip !== opts.aria ? opts.tip : null,
        'aria-keyshortcuts': opts.keys ? opts.keys.replace('Ctrl', 'Control') : null,
        'data-tip': opts.tip,
        'data-keys': opts.keys,
        disabled: opts.disabled,
        onclick,
      },
      opts.copies ? h('span', { class: 'swap' }, icon('copy', 14), icon('check', 14)) : opts.icon ? icon(opts.icon, opts.size || 14) : '',
      label
    );
  }

  function iconButton(name, label, onclick, opts = {}) {
    return button('', onclick, { k: label, aria: label, tip: label, icon: name, size: 16, ...opts, cls: `icon ${opts.cls || ''}` });
  }

  // Confirms on the button itself: the copy icon turns into a check mark.
  function copyButton(label, getText, message, opts = {}) {
    return button(label, (e) => copyText(getText(), message, e.currentTarget), { ...opts, copies: true });
  }

  function toggleRow(label, on, onchange, hint) {
    return h(
      'button',
      { type: 'button', class: 'row toggle', role: 'switch', 'aria-checked': String(on), 'data-k': label, onclick: () => onchange(!on) },
      h('span', {}, label, hint ? h('small', {}, hint) : ''),
      h('i', { class: 'knob' })
    );
  }

  function section(title, ...children) {
    return h('section', {}, title ? h('h3', {}, title) : '', ...children);
  }

  // One of a few options. The highlight slides to the picked one.
  function choices(label, options, current, onpick) {
    const at = options.findIndex(([value]) => value === current);
    return h(
      'div',
      { class: 'choices', role: 'group', 'aria-label': label, style: { '--n': String(options.length), '--at': String(Math.max(0, at)) } },
      options.map(([value, text]) => button(text, () => onpick(value), { pressed: value === current, k: `${label}-${value}` }))
    );
  }

  function slider(label, name, min, max, unit) {
    const out = keep(h('output', { class: 'mono' }, `${prefs[name]}${unit}`));
    return h(
      'label',
      { class: 'row slider' },
      h('span', {}, label),
      h('input', {
        type: 'range', min, max, value: prefs[name], 'data-k': name,
        oninput: (e) => {
          prefs[name] = Number(e.target.value);
          out.textContent = `${prefs[name]}${unit}`;
          applyBackground();
        },
        onchange: () => setPref(name, prefs[name]),
      }),
      out
    );
  }

  function swatches() {
    return h(
      'div',
      { class: 'swatches', role: 'group', 'aria-label': 'Studio background' },
      BACKGROUNDS.map((b) =>
        h(
          'button',
          { type: 'button', class: 'swatch', 'aria-pressed': String(prefs.bg === b.id), 'data-k': `bg-${b.id}`, onclick: () => setBackground(b.id) },
          h('i', { class: 'bg', 'data-bg': b.id }),
          b.label
        )
      )
    );
  }

  // ---------------------------------------------------------------------------
  // Right-click menu
  // ---------------------------------------------------------------------------

  let menuReturn = null;

  function openMenu(e) {
    const path = e.composedPath();
    if (path.some((n) => n.tagName === 'IFRAME' || n.tagName === 'INPUT')) return;
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    root.querySelectorAll('.menu').forEach((old) => old.remove());
    menuReturn = root.getRootNode().activeElement;
    const item = (label, run, checked) =>
      h(
        'button',
        {
          type: 'button',
          class: 'menu-item',
          role: checked === undefined ? 'menuitem' : 'menuitemcheckbox',
          'aria-checked': checked === undefined ? null : String(checked),
          tabindex: -1,
          onpointermove: (ev) => ev.currentTarget.focus({ preventScroll: true }), // one highlight for mouse and keys
          onclick: (ev) => {
            closeMenu(ev.detail > 0);
            run();
          },
        },
        h('span', { class: 'tick' }, checked ? icon('check', 13) : ''),
        label
      );
    const line = () => h('div', { class: 'menu-line', role: 'separator' });
    ui.menu = h(
      'div',
      { class: 'menu', role: 'menu', 'aria-label': 'Dev HUD menu', onkeydown: onMenuKey },
      h('div', { class: 'menu-title' }, 'Studio background'),
      BACKGROUNDS.map((b) => {
        const el = item(b.label, () => setBackground(b.id), prefs.bg === b.id);
        el.setAttribute('role', 'menuitemradio');
        el.append(h('i', { class: 'bg mini', 'data-bg': b.id }));
        return el;
      }),
      item(GM_getValue(KEYS.wallpaper, '') ? 'Change my image…' : 'Upload my image…', uploadWallpaper),
      item(theme === 'dark' ? 'Switch to light' : 'Switch to dark', () => setTheme(theme === 'dark' ? 'light' : 'dark')),
      line(),
      item(studioOpen ? 'Close Viewport Studio' : 'Open Viewport Studio', toggleStudio),
      item('Device frames', () => setFrames(!prefs.frames), prefs.frames),
      item('Side panel', () => setView(view === 'panel' ? 'pill' : 'panel'), view === 'panel'),
      line(),
      item('Keep on every site', () => setEverywhere(!prefs.everywhere), Boolean(prefs.everywhere)),
      item('Hide on this site', () => setVisible(false))
    );
    root.appendChild(ui.menu);
    const box = ui.menu.getBoundingClientRect();
    ui.menu.style.left = `${clamp(e.clientX, 8, Math.max(8, window.innerWidth - box.width - 8))}px`;
    ui.menu.style.top = `${clamp(e.clientY, 8, Math.max(8, window.innerHeight - box.height - 8))}px`;
    ui.menu.querySelector('.menu-item').focus();
  }

  function onMenuKey(e) {
    const items = Array.from(ui.menu.querySelectorAll('.menu-item'));
    const at = items.indexOf(root.getRootNode().activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items[(next + items.length) % items.length].focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      closeMenu();
    }
  }

  // Opens at once. Fades out only when the mouse closed it.
  function closeMenu(fade) {
    if (!ui.menu) return;
    const { menu } = ui;
    ui.menu = null;
    if (fade) {
      menu.inert = true;
      menu.classList.add('closing');
      setTimeout(() => menu.remove(), 120);
    } else menu.remove();
    if (menuReturn && menuReturn.isConnected) menuReturn.focus();
    menuReturn = null;
  }

  function setFrames(on) {
    setPref('frames', on);
    layoutStudio();
    renderAll();
  }

  function setEverywhere(on) {
    setPref('everywhere', on);
    // Turning it off shouldn't make the HUD vanish from the site you're on.
    if (visible) rememberVisible(true);
    renderAll();
    registerMenus();
    toast(on ? 'Dev HUD now shows on every site' : 'Dev HUD only shows on sites where you turn it on');
  }

  // ---------------------------------------------------------------------------
  // Pill, panel and tabs
  // ---------------------------------------------------------------------------

  function setView(next) {
    const held = root.getRootNode().activeElement;
    const inside = Boolean(held) && root.contains(held);
    view = next;
    setSite('view', next);
    renderAll();
    layoutStudio();
    markDirty();
    // The button you pressed just went away, so move focus to its counterpart.
    if (inside && (!held.isConnected || held.closest('[hidden]'))) {
      const home = view === 'panel' ? ui.head : studioOpen ? ui.bar : ui.pill;
      const twin = home.querySelector('[data-k="view"]');
      if (twin) twin.focus({ preventScroll: true });
    }
  }

  // Panels, tabs and switches only move after a mouse or touch click. Keyboard actions are instant.
  let motionTimer = 0;
  function allowMotion(e) {
    if (!e.detail || !root) return;
    clearTimeout(motionTimer);
    root.dataset.animate = '';
    motionTimer = setTimeout(stopMotion, 320);
  }

  function stopMotion() {
    clearTimeout(motionTimer);
    if (root) delete root.dataset.animate;
  }

  function setSide(side) {
    setPref('side', side);
    renderAll();
    layoutStudio();
  }

  function setTab(id) {
    if (id !== prefs.tab && ui.body) ui.body.replaceChildren();
    setPref('tab', id);
    if (id === 'tweak' && inspecting && pins.length) setInspecting(false);
    else renderPanel();
    markDirty();
    if (ui.body) ui.body.scrollTop = 0;
  }

  function renderAll() {
    if (!root) return;
    root.dataset.side = prefs.side;
    renderPill();
    renderPanel();
    renderStudioBar();
    updateMetrics();
  }

  const keyOf = (node) => (node.nodeType === 1 ? node.getAttribute('data-k') : null);

  function canUpdate(old, next) {
    return old.nodeName === next.nodeName && !live.has(next) && !/^(INPUT|TEXTAREA|SELECT)$/.test(next.nodeName);
  }

  // Makes an existing element match a freshly built one, so its transitions, hover and focus carry on.
  function update(old, next) {
    if (old.nodeType !== 1) {
      if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue;
      return;
    }
    const mine = /^(style|open|data-copied)$/; // style is set below; the other two belong to the live element
    for (const name of old.getAttributeNames()) if (!mine.test(name) && !next.hasAttribute(name)) old.removeAttribute(name);
    for (const name of next.getAttributeNames()) {
      if (!mine.test(name) && old.getAttribute(name) !== next.getAttribute(name)) old.setAttribute(name, next.getAttribute(name));
    }
    if (old.style.cssText !== next.style.cssText) old.style.cssText = next.style.cssText;
    setHandlers(old, handlers.get(next) || {});
    reconcile(old, Array.from(next.childNodes));
  }

  function reconcile(parent, nodes) {
    const wanted = new Set(nodes.map(keyOf).filter(Boolean));
    const known = new Map();
    for (const child of Array.from(parent.childNodes)) {
      const key = keyOf(child);
      if (!key) continue;
      if (wanted.has(key) && !known.has(key)) known.set(key, child);
      else child.remove();
    }
    let at = parent.firstChild;
    for (const node of nodes) {
      const key = keyOf(node);
      let old = null;
      if (key) old = known.get(key) || null;
      else if (at && !keyOf(at) && at.nodeName === node.nodeName) old = at;
      known.delete(key);
      if (!old) {
        parent.insertBefore(node, at);
        continue;
      }
      if (old !== at) parent.insertBefore(old, at);
      if (canUpdate(old, node)) {
        update(old, node);
        at = old.nextSibling;
      } else {
        parent.replaceChild(node, old);
        at = node.nextSibling;
      }
    }
    while (at) {
      const next = at.nextSibling;
      at.remove();
      at = next;
    }
  }

  // Updates a container in place while keeping keyboard focus and scroll position.
  function refill(container, ...children) {
    const active = container.getRootNode().activeElement;
    const key = active && container.contains(active) ? keyOf(active) : null;
    const nodes = children.flat(Infinity).filter(Boolean).map((n) => (n.nodeType ? n : document.createTextNode(String(n))));
    reconcile(container, nodes);
    if (tipOwner && !tipOwner.isConnected) {
      hideTip();
      tipOwner = null;
    }
    if (!key || container.getRootNode().activeElement === active) return;
    const again = Array.from(container.querySelectorAll('[data-k]')).find((el) => keyOf(el) === key);
    if (again) again.focus({ preventScroll: true });
  }

  function statusBits() {
    return [
      h('span', { class: 'dot', 'data-m': 'dot' }),
      h('strong', { class: 'mono', 'data-m': 'bp' }),
      h('span', { class: 'mono', 'data-m': 'size' }),
      h('span', { class: 'mono muted', 'data-m': 'dpr' }),
      h('span', { class: 'env mono' }, getEnv()),
      h('button', {
        type: 'button', class: 'btn overflow mono', 'data-m': 'overflow', 'data-k': 'overflow', hidden: true,
        'data-tip': 'The page scrolls sideways. Click to find what causes it.',
        onclick: () => {
          if (view !== 'panel') setView('panel');
          setTab('audit');
          runAudit();
        },
      }),
    ];
  }

  function renderPill() {
    ui.pill.hidden = view !== 'pill' || studioOpen;
    if (ui.pill.hidden) {
      ui.pill.replaceChildren();
      return;
    }
    refill(
      ui.pill,
      h('div', { class: 'status', 'data-tip': `Frontend Dev HUD ${VERSION}. Right-click for options.` }, statusBits()),
      h('span', { class: 'sep' }),
      iconButton('inspect', 'Inspect elements', () => setInspecting(!inspecting), { pressed: inspecting, keys: 'Alt+Shift+I' }),
      iconButton('viewports', 'Viewport Studio', toggleStudio, { keys: 'Alt+Shift+V' }),
      iconButton('outlines', 'Layout outlines', () => setOutlines(!outlinesOn), { pressed: outlinesOn, keys: 'Alt+Shift+O' }),
      iconButton('grid', '12-column grid', () => setGrid(!gridOn), { pressed: gridOn, keys: 'Alt+Shift+G' }),
      h('span', { class: 'sep' }),
      iconButton('panel', 'Open side panel', () => setView('panel'), { k: 'view', keys: 'Alt+Shift+P' }),
      iconButton('close', 'Hide on this site', () => setVisible(false), { keys: 'Alt+Shift+D' })
    );
  }

  function renderPanel() {
    if (!ui.panel) return;
    ui.panel.hidden = view !== 'panel';
    ui.progress = null;
    if (ui.panel.hidden) return;
    const tabIndex = TABS.findIndex((t) => t.id === prefs.tab);
    refill(
      ui.head,
      h('div', { class: 'status' }, statusBits()),
      iconButton('swap', `Move to the ${prefs.side === 'right' ? 'left' : 'right'}`, () => setSide(prefs.side === 'right' ? 'left' : 'right'), { k: 'side' }),
      iconButton('collapse', 'Collapse', () => setView('pill'), { k: 'view', keys: 'Alt+Shift+P' }),
      iconButton('close', 'Hide on this site', () => setVisible(false), { keys: 'Alt+Shift+D' })
    );
    ui.tabs.style.setProperty('--at', String(tabIndex));
    refill(
      ui.tabs,
      TABS.map((t) =>
        h(
          'button',
          {
            type: 'button', role: 'tab', id: `tab-${t.id}`, class: 'tab', 'data-k': t.id, 'aria-controls': 'panel-body',
            'aria-selected': String(t.id === prefs.tab), tabindex: t.id === prefs.tab ? 0 : -1,
            onclick: () => setTab(t.id),
          },
          t.label,
          t.id === 'review' ? h('span', { class: 'count', 'data-count': '' }) : ''
        )
      )
    );
    ui.body.setAttribute('aria-labelledby', `tab-${prefs.tab}`);
    const render = { inspect: inspectTab, tweak: tweakTab, viewports: viewportsTab, audit: auditTab, review: reviewTab }[prefs.tab] || inspectTab;
    const scroll = ui.body.scrollTop;
    refill(ui.body, render());
    ui.body.scrollTop = scroll;
    renderCounts();
    updateMetrics();
  }

  function renderCounts() {
    const el = root && root.querySelector('[data-count]');
    if (!el) return;
    const total = review.notes.length + review.changes.length;
    el.textContent = total ? String(total) : '';
    el.hidden = !total;
  }

  function onTabKey(e) {
    const at = TABS.findIndex((t) => t.id === prefs.tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setTab(TABS[(next + TABS.length) % TABS.length].id);
    ui.tabs.children[(next + TABS.length) % TABS.length].focus();
  }

  // --- Inspect tab ---

  function inspectTab() {
    const el = selected();
    return [
      section(
        '',
        h(
          'div',
          { class: 'line' },
          button(inspecting ? 'Stop inspecting' : 'Inspect elements', () => setInspecting(!inspecting), { k: 'inspect', cls: `grow tall ${inspecting ? 'on' : el ? '' : 'primary'}`, icon: 'inspect', tip: inspecting ? 'Stop inspecting' : 'Inspect elements', keys: 'Alt+Shift+I' }),
          typeof window.EyeDropper === 'function' ? iconButton('dropper', 'Pick a colour from the screen', pickColor) : ''
        ),
        prefs.colors.length
          ? h('div', { class: 'chips' }, prefs.colors.map((c) => colorChip(c, () => copyText(c, `Copied ${c}`), `Copy ${c}`)))
          : '',
        h(
          'p',
          { class: 'hint' },
          inspecting
            ? 'Click to select, then hover another element to see the distance. Shift+click selects more. Up and down arrows move to the parent or child.'
            : el
              ? 'Hover any element to see its padding, margin and gaps.'
              : 'Hover any element to see its padding, margin and gaps. Click one to select it.'
        )
      ),
      el ? selectedSections(el) : '',
    ];
  }

  function colorChip(hex, onclick, label, extra) {
    return h(
      'button',
      { type: 'button', class: 'chip mono', 'data-k': `chip-${hex}`, 'data-tip': label, 'aria-label': label, onclick },
      h('i', { style: { background: hex } }),
      hex,
      extra ? h('span', { class: 'muted' }, extra) : ''
    );
  }

  let noteDraft = ''; // survives re-renders and picking another element

  function elementHeader(el) {
    const component = componentOf(el);
    const rect = el.getBoundingClientRect();
    return h(
      'div',
      { class: 'line' },
      h(
        'div',
        { class: 'grow clip' },
        h('strong', { class: 'mono' }, nameOf(el)),
        h('small', {}, `${component ? `<${component}> · ` : ''}${round(rect.width)}×${round(rect.height)}`)
      ),
      iconButton('up', 'Select parent', () => moveSelection('up')),
      iconButton('close', 'Clear selection', () => {
        pins = [];
        markDirty();
        renderPanel();
      })
    );
  }

  // --- Tweak tab ---

  function tweakTab() {
    const el = selected();
    return [
      section(
        '',
        button(inspecting ? 'Cancel picking' : el ? 'Pick another element' : 'Pick an element', () => setInspecting(!inspecting), {
          k: 'inspect', cls: `wide tall ${inspecting ? 'on' : el ? '' : 'primary'}`, icon: 'inspect', tip: 'Pick the element to change', keys: 'Alt+Shift+I',
        }),
        inspecting || !el
          ? h('p', { class: 'hint' }, inspecting ? 'Click the element you want to change.' : 'Pick an element, then change its spacing, radius, text and colours. Nothing covers it while you work.')
          : ''
      ),
      el ? tweakSections(el) : '',
    ];
  }

  function tweakSections(el) {
    const readouts = keep(h('div', { class: 'readouts' }));
    const undo = keep(button('Undo changes to this element', () => {
      revertChange(changeFor(el, false));
      renderAll();
    }, { cls: 'wide' }));
    const refresh = () => {
      refill(readouts, readoutLines(el));
      undo.hidden = !changeFor(el, false);
    };
    const change = (prop) => (value, dragging) => {
      tweak(el, prop, value, dragging);
      refresh();
    };
    refresh();
    return [
      h(
        'section',
        {},
        elementHeader(el),
        choices('Tweak with', [['written', 'Written'], ['visual', 'Visual']], prefs.tweakMode, (mode) => {
          setPref('tweakMode', mode);
          renderPanel();
        }),
        prefs.tweakMode === 'visual' ? visualFields(el, change) : writtenFields(el, change),
        undo
      ),
      section(
        '',
        readouts,
        toggleRow('Show guides', prefs.guides, (on) => {
          setPref('guides', on);
          markDirty();
          renderPanel();
        }, 'Colours the padding and margin on the page')
      ),
    ];
  }

  // --- Inspect tab, once something is selected ---

  function selectedSections(el) {
    const note = h('textarea', {
      rows: 2, 'data-k': 'note', value: noteDraft, oninput: (e) => { noteDraft = e.target.value; }, placeholder: 'What should change here?', 'aria-label': 'Review note',
      onkeydown: (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
      },
    });
    const save = () => {
      const text = note.value.trim();
      if (!text) {
        note.focus();
        return;
      }
      addNote(el, text);
      note.value = noteDraft = '';
    };
    const pair = pins.slice(-2);
    return [
      h(
        'section',
        {},
        elementHeader(el),
        h('div', { class: 'readouts' }, styleLines(el), readoutLines(el)),
        copyButton('Copy for AI', () => pins.map(describeForAi).join('\n\n'), pins.length > 1 ? `Copied ${pins.length} elements` : 'Copied for AI', { cls: 'primary wide' }),
        button('Tweak this element', () => setTab('tweak'), { cls: 'wide' })
      ),
      section('Review note', note, button('Save note', save, { cls: 'wide', tip: 'Save note', keys: 'Ctrl+Enter' })),
      pair.length === 2 ? compareSection(pair[0], pair[1]) : '',
    ];
  }

  function hasGap(el) {
    return /flex|grid/.test(styleOf(el).display);
  }

  function writtenFields(el, change) {
    return [
      boxEditor(el, change),
      h(
        'div',
        { class: 'fields' },
        numberField('Font size', el, 'font-size', change, 1),
        numberField('Line height', el, 'line-height', change, 1),
        weightField(el, change),
        numberField('Radius', el, 'border-radius', change, 0),
        hasGap(el) ? numberField('Gap', el, 'gap', change, 0) : '',
        colorField('Text', el, 'color', change),
        colorField('Background', el, 'background-color', change)
      ),
    ];
  }

  // The same values as sliders, each with its number beside it.
  function visualFields(el, change) {
    const { margin, padding } = boxOf(el);
    const rect = el.getBoundingClientRect();
    const fontSize = px(readTweakable(el, 'font-size'));
    const lineHeight = readTweakable(el, 'line-height');
    const length = (label, prop, value, min, max, start) =>
      sliderField(label, { value, start, min, max, onvalue: (n, dragging) => change(prop)(`${n}px`, dragging) });
    return [
      sideSliders('padding', padding, 0, change),
      sideSliders('margin', margin, -64, change),
      h(
        'div',
        { class: 'dials' },
        length('Radius', 'border-radius', lengthOf(el, 'border-radius'), 0, clamp(Math.ceil(Math.min(rect.width, rect.height) / 2), 16, 200)),
        hasGap(el) ? length('Gap', 'gap', lengthOf(el, 'gap'), 0, 96) : '',
        length('Font size', 'font-size', round(fontSize), 8, Math.max(72, Math.ceil(fontSize * 1.5))),
        length('Line height', 'line-height', lineHeight === 'normal' ? '' : round(px(lineHeight)), 8, Math.max(96, Math.ceil(fontSize * 2.5)), round(fontSize * 1.2)),
        sliderField('Weight', { value: Number(styleOf(el).fontWeight), min: 100, max: 900, step: 100, onvalue: (n, dragging) => change('font-weight')(String(n), dragging) })
      ),
      h('div', { class: 'fields' }, colorField('Text', el, 'color', change), colorField('Background', el, 'background-color', change)),
    ];
  }

  // Padding or margin as one, two or four sliders. Starts with the fewest that match the element.
  function sideSliders(name, box, min, change) {
    const pairs = box.top === box.bottom && box.left === box.right;
    const mode = sideModes[name] || (pairs ? (box.top === box.left ? 'all' : 'pairs') : 'each');
    const rows = {
      all: [['All sides', SIDES]],
      pairs: [['Top, bottom', ['top', 'bottom']], ['Left, right', ['left', 'right']]],
      each: SIDES.map((s) => [s[0].toUpperCase() + s.slice(1), [s]]),
    }[mode];
    const max = Math.max(96, ...SIDES.map((s) => Math.ceil(box[s] * 1.25)));
    return h(
      'div',
      { class: 'dials', role: 'group', 'aria-label': name },
      h(
        'div',
        { class: 'line' },
        h('span', { class: `grow key ${name}-key` }, name[0].toUpperCase() + name.slice(1)),
        h('div', { class: 'mode' }, choices(`${name} sides`, [['all', 'All'], ['pairs', 'Pairs'], ['each', 'Each']], mode, (next) => {
          sideModes[name] = next;
          renderPanel();
        }))
      ),
      rows.map(([label, sides]) => {
        const values = sides.map((s) => round(box[s]));
        const same = values.every((v) => v === values[0]);
        return sliderField(label, {
          name: `${name} ${sides.length === 1 ? sides[0] : label.toLowerCase()}`,
          value: same ? values[0] : '',
          empty: 'mixed',
          start: Math.max(...values),
          min: Math.min(min, ...values),
          max,
          numberMin: min < 0 ? -999 : 0,
          onvalue: (n, dragging) => sides.forEach((s) => change(`${name}-${s}`)(`${n}px`, dragging)),
        });
      })
    );
  }

  // A slider and a number that follow each other. Typed numbers may go past the end of the slider.
  function sliderField(label, { name = label, value, start = value, min, max, step = 1, numberMin = min, empty = 'auto', onvalue }) {
    const number = stepInput(value, name, numberMin, (n) => {
      range.value = n;
      fill();
      onvalue(n);
    }, '', step);
    if (value === '') number.placeholder = empty;
    const slide = (dragging) => {
      const n = Number(range.value);
      number.show(n);
      fill();
      onvalue(n, dragging);
    };
    const range = h('input', {
      type: 'range', min, max, step, value: start, class: 'dial', 'data-k': `${name} slider`, 'aria-label': name,
      oninput: () => slide(true),
      onchange: () => slide(false),
    });
    const fill = () => range.style.setProperty('--p', String((Number(range.value) - min) / (max - min || 1)));
    fill();
    return h('div', { class: 'dial-row' }, h('span', { 'aria-hidden': 'true' }, label), range, number);
  }

  function styleLines(el) {
    const { margin, padding, cs } = boxOf(el);
    const line = (label, value) => h('div', { class: 'row' }, h('span', {}, label), h('span', { class: 'mono' }, value));
    return [
      line('Padding', sidesText(padding)),
      line('Margin', sidesText(margin)),
      hasGap(el) ? line('Gap', `${lengthOf(el, 'gap')}px`) : '',
      line('Radius', cs.borderTopLeftRadius || '0px'),
      line('Text', `${cs.fontSize} · ${cs.fontWeight} · ${toHex(parseColor(cs.color))}`),
    ];
  }

  function readoutLines(el) {
    const c = contrastOf(el);
    const classes = spacingClasses(el);
    const off = offScaleSpacing(el);
    return [
      h('div', { class: 'row' }, h('span', {}, 'Contrast'),
        c
          ? h('span', { class: `mono ${c.pass ? 'ok' : 'bad'}` }, `${c.ratio}:1 ${c.pass ? 'passes' : `needs ${c.needed}:1`}`)
          : h('span', { class: 'muted' }, 'Over an image, check by eye')),
      classes.length ? h('div', { class: 'row' }, h('span', {}, 'Tailwind'), h('code', {}, classes.join(' '))) : '',
      off.length
        ? h('p', { class: 'warn' }, `Off your ${prefs.spacingBase}px scale: ${off.map((o) => `${o.prop} ${o.value}px`).join(', ')}`)
        : '',
    ];
  }

  // Margin and padding laid out around the element, each side editable.
  function boxEditor(el, change) {
    const { margin, padding } = boxOf(el);
    const rect = el.getBoundingClientRect();
    const side = (name, box, s) =>
      stepInput(round(box[s]), `${name} ${s}`, name === 'margin' ? -999 : 0, (n) => change(`${name}-${s}`)(`${n}px`), `box-${s}`);
    const ring = (name, box, inner) =>
      h('div', { class: `ring ${name}` }, h('span', { class: 'ring-name' }, name), SIDES.map((s) => side(name, box, s)), inner);
    return ring('margin', margin, ring('padding', padding, h('div', { class: 'core mono' }, `${round(rect.width)}×${round(rect.height)}`)));
  }

  function stepInput(value, label, min, onvalue, cls, step = 1) {
    const input = h('input', {
      type: 'text', inputmode: 'decimal', class: `num-in mono ${cls || ''}`, value, 'aria-label': label, 'data-tip': cls ? label : null, 'data-k': label, spellcheck: 'false',
    });
    let last = value;
    input.show = (n) => {
      last = n;
      input.value = n;
    };
    const commit = (n) => {
      if (!Number.isFinite(n)) {
        input.value = last;
        return;
      }
      const next = clamp(round(n), min, 9999);
      input.value = next;
      if (next === last) return;
      last = next;
      onvalue(next);
    };
    input.addEventListener('change', () => commit(input.value.trim() === '' ? NaN : Number(input.value.replace(/px$/, ''))));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('keydown', (e) => {
      const direction = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (e.key === 'Enter') input.blur();
      if (!direction) return;
      e.preventDefault();
      commit((Number(input.value) || 0) + direction * step * (e.shiftKey && step === 1 ? 10 : 1));
    });
    return input;
  }

  // A percentage radius is shown as the pixels it works out to.
  function lengthOf(el, prop) {
    const raw = readTweakable(el, prop);
    if (raw === 'normal') return '';
    return round(raw.endsWith('%') ? (px(raw) / 100) * el.getBoundingClientRect().width : px(raw));
  }

  function numberField(label, el, prop, change, min) {
    const value = lengthOf(el, prop);
    const input = stepInput(value, label, min, (n) => change(prop)(`${n}px`));
    if (value === '') input.placeholder = 'auto';
    return h('label', { class: 'field' }, h('span', {}, label), input);
  }

  function weightField(el, change) {
    const current = String(styleOf(el).fontWeight);
    const weights = [...new Set(['100', '200', '300', '400', '500', '600', '700', '800', '900', current])].sort((a, b) => a - b);
    return h(
      'label',
      { class: 'field' },
      h('span', {}, 'Weight'),
      h('select', { class: 'mono', 'data-k': 'weight', onchange: (e) => change('font-weight')(e.target.value) },
        weights.map((w) => h('option', { value: w, selected: w === current }, w)))
    );
  }

  function colorField(label, el, prop, change) {
    const value = readTweakable(el, prop);
    const text = keep(h('span', { class: 'mono' }, value === 'transparent' ? 'none' : value));
    return h(
      'label',
      { class: 'field full' },
      h('span', {}, label),
      h('span', { class: 'color' }, text,
        h('input', {
          type: 'color', value: value === 'transparent' ? '#ffffff' : value.slice(0, 7), 'data-k': label, 'aria-label': `${label} colour`,
          oninput: (e) => {
            text.textContent = e.target.value;
            change(prop)(e.target.value);
          },
        }))
    );
  }

  function compareSection(a, b) {
    const [ca, cb] = [styleOf(a), styleOf(b)];
    const show = (v) => (/^(rgb|oklch|oklab|lab|lch|color|hsl)a?\(/.test(v) ? toHex(parseColor(v)) : v);
    const rows = COMPARE_PROPS.map((p) => [p, show(ca.getPropertyValue(p)), show(cb.getPropertyValue(p))]).filter((r) => r[1] !== r[2]);
    if (!rows.length) return section('Compare', h('p', { class: 'hint' }, 'These two elements have the same styles.'));
    return section(
      `Compare: ${plural(rows.length, 'difference')}`,
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Style'), h('th', {}, nameOf(a)), h('th', {}, nameOf(b)))),
        h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r[0]), h('td', {}, r[1]), h('td', {}, r[2]))))
      ),
      copyButton('Copy differences', () =>
          [`Style differences between \`${cssPath(a)}\` (A) and \`${cssPath(b)}\` (B):`, '', ...rows.map((r) => `- ${r[0]}: A ${r[1]}, B ${r[2]}`)].join('\n'),
        'Copied differences', { cls: 'wide' })
    );
  }

  // --- Viewports tab ---

  function viewportsTab() {
    const picked = (id) => (prefs.mode === 'multi' ? prefs.multi.includes(id) : prefs.single.id === id);
    return [
      section(
        '',
        button(studioOpen ? 'Close Viewport Studio' : 'Open Viewport Studio', toggleStudio, { k: 'studio', cls: `wide ${studioOpen ? '' : 'primary'}`, icon: 'viewports', tip: studioOpen ? 'Close Viewport Studio' : 'Open Viewport Studio', keys: 'Alt+Shift+V' }),
        choices('Layout', [['single', 'One size'], ['multi', 'Side by side']], prefs.mode, setMode),
        h('div', { class: 'sizes', role: 'group', 'aria-label': 'Sizes' },
          PRESETS.map((p) => button(p.label, () => pickPreset(p.id), { pressed: picked(p.id), tip: `${p.w}×${p.h}`, k: `size-${p.id}` })))
      ),
      section(
        'Sync previews',
        toggleRow('Scroll', prefs.syncScroll, (on) => { setPref('syncScroll', on); renderPanel(); }),
        toggleRow('Clicks', prefs.syncClick, (on) => { setPref('syncClick', on); renderPanel(); }, 'Form submits never sync'),
        toggleRow('Typing', prefs.syncType, (on) => { setPref('syncType', on); renderPanel(); })
      ),
      section(
        'Stress test content',
        h('p', { class: 'hint' }, selected() ? 'Applies to the selected element.' : 'Applies to the whole page. Select an element to test just that.'),
        choices('Stress', [['long', 'Long'], ['short', 'Short'], ['empty', 'Missing'], ['', 'Off']], stressMode, (mode) => {
          if (mode) applyStress(mode, selected());
          else {
            resetStress();
            updateMetrics();
            markDirty();
          }
          renderPanel();
        })
      ),
      section(
        'Overlays',
        toggleRow('Layout outlines', outlinesOn, setOutlines),
        toggleRow('12-column grid', gridOn, setGrid)
      ),
      section(
        'Studio look',
        swatches(),
        prefs.bg === 'image' ? [slider('Blur', 'blur', 0, 60, 'px'), slider('Brightness', 'brightness', 20, 120, '%'), button('Change my image…', uploadWallpaper, { cls: 'wide' })] : '',
        toggleRow('Device frames', prefs.frames, setFrames),
        toggleRow('Light theme', theme === 'light', (on) => setTheme(on ? 'light' : 'dark'))
      ),
      section('', toggleRow('Keep on every site', Boolean(prefs.everywhere), setEverywhere, 'Off: only where you turn it on')),
    ];
  }

  // --- Audit tab ---

  function auditTab() {
    const running = audit.status === 'running';
    if (running) ui.progress = keep(h('p', { class: 'hint progress', style: { '--p': String(audit.progress / 100) } }, `Checking… ${audit.progress}%`));
    const found = audit.status === 'done' ? audit.issues.filter((g) => g.items.length) : [];
    const total = found.reduce((sum, g) => sum + g.items.length, 0);
    return [
      section(
        '',
        total ? h('strong', { class: 'total' }, `${plural(total, 'issue')} in ${plural(found.length, 'area')}`) : '',
        h('div', { class: 'line' },
          total ? copyButton('Copy issues for AI', auditAsPrompt, 'Copied issues', { cls: 'primary grow' }) : '',
          button(audit.status === 'done' ? 'Run again' : 'Run audit', runAudit, { k: 'audit', cls: total ? 'tall' : 'primary grow', icon: 'audit', disabled: running })),
        running ? ui.progress : '',
        audit.status === 'idle' ? h('p', { class: 'hint' }, 'Finds sideways scroll, low contrast, missing alt text, small tap targets, oversized images and off-scale spacing.') : '',
        audit.status === 'done'
          ? h('p', { class: 'hint' }, `Checked at ${audit.at}. ${found.length ? 'Click an item to find it on the page.' : ''}${audit.skipped ? ` Large page: the last ${audit.skipped} elements were skipped.` : ''}`)
          : '',
        h('div', { class: 'row' }, h('span', {}, 'Spacing scale'),
          choices('Scale', [[4, '4px'], [8, '8px']], prefs.spacingBase, (n) => { setPref('spacingBase', n); if (audit.status === 'done') runAudit(); else renderPanel(); })),
        toggleRow('Show keyboard tab order', tabOrderOn, setTabOrder, tabOrderOn ? plural(tabEls.length, 'stop') : '')
      ),
      audit.status === 'done' && !found.length ? section('', h('p', { class: 'line ok' }, icon('check', 16), 'No issues found.')) : '',
      found.map(issueGroup),
      audit.status === 'done' ? styleSections() : '',
    ];
  }

  function issueGroup(group) {
    const goTo = (el) => {
      if (!isLive(el)) {
        toast('That element is no longer on the page. Run the audit again.');
        return;
      }
      pins = [el];
      reveal(el);
    };
    return h(
      'details',
      { open: group.items.length <= 6, 'data-k': `group-${group.title}` },
      h('summary', {}, icon('chevron', 14), h('span', { class: 'grow' }, group.title, h('small', {}, group.hint)), h('span', { class: 'count' }, group.items.length)),
      group.items.slice(0, MAX_LISTED).map(({ el, detail }) =>
        h('button', { type: 'button', class: 'item', onclick: () => goTo(el) }, h('span', { class: 'mono' }, nameOf(el)), h('small', {}, detail))
      ),
      group.items.length > MAX_LISTED ? h('p', { class: 'hint' }, `…and ${group.items.length - MAX_LISTED} more`) : ''
    );
  }

  function styleSections() {
    const byUse = (map) => [...map.entries()].sort((a, b) => b[1].length - a[1].length);
    const show = (els) => {
      const live = els.filter(isLive);
      if (live[0]) live[0].scrollIntoView({ block: 'center' });
      highlight(live);
    };
    const { colors, sizes, fonts, radii, shadows } = audit.styles;
    const chips = (title, map) =>
      map.size
        ? section(`${title} (${map.size})`, h('div', { class: 'chips' }, byUse(map).slice(0, 30).map(([value, els]) =>
            h('button', { type: 'button', class: 'chip mono', 'data-k': `${title}-${value}`, 'data-tip': `Show ${plural(els.length, 'use')} of ${value}`, onclick: () => show(els) },
              h('span', { class: 'clip' }, value), h('span', { class: 'muted' }, `×${els.length}`)))))
        : '';
    return [
      section(
        `Colours (${colors.size})`,
        audit.similar.size ? h('p', { class: 'warn' }, `${audit.similar.size} colours are nearly the same as another. Could they be one?`) : '',
        h('div', { class: 'chips' }, byUse(colors).slice(0, 48).map(([hex, els]) =>
          colorChip(hex, () => show(els), `Show ${plural(els.length, 'use')} of ${hex}`, `×${els.length}${audit.similar.has(hex) ? ' ≈' : ''}`)))
      ),
      chips('Font sizes', sizes),
      chips('Fonts', fonts),
      chips('Corner radii', radii),
      chips('Shadows', shadows),
    ];
  }

  // --- Review tab ---

  function reviewTab() {
    const { notes, changes } = review;
    if (!notes.length && !changes.length) {
      return section(
        '',
        h('strong', {}, 'Nothing to review yet'),
        h('p', { class: 'hint' }, 'Select an element, then add a note or tweak its styles. Everything collects here, stays after a reload, and copies as one list for Claude.'),
        button('Inspect elements', () => { setPref('tab', 'inspect'); setInspecting(true); }, { cls: 'primary wide', icon: 'inspect' })
      );
    }
    const goTo = (item) => {
      const el = activeDocs().map((d) => findIn(d, item.selector)).find(Boolean);
      if (!el) {
        toast('That element is not on the page right now');
        return;
      }
      pins = [el];
      reveal(el);
    };
    return [
      section('', copyButton('Copy review for Claude', reviewAsPrompt, 'Copied review', { cls: 'primary wide' })),
      notes.length
        ? section(
            `Notes (${notes.length})`,
            notes.map((note, i) =>
              h(
                'div',
                { class: 'card', 'data-k': `card-${note.id}` },
                h('div', { class: 'line' },
                  h('span', { class: 'badge note still' }, i + 1),
                  h('button', { type: 'button', class: 'link grow clip mono', onclick: () => goTo(note) }, note.name),
                  iconButton('trash', `Delete note ${i + 1}`, () => removeNote(note))),
                h('textarea', {
                  rows: 2, value: note.comment, 'aria-label': `Note ${i + 1}`, 'data-k': `note-${note.id}`,
                  onchange: (e) => {
                    note.comment = e.target.value.trim() || note.comment;
                    e.target.value = note.comment;
                    saveReview();
                  },
                }),
                h('small', {}, note.viewport)
              )
            )
          )
        : '',
      changes.length
        ? section(
            `Style changes (${changes.length})`,
            changes.map((c) =>
              h(
                'div',
                { class: 'card', 'data-k': `card-${c.id}` },
                h('div', { class: 'line' },
                  h('button', { type: 'button', class: 'link grow clip mono', onclick: () => goTo(c) }, c.name),
                  button('Undo', () => { revertChange(c); renderPanel(); }, { k: `undo-${c.id}`, aria: `Undo changes to ${c.name}` })),
                Object.entries(c.props).map(([p, v]) => h('div', { class: 'row mono' }, h('span', {}, p), h('span', {}, `${v.from} → ${v.to}`)))
              )
            ),
            h('div', { class: 'line' },
              copyButton('Copy CSS', changesAsCss, 'Copied CSS', { cls: 'grow' }),
              copyButton('Copy Tailwind', changesAsTailwind, 'Copied Tailwind classes', { cls: 'grow' })),
            h('p', { class: 'hint' }, 'A reload or re-render can clear these from the page. The list stays.'),
            button('Reapply to page', reapplyChanges, { cls: 'wide' })
          )
        : '',
      section('', button('Clear review', clearReview, { cls: 'wide quiet', icon: 'trash' })),
    ];
  }

  function clearReview() {
    const owner = review;
    const backup = { notes: review.notes, changes: review.changes };
    [...review.changes].forEach(revertChange);
    review.notes = [];
    saveReview();
    renderAll();
    toast('Review cleared', {
      label: 'Undo',
      run: () => {
        if (review !== owner) return;
        Object.assign(review, backup);
        saveReview();
        reapplyChanges();
        renderAll();
      },
    });
  }

  // --- Studio bar ---

  function renderStudioBar() {
    if (!ui.bar) return;
    const multi = prefs.mode === 'multi';
    const spec = currentSpecs()[0];
    const sizeInput = (label, value) =>
      h('input', { type: 'number', class: 'mono size-in', min: 240, max: 3840, value, 'aria-label': label, 'data-k': label });
    const wIn = sizeInput('Preview width', spec.w);
    const hIn = sizeInput('Preview height', spec.h);
    const apply = () => {
      const [w, hgt] = [Number(wIn.value), Number(hIn.value)];
      if (w > 0 && hgt > 0) setCustomSize(w, hgt);
    };
    [wIn, hIn].forEach((input) => input.addEventListener('change', apply));
    refill(
      ui.bar,
      choices('Preview layout', [['single', 'One'], ['multi', 'Side by side']], prefs.mode, setMode),
      h('span', { class: 'sep' }),
      PRESETS.map((p) =>
        button(h('span', {}, p.label, h('span', { class: 'muted mono wide-only' }, ` ${p.w}`)), () => pickPreset(p.id), {
          k: `bar-${p.id}`, pressed: multi ? prefs.multi.includes(p.id) : prefs.single.id === p.id, tip: `${p.w}×${p.h}`,
        })
      ),
      h('span', { class: 'sep' }),
      multi ? '' : [wIn, h('span', { class: 'muted' }, '×'), hIn],
      iconButton('rotate', 'Rotate', () => { setPref('rotated', !prefs.rotated); layoutStudio(); renderAll(); }, { pressed: prefs.rotated }),
      button(ui.fitBtn ? ui.fitBtn.textContent : 'Fit', () => { setPref('fit', !prefs.fit); layoutStudio(); renderStudioBar(); },
        { k: 'fit', cls: 'fit', pressed: prefs.fit, tip: 'Switch between fitting the screen and actual size' }),
      iconButton('reload', 'Reload every preview', reloadPanes),
      h('span', { class: 'grow' }),
      iconButton('panel', 'Side panel', () => setView(view === 'panel' ? 'pill' : 'panel'), { k: 'view', pressed: view === 'panel', keys: 'Alt+Shift+P' }),
      button('Close', closeStudio, { tip: 'Close Viewport Studio', keys: 'Esc', aria: 'Close Viewport Studio', icon: 'close' })
    );
    ui.fitBtn = ui.bar.querySelector('[data-k="fit"]');
    measureBar();
  }

  // The bar wraps on narrow screens, and the panel sits right below it.
  function measureBar() {
    root.style.setProperty('--bar-h', `${ui.bar.offsetHeight || 44}px`);
  }

  function reloadPanes() {
    for (const pane of panes) {
      pane.state = 'loading';
      pane.loaded = false;
      pane.doc = null;
      renderPaneState(pane);
      pane.iframe.src = location.href;
    }
  }

  // ---------------------------------------------------------------------------
  // Live page metrics
  // ---------------------------------------------------------------------------

  function updateMetrics() {
    if (!root || !visible) return;
    const w = window.innerWidth;
    const bp = getBreakpoint(w);
    const dpr = window.devicePixelRatio || 1;
    const over = overflowAmount(mainDoc());
    const set = (name, fn) => root.querySelectorAll(`[data-m="${name}"]`).forEach(fn);
    set('dot', (el) => { el.style.backgroundColor = bp.color; });
    set('bp', (el) => { el.textContent = bp.name; });
    set('size', (el) => { el.textContent = `${w}×${window.innerHeight}`; });
    set('dpr', (el) => { el.textContent = `${round(dpr)}x`; });
    set('overflow', (el) => {
      el.hidden = over === 0;
      el.textContent = `+${over}px wide`;
    });
  }

  function checkPageChange() {
    if (review.key === pageKey()) return;
    // Single-page apps change the address without a reload.
    review = loadReview();
    changeEls.clear();
    pins = pins.filter(isLive);
    auditRun += 1;
    audit = { status: 'idle' };
    renderPanel();
    markDirty();
  }

  let watchTimer = 0;
  function scheduleCheck() {
    if (watchTimer) return;
    watchTimer = setTimeout(() => {
      watchTimer = 0;
      if (!visible) return;
      checkPageChange();
      updateMetrics();
      if (tabOrderOn) tabEls = findTabOrder();
      if (review.notes.length) kick();
    }, 400);
  }

  function onResize() {
    updateMetrics();
    layoutStudio();
    markDirty();
  }

  // ---------------------------------------------------------------------------
  // Mounting. The HUD puts itself back if a framework wipes it from the page.
  // ---------------------------------------------------------------------------

  let revives = 0;
  let lastRevive = 0;
  let removeSheet = null;
  const pageWatcher = new MutationObserver(scheduleCheck);
  const keeper = new MutationObserver(() => {
    if (!visible || !hostEl || hostEl.isConnected || !document.documentElement) return;
    revives = Date.now() - lastRevive > 5000 ? 1 : revives + 1;
    lastRevive = Date.now();
    if (revives > 50) {
      keeper.disconnect(); // the page keeps removing it; don't fight forever
      return;
    }
    document.documentElement.appendChild(hostEl);
    watchPage();
    syncDocEffects();
  });

  function watchPage() {
    keeper.disconnect();
    keeper.observe(document, { childList: true });
    keeper.observe(document.documentElement, { childList: true });
    pageWatcher.disconnect();
    if (document.body) pageWatcher.observe(document.body, { childList: true, subtree: true });
  }

  // Typing or clicking in the HUD must not trigger the page's shortcuts or close its menus.
  const PRIVATE_EVENTS = ['keydown', 'keyup', 'keypress', 'input', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'touchstart', 'focusin', 'focusout', 'wheel'];

  function mount() {
    if (hostEl) return;
    hostEl = document.createElement('div');
    hostEl.id = 'vm-devhud-host';
    const hostStyle = { all: 'initial', position: 'fixed', inset: '0', 'z-index': '2147483647', 'pointer-events': 'none', display: 'block' };
    for (const [p, v] of Object.entries(hostStyle)) hostEl.style.setProperty(p, v, 'important');
    PRIVATE_EVENTS.forEach((type) => hostEl.addEventListener(type, (e) => e.stopPropagation(), { passive: true }));

    const shadow = hostEl.attachShadow({ mode: 'open' });
    root = h('div', { class: 'root', 'data-theme': theme });
    ui = {};
    ui.layer = h('div', { class: 'layer', 'aria-hidden': 'true' });
    ui.pill = h('div', { class: 'pill', role: 'region', 'aria-label': 'Dev HUD', oncontextmenu: openMenu });
    ui.head = h('header', { oncontextmenu: openMenu });
    ui.tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Dev HUD tools', onkeydown: onTabKey });
    ui.body = h('div', { class: 'body', id: 'panel-body', role: 'tabpanel', onscroll: hideTip });
    ui.panel = h('aside', { class: 'panel', 'aria-label': 'Dev HUD panel' }, ui.head, ui.tabs, ui.body);
    ui.toast = h('div', { class: 'toast', role: 'status', onpointerenter: holdToast, onpointerleave: runToast, onfocusin: holdToast, onfocusout: runToast });
    ui.say = h('div', { class: 'sr', role: 'status' });
    ui.hint = h('div', { class: 'hint-tip', 'aria-hidden': 'true' });
    root.append(ui.layer, ui.pill, ui.panel, ui.toast, ui.say, ui.hint);
    root.addEventListener('click', allowMotion, true);
    root.addEventListener('pointerover', wantTip);
    root.addEventListener('pointerout', leaveTip);
    root.addEventListener('focusin', wantTip);
    root.addEventListener('focusout', leaveTip);
    root.addEventListener('pointerdown', (e) => {
      hideTip();
      if (ui.menu && !e.composedPath().includes(ui.menu)) closeMenu(true);
    });
    shadow.appendChild(root);
    document.documentElement.appendChild(hostEl);
    removeSheet = addSheet(shadow, CSS_TEXT);

    revives = 0;
    watchPage();
    bindInspect(window);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointerdown', onOutsidePress, true);
    document.addEventListener('visibilitychange', onPageShown);
    syncDocEffects();
    renderAll();
    kick();
  }

  function onOutsidePress(e) {
    if (ui.menu && !isOwnUi(e)) closeMenu(true);
  }

  function unmount() {
    if (!hostEl) return;
    closeStudio();
    resetWork();
    inspecting = false;
    keeper.disconnect();
    pageWatcher.disconnect();
    clearTimeout(watchTimer);
    watchTimer = 0;
    hideToast();
    hideTip();
    tipOwner = null;
    stopMotion();
    cancelAnimationFrame(raf);
    raf = 0;
    unbindInspect(window);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerdown', onOutsidePress, true);
    document.removeEventListener('visibilitychange', onPageShown);
    syncDocEffects();
    if (removeSheet) removeSheet();
    hostEl.remove();
    hostEl = null;
    root = null;
    ui = {};
  }

  function setVisible(on) {
    if (on === visible && Boolean(hostEl) === on) return;
    visible = on;
    rememberVisible(on);
    if (on) mount();
    else unmount();
    registerMenus();
  }

  // ---------------------------------------------------------------------------
  // Keyboard and extension menu
  // ---------------------------------------------------------------------------

  const SHORTCUTS = {
    KeyD: () => setVisible(!visible),
    KeyP: () => (visible ? setView(view === 'panel' ? 'pill' : 'panel') : showPanel()),
    KeyI: () => needHud(() => setInspecting(!inspecting)),
    KeyV: () => toggleStudio(),
    KeyO: () => needHud(() => setOutlines(!outlinesOn)),
    KeyG: () => needHud(() => setGrid(!gridOn)),
  };

  function needHud(run) {
    if (!visible) setVisible(true);
    run();
  }

  function showPanel() {
    setVisible(true);
    setView('panel');
  }

  function onKey(e) {
    hideTip();
    stopMotion();
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && SHORTCUTS[e.code]) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) SHORTCUTS[e.code]();
      return;
    }
    if (!visible) return;
    if (e.key === 'Escape') {
      const step = ui.menu ? closeMenu : inspecting ? () => setInspecting(false) : studioOpen ? closeStudio : null;
      if (!step) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      step();
      return;
    }
    if (inspecting && pins.length && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const target = e.composedPath()[0];
      if (isOwnUi(e) && target.matches && target.matches('input, textarea, select, [role="separator"], .menu-item')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      moveSelection(e.key === 'ArrowUp' ? 'up' : 'down');
    }
  }

  const menuIds = {};

  // Violentmonkey can relabel a command in place when it supports ids; otherwise replace it.
  function registerMenus() {
    const commands = {
      toggle: [visible ? 'Hide Dev HUD on this site (Alt+Shift+D)' : 'Show Dev HUD on this site (Alt+Shift+D)', () => setVisible(!visible)],
      everywhere: [`Keep on every site: ${prefs.everywhere ? 'On' : 'Off'}`, () => {
        if (!visible) setVisible(true);
        setEverywhere(!prefs.everywhere);
      }],
      panel: ['Open side panel (Alt+Shift+P)', () => (visible ? setView('panel') : showPanel())],
      inspect: ['Inspect elements (Alt+Shift+I)', () => needHud(() => setInspecting(true))],
      studio: ['Viewport Studio (Alt+Shift+V)', toggleStudio],
    };
    const canRemove = typeof GM_unregisterMenuCommand === 'function';
    for (const [id, [label, run]] of Object.entries(commands)) {
      if (menuIds[id] !== undefined && menuIds[id] !== id) {
        if (!canRemove) continue;
        GM_unregisterMenuCommand(menuIds[id]);
      }
      menuIds[id] = GM_registerMenuCommand(label, run, { id });
    }
  }

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const CSS_TEXT = `
    .root {
      --bg: #171717; --raise: #242424; --inset: #101010; --line: rgba(255, 255, 255, 0.09); --line-strong: rgba(255, 255, 255, 0.18);
      --hover: #303030; --track: #0f0f0f; --thumb: #2f2f2f;
      --text: #f2f2f2; --text-2: #bdbdbd; --muted: #969696;
      --accent: #58c4ff; --accent-hover: #7dd2ff; --on-accent: #06202e; --accent-soft: rgba(88, 196, 255, 0.16);
      --bad: #ff9b92; --bad-soft: rgba(230, 60, 50, 0.18); --warn: #f3c36f; --ok: #7dd8a0;
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 12px 32px rgba(0, 0, 0, 0.35);
      --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --press: 120ms; --enter: 200ms; --exit: 120ms;
      --sans: "Geist", "Inter", "Segoe UI", system-ui, sans-serif;
      --code: "Geist Mono", "JetBrains Mono", "Cascadia Code", ui-monospace, monospace;
      font: 400 13px/1.45 var(--sans); color: var(--text); color-scheme: dark;
      -webkit-font-smoothing: antialiased; text-align: left;
    }
    .root[data-theme="light"] {
      --bg: #fcfcfc; --raise: #f0f0f0; --inset: #ffffff; --line: rgba(0, 0, 0, 0.09); --line-strong: rgba(0, 0, 0, 0.2);
      --hover: #e4e4e4; --track: #ebebeb; --thumb: #ffffff;
      --text: #1a1a1a; --text-2: #4a4a4a; --muted: #6b6b6b;
      --accent: #0068b3; --accent-hover: #005a9c; --on-accent: #ffffff; --accent-soft: rgba(0, 104, 179, 0.1);
      --bad: #b3261e; --bad-soft: rgba(179, 38, 30, 0.1); --warn: #7d5200; --ok: #1b6e3c;
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.08), 0 12px 32px rgba(0, 0, 0, 0.14);
      color-scheme: light;
    }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .snap *, .snap *::before, .snap *::after { transition: none !important; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .mono, code, output { font-family: var(--code); font-variant-numeric: tabular-nums; font-size: 12px; }
    .muted { color: var(--muted); }
    .ok { color: var(--ok); } .bad { color: var(--bad); } .warn { color: var(--warn); }
    .grow { flex: 1; min-width: 0; }
    .clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    p { margin: 0; text-wrap: pretty; }
    small { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
    .hint { color: var(--text-2); }

    /* Controls */
    button, input, select, textarea { font: inherit; color: inherit; margin: 0; }
    button { cursor: pointer; background: none; border: 0; padding: 0; text-align: left; -webkit-tap-highlight-color: transparent; }
    svg { flex: none; }
    :focus { outline: none; }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 0 10px;
      border-radius: 6px; background: var(--raise); color: var(--text); font-weight: 500; white-space: nowrap;
      transition: background-color var(--press) ease, color var(--press) ease, transform var(--press) var(--ease-out);
    }
    .btn:active, .chip:active, .swatch:active { transform: scale(0.96); }
    .btn[disabled] { opacity: 0.5; pointer-events: none; }
    .btn.icon { width: 28px; padding: 0; flex: none; background: transparent; color: var(--text-2); }
    .btn.wide { width: 100%; }
    .btn.wide, .btn.tall, .btn.primary { min-height: 32px; }
    .btn.primary { background: var(--accent); color: var(--on-accent); font-weight: 600; }
    .btn.quiet { background: transparent; color: var(--text-2); }
    .btn[aria-pressed="true"], .btn.on { background: var(--accent-soft); color: var(--accent); }
    .swap { display: grid; }
    .swap svg { grid-area: 1 / 1; transition: opacity 300ms cubic-bezier(0.2, 0, 0, 1), transform 300ms cubic-bezier(0.2, 0, 0, 1), filter 300ms cubic-bezier(0.2, 0, 0, 1); }
    .swap svg:last-child, [data-copied] .swap svg:first-child { opacity: 0; transform: scale(0.25); filter: blur(4px); }
    [data-copied] .swap svg:last-child { opacity: 1; transform: none; filter: none; }
    input, select, textarea { background: var(--inset); border: 1px solid var(--line); border-radius: 6px; padding: 4px 7px; transition: border-color var(--press) ease; }
    textarea { display: block; width: 100%; resize: vertical; min-height: 48px; }
    ::placeholder { color: var(--muted); opacity: 1; }
    input[type="range"] { padding: 0; border: 0; background: none; accent-color: var(--accent); min-width: 0; flex: 1; }
    input[type="color"] { width: 28px; height: 24px; padding: 1px; cursor: pointer; }

    /* Overlay marks */
    .layer, .group { position: fixed; inset: 0; pointer-events: none; }
    .group { inset: auto; overflow: hidden; }
    .mark { position: absolute; display: grid; place-items: center; }
    .margin { background: rgba(246, 162, 84, 0.5); }
    .padding { background: rgba(120, 190, 110, 0.5); }
    .gap { background: rgba(178, 120, 230, 0.45); }
    .hover { outline: 1px solid #2f9fe8; background: rgba(47, 159, 232, 0.12); }
    .pin { outline: 1px dashed #2f9fe8; }
    .pin.main { outline: 2px solid #2f9fe8; }
    .flash { outline: 2px solid #f0418a; background: rgba(240, 65, 138, 0.18); }
    .dist { background: #f0418a; }
    .num { font: 600 11px/14px var(--code); padding: 0 3px; border-radius: 3px; background: #1b1b1b; color: #ffffff; white-space: nowrap; position: relative; z-index: 1; }
    .dist .num { background: #c81e66; }
    .badge {
      position: absolute; transform: translate(-50%, -50%); min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px;
      display: grid; place-items: center; font: 700 11px/1 var(--code); color: #ffffff; background: #0068b3; box-shadow: 0 0 0 2px #ffffff;
    }
    .badge.note { background: #c81e66; }
    .badge.tab { transform: none; }
    .badge.still { position: static; transform: none; box-shadow: none; flex: none; }
    /* Glass: darkens what is behind it, so the text stays readable on white pages too */
    .tip, .hint-tip {
      background: rgba(24, 25, 27, 0.6); backdrop-filter: blur(14px) saturate(1.7) brightness(0.65); -webkit-backdrop-filter: blur(14px) saturate(1.7) brightness(0.65);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 8px 24px rgba(0, 0, 0, 0.24);
    }
    @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .tip, .hint-tip { background: #1b1b1b; } }
    @media (prefers-reduced-transparency: reduce) { .tip, .hint-tip { background: #1b1b1b; backdrop-filter: none; -webkit-backdrop-filter: none; } }
    .tip {
      position: absolute; max-width: 340px; padding: 7px 10px; border-radius: 9px; color: #ebebeb;
      font: 400 12px/1.45 var(--code); white-space: nowrap; overflow: hidden;
    }
    .tip div { overflow: hidden; text-overflow: ellipsis; }
    .tip-name { color: #a8dfff; font-weight: 600; }
    .tip-name span { color: #ffffff; margin-left: 8px; }

    /* Pill */
    .pill {
      position: fixed; bottom: 14px; right: 14px; display: flex; align-items: center; gap: 4px; max-width: calc(100vw - 28px);
      padding: 4px 4px 4px 12px; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), var(--shadow);
      pointer-events: auto; user-select: none; overflow-x: auto; scrollbar-width: none; transform-origin: 100% 100%;
    }
    .root[data-side="left"] .pill { right: auto; left: 14px; transform-origin: 0 100%; }
    .pill > * { flex: none; }
    .pill .status { flex-wrap: nowrap; }
    .status { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; }
    .env { padding: 0 5px; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--line-strong); color: var(--text-2); font-size: 12px; font-weight: 600; line-height: 18px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
    .btn.overflow { min-height: 24px; padding: 0 7px; background: var(--bad-soft); color: var(--bad); font-weight: 600; }
    .sep { width: 1px; height: 16px; margin: 0 4px; background: var(--line-strong); flex: none; }

    /* Panel */
    .panel {
      position: fixed; top: 12px; bottom: 12px; right: 12px; width: min(340px, calc(100vw - 24px)); display: flex; flex-direction: column;
      border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), var(--shadow); pointer-events: auto; overflow: hidden;
      transform-origin: 100% 100%;
    }
    .root[data-side="left"] .panel { right: auto; left: 12px; transform-origin: 0 100%; }
    .panel[hidden] { opacity: 0; transform: scale(0.97); pointer-events: none; }
    /* Grows from the corner the pill sits in, and leaves faster than it arrives. */
    .root[data-animate] .pill:not([hidden]), .root[data-animate] .panel:not([hidden]) {
      transition: opacity var(--enter) var(--ease-out), transform var(--enter) var(--ease-out);
    }
    .root[data-animate] .panel[hidden] {
      transition: opacity var(--exit) var(--ease-out), transform var(--exit) var(--ease-out), display var(--exit) allow-discrete;
    }
    @starting-style {
      .root[data-animate] .pill:not([hidden]) { opacity: 0; transform: scale(0.95); }
      .root[data-animate] .panel:not([hidden]) { opacity: 0; transform: scale(0.97); }
      .root[data-animate] .studio { opacity: 0; }
    }
    header { display: flex; align-items: center; gap: 2px; padding: 8px 8px 6px 14px; }
    .tabs { position: relative; display: grid; grid-template-columns: repeat(5, 1fr); border-bottom: 1px solid var(--line); }
    .tabs::after {
      content: ""; position: absolute; left: 0; bottom: -1px; width: 20%; height: 2px; background: var(--accent);
      transform: translateX(calc(var(--at, 0) * 100%));
    }
    .root[data-animate] .tabs::after { transition: transform 220ms var(--ease-out); }
    .tab { display: flex; align-items: center; justify-content: center; gap: 3px; height: 34px; min-width: 0; color: var(--text-2); font-weight: 500; transition: color var(--press) ease; }
    .tab[aria-selected="true"] { color: var(--text); }
    .tab:focus-visible { outline-offset: -2px; }
    @media (max-width: 363px) { .tab { font-size: 12px; } }
    .count { min-width: 16px; padding: 0 4px; border-radius: 8px; background: var(--raise); color: var(--text-2); font: 600 11px/16px var(--code); text-align: center; }
    .body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding-bottom: 12px; scrollbar-width: thin; }
    section, details { padding: 14px; border-bottom: 1px solid var(--line); }
    section { display: grid; gap: 8px; }
    section > * { min-width: 0; }
    section:last-child, details:last-child { border-bottom: 0; }
    h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
    .total { font-size: 15px; font-weight: 600; }
    .line { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 28px; color: var(--text-2); width: 100%; }
    .row > :last-child { text-align: right; overflow-wrap: anywhere; }
    .toggle { color: var(--text); border-radius: 6px; }
    .knob { flex: none; width: 32px; height: 20px; border-radius: 10px; background: var(--line-strong); position: relative; }
    .knob::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #ffffff;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
    }
    .root[data-animate] .knob { transition: background-color 150ms ease; }
    .root[data-animate] .knob::after { transition: transform 150ms var(--ease-out); }
    [aria-checked="true"] > .knob { background: var(--accent); }
    [aria-checked="true"] > .knob::after { transform: translateX(12px); }
    .choices { position: relative; display: grid; grid-template-columns: repeat(var(--n), 1fr); padding: 2px; border-radius: 7px; background: var(--track); }
    .choices::before {
      content: ""; position: absolute; top: 2px; bottom: 2px; left: 2px; width: calc((100% - 4px) / var(--n)); border-radius: 5px; background: var(--thumb);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16), 0 0 0 1px var(--line); transform: translateX(calc(var(--at) * 100%));
    }
    .root[data-animate] .choices::before { transition: transform 200ms var(--ease-out); }
    .choices .btn { position: relative; min-height: 26px; border-radius: 5px; background: transparent; color: var(--text-2); }
    .choices .btn[aria-pressed="true"] { background: transparent; color: var(--text); }
    .sizes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    .sizes .btn { padding: 0 4px; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; }
    .chip {
      display: inline-flex; align-items: center; gap: 5px; min-height: 26px; max-width: 100%; padding: 0 8px; border-radius: 6px; background: var(--raise);
      transition: background-color var(--press) ease, transform var(--press) var(--ease-out);
    }
    .chip i { width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--line-strong); }
    .progress { position: relative; padding-bottom: 8px; font-variant-numeric: tabular-nums; }
    .progress::before, .progress::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; border-radius: 2px; background: var(--track); }
    .progress::after { background: var(--accent); transform: scaleX(var(--p)); transform-origin: 0 50%; transition: transform 120ms linear; }
    .readouts { display: grid; gap: 2px; }
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }
    .field { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: var(--text-2); min-width: 0; }
    .field.full { grid-column: 1 / -1; }
    .field .num-in, .field select { width: 60px; text-align: right; color: var(--text); }
    .mode { flex: none; }
    .mode .btn { padding: 0 10px; }
    .dials { display: grid; gap: 4px; }
    .dials + .dials { margin-top: 6px; }
    .key { display: flex; align-items: center; gap: 7px; }
    .key::before { content: ""; width: 9px; height: 9px; border-radius: 3px; }
    .padding-key::before { background: rgb(120, 190, 110); }
    .margin-key::before { background: rgb(246, 162, 84); }
    .dial-row { display: grid; grid-template-columns: 78px 1fr 54px; align-items: center; gap: 10px; min-height: 28px; color: var(--text-2); }
    .dial-row .num-in { width: 100%; text-align: right; color: var(--text); }
    .dial { appearance: none; -webkit-appearance: none; width: 100%; height: 28px; margin: 0; cursor: pointer; border-radius: 6px; --fill: linear-gradient(var(--accent), var(--accent)) 0 50% / calc(8px + (100% - 16px) * var(--p)) 100% no-repeat var(--line-strong); }
    .dial::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: var(--fill); }
    .dial::-moz-range-track { height: 4px; border-radius: 2px; background: var(--fill); }
    .dial::-webkit-slider-thumb {
      -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: #ffffff;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform var(--press) var(--ease-out);
    }
    .dial::-moz-range-thumb {
      width: 16px; height: 16px; border: 0; border-radius: 50%; background: #ffffff;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform var(--press) var(--ease-out);
    }
    .dial:active::-webkit-slider-thumb { transform: scale(1.12); }
    .dial:active::-moz-range-thumb { transform: scale(1.12); }
    .color { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .ring { position: relative; display: grid; grid-template: 26px auto 26px / 46px 1fr 46px; place-items: center; border-radius: 8px; }
    .ring.margin { background: rgba(246, 162, 84, 0.2); outline: 1px dashed rgba(246, 162, 84, 0.6); outline-offset: -1px; }
    .ring.padding { background: rgba(120, 190, 110, 0.24); width: 100%; grid-area: 2 / 2; border-radius: 5px; outline: 1px solid rgba(120, 190, 110, 0.6); outline-offset: -1px; }
    .ring-name { position: absolute; top: 4px; left: 7px; font-size: 12px; color: var(--text-2); pointer-events: none; }
    .ring .num-in { width: 40px; padding: 1px 2px; text-align: center; background: transparent; border-color: transparent; }
    .ring .num-in:focus { background: var(--inset); border-color: var(--line-strong); }
    .box-top { grid-area: 1 / 2; } .box-right { grid-area: 2 / 3; } .box-bottom { grid-area: 3 / 2; } .box-left { grid-area: 2 / 1; }
    .core { grid-area: 2 / 2; width: 100%; padding: 6px 2px; text-align: center; background: var(--bg); border-radius: 3px; overflow: hidden; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font: 400 12px/1.4 var(--code); }
    th, td { padding: 5px 6px 5px 0; text-align: left; vertical-align: top; overflow-wrap: anywhere; border-top: 1px solid var(--line); font-weight: 400; }
    thead th { border-top: 0; font-weight: 600; }
    tbody th { color: var(--text-2); }
    summary { display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; list-style: none; border-radius: 6px; }
    summary::-webkit-details-marker { display: none; }
    summary svg { color: var(--muted); }
    .root[data-animate] summary svg { transition: transform 150ms var(--ease-out); }
    [open] > summary svg { transform: rotate(90deg); }
    .item { display: block; width: calc(100% + 16px); margin: 2px -8px 0; padding: 6px 8px; border-radius: 6px; overflow-wrap: anywhere; transition: background-color var(--press) ease; }
    .item:active { background: var(--hover); }
    .card { display: grid; gap: 6px; padding: 8px; border-radius: 8px; background: var(--raise); min-width: 0; }
    .card .btn { background: transparent; }
    .card .row { min-height: 0; }
    .link { color: var(--accent); }
    .swatches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px 8px; }
    .swatch { display: grid; gap: 5px; font-size: 12px; line-height: 1.3; color: var(--text-2); align-content: start; border-radius: 6px; transition: color var(--press) ease, transform var(--press) var(--ease-out); }
    .swatch i { height: 38px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--line-strong); transition: box-shadow var(--press) ease; }
    .swatch[aria-pressed="true"] { color: var(--text); font-weight: 500; }
    .swatch[aria-pressed="true"] i { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent); }

    /* Menu, tooltip and toast */
    .menu {
      position: fixed; width: 236px; max-height: calc(100vh - 16px); overflow-y: auto; padding: 5px; border-radius: 10px; background: var(--bg);
      box-shadow: 0 0 0 1px var(--line-strong), var(--shadow); pointer-events: auto;
    }
    .menu.closing { opacity: 0; pointer-events: none; transition: opacity 100ms var(--ease-out); }
    .menu-title { padding: 5px 8px 4px 28px; color: var(--muted); font-size: 12px; }
    .menu-item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 28px; padding: 0 8px 0 6px; border-radius: 5px; }
    .menu-item:focus { background: var(--raise); }
    .menu-item:active { background: var(--hover); }
    .menu-item:focus-visible { outline-offset: -2px; }
    .tick { width: 16px; display: grid; place-items: center; color: var(--accent); }
    .mini { width: 26px; height: 16px; margin-left: auto; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--line-strong); }
    .menu-line { height: 1px; margin: 5px 8px; background: var(--line); }
    .hint-tip {
      position: fixed; left: 0; top: 0; display: flex; align-items: center; gap: 8px; width: max-content; max-width: 260px; padding: 5px 8px; border-radius: 6px;
      color: #ffffff; font-size: 12px; line-height: 1.35;
      pointer-events: none; opacity: 0; visibility: hidden; transform: scale(0.97);
      transition: opacity 100ms var(--ease-out), transform 100ms var(--ease-out), visibility 100ms;
    }
    .hint-tip.show { opacity: 1; visibility: visible; transform: none; transition-duration: 140ms; }
    .hint-tip[data-instant] { transition-duration: 0ms; }
    kbd { flex: none; color: #d6d6d6; font: 500 12px/1.4 var(--code); white-space: nowrap; }
    .toast {
      position: fixed; left: 50%; bottom: 20px; display: flex; align-items: center; gap: 10px; max-width: calc(100vw - 32px); padding: 8px 12px; min-height: 40px;
      border-radius: 10px; background: #1b1b1b; color: #ffffff; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14), 0 10px 30px rgba(0, 0, 0, 0.3);
      opacity: 0; visibility: hidden; transform: translate(-50%, 12px);
      transition: opacity 140ms var(--ease-out), transform 140ms var(--ease-out), visibility 140ms;
    }
    .toast.show { opacity: 1; visibility: visible; transform: translate(-50%, 0); pointer-events: auto; transition-duration: 220ms; }
    .toast .btn { min-height: 26px; margin-right: -5px; background: rgba(255, 255, 255, 0.16); color: #ffffff; }

    /* Studio */
    .studio { position: fixed; inset: 0; display: flex; flex-direction: column; pointer-events: auto; overflow: hidden; }
    .root[data-animate] .studio { transition: opacity 180ms var(--ease-out); }
    .bar {
      position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 7px 12px; background: var(--bg);
      border-bottom: 1px solid var(--line);
    }
    .studio ~ .panel { top: calc(var(--bar-h, 44px) + 12px); }
    .bar .btn { background: transparent; }
    .bar > .btn[aria-pressed="true"] { background: var(--accent-soft); }
    .bar .fit { min-width: 92px; font-variant-numeric: tabular-nums; }
    @media (max-width: 1560px) { .wide-only { display: none; } }
    .size-in { width: 66px; padding: 3px 5px; text-align: center; }
    .stage { position: relative; flex: 1; min-height: 0; overflow: auto; display: flex; align-items: safe center; justify-content: safe center; gap: 28px; padding: 20px 28px; }
    .pane { flex: none; }
    .pane-head { display: flex; align-items: center; gap: 8px; height: 32px; white-space: nowrap; overflow: hidden; color: var(--on-stage); }
    .pane-name { font-weight: 600; }
    .pane-dim { opacity: 0.78; overflow: hidden; text-overflow: ellipsis; }
    .pane-head .btn { margin-left: auto; color: inherit; }
    .device { position: relative; width: max-content; border-radius: 8px; box-shadow: 0 0 0 1px var(--line-strong), 0 18px 44px rgba(0, 0, 0, 0.22); }
    .screen { position: relative; overflow: hidden; border-radius: 8px; background: #ffffff; }
    iframe { display: block; border: 0; background: #ffffff; transform-origin: 0 0; }
    .dragging iframe { pointer-events: none; }
    .chrome { display: none; }
    [data-frame="phone"] .device { padding: 10px; border-radius: 34px; background: #0c0c0c; }
    [data-frame="phone"] .screen { border-radius: 24px; }
    [data-frame="tablet"] .device { padding: 14px; border-radius: 26px; background: #0c0c0c; }
    [data-frame="tablet"] .screen { border-radius: 12px; }
    [data-frame="window"] .device { border-radius: 10px; background: var(--raise); }
    [data-frame="window"] .screen { border-radius: 0 0 10px 10px; }
    [data-frame="window"] .chrome { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; }
    .chrome i { width: 10px; height: 10px; border-radius: 50%; background: var(--line-strong); }
    .pane-msg {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px;
      text-align: center; text-wrap: balance; background: var(--bg);
      transition: opacity 180ms var(--ease-out), display 180ms allow-discrete;
    }
    .pane-msg[hidden] { opacity: 0; pointer-events: none; }
    .pane-msg span { color: var(--text-2); }
    .skeleton { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 10px; padding: 7%; animation: breathe 1.4s ease-in-out infinite alternate; }
    .skeleton i { flex: none; height: 10px; border-radius: 5px; background: var(--raise); }
    .skeleton .nav { height: 18px; margin-bottom: 8%; }
    .skeleton .title { width: 62%; height: 22px; }
    .skeleton .short { width: 74%; }
    .skeleton .block { flex: 0 1 40%; margin-top: 4%; border-radius: 8px; }
    @keyframes breathe { from { opacity: 1; } to { opacity: 0.5; } }
    .rz { position: absolute; touch-action: none; border-radius: 4px; transition: transform var(--enter) var(--ease-out); }
    .rz.held { transition: none; }
    .rz::after {
      content: ""; position: absolute; inset: 0; margin: auto; border-radius: 2px; background: var(--on-stage); opacity: 0.35;
      transition: opacity var(--press) ease, transform var(--press) var(--ease-out);
    }
    .rz:focus-visible::after, .rz.held::after { opacity: 1; }
    .rz-e { top: 0; bottom: 14px; right: -16px; width: 14px; cursor: ew-resize; }
    .rz-e::after { width: 4px; height: 36px; }
    .rz-s { left: 0; right: 14px; bottom: -16px; height: 14px; cursor: ns-resize; }
    .rz-s::after { width: 36px; height: 4px; }
    .rz-se { right: -16px; bottom: -16px; width: 20px; height: 20px; cursor: nwse-resize; }
    .rz-se::after { width: 7px; height: 7px; border-radius: 50%; }
    .rz-e.held::after { transform: scaleY(1.4); }
    .rz-s.held::after { transform: scaleX(1.4); }
    .rz-se.held::after { transform: scale(1.4); }

    /* Hover only where there is a real pointer, so taps don't leave controls lit */
    @media (hover: hover) and (pointer: fine) {
      .btn:hover, .bar .btn:hover, .card .btn:hover, .chip:hover { background: var(--hover); color: var(--text); }
      .btn.primary:hover { background: var(--accent-hover); color: var(--on-accent); }
      .btn[aria-pressed="true"]:hover, .btn.on:hover, .bar > .btn[aria-pressed="true"]:hover { background: var(--accent-soft); color: var(--accent); }
      .choices .btn:hover, .bar .choices .btn:hover { background: transparent; color: var(--text); }
      .pane-head .btn:hover { background: var(--line-strong); color: inherit; }
      .toast .btn:hover { background: rgba(255, 255, 255, 0.26); color: #ffffff; }
      input:hover, select:hover, textarea:hover { border-color: var(--line-strong); }
      .ring .num-in:hover { background: var(--inset); border-color: var(--line-strong); }
      .tab:hover, .swatch:hover { color: var(--text); }
      .item:hover { background: var(--raise); }
      .link:hover { text-decoration: underline; }
      .rz:hover::after { opacity: 1; }
    }
    /* Bigger targets for fingers */
    @media (pointer: coarse) {
      .btn, .choices .btn, .chip, .toggle, .menu-item { min-height: 40px; }
      .btn.icon { width: 40px; }
      .tab { height: 44px; }
      .dial, .dial-row { min-height: 40px; }
    }

    /* Backgrounds */
    .root { --on-stage: #ededed; }
    .root[data-theme="light"] { --on-stage: #242424; }
    .bg { background-color: #1c1c1c; }
    .bg[data-bg="graphite"] { background: linear-gradient(180deg, #2b2c2e, #161718); }
    .bg[data-bg="paper"] { background: linear-gradient(180deg, #2d2925, #211e1b); }
    .bg[data-bg="dots"] { background: radial-gradient(rgba(255, 255, 255, 0.16) 1px, transparent 1.4px) 0 0 / 18px 18px #1a1a1a; }
    .bg[data-bg="gradient"] { background: linear-gradient(140deg, #1d2b30 0%, #22252a 48%, #33291f 100%); }
    .bg[data-bg="spotlight"] { background: radial-gradient(90% 75% at 50% 0%, #4a4d51 0%, #222426 55%, #131415 100%); }
    .bg[data-bg="image"] { background: repeating-linear-gradient(135deg, #33383b 0 6px, #282c2f 6px 12px); }
    .root[data-theme="light"] .bg { background-color: #efefef; }
    .root[data-theme="light"] .bg[data-bg="graphite"] { background: linear-gradient(180deg, #eceded, #d5d7d9); }
    .root[data-theme="light"] .bg[data-bg="paper"] { background: linear-gradient(180deg, #f6f1e8, #ebe4d7); }
    .root[data-theme="light"] .bg[data-bg="dots"] { background: radial-gradient(rgba(0, 0, 0, 0.2) 1px, transparent 1.4px) 0 0 / 18px 18px #f4f4f4; }
    .root[data-theme="light"] .bg[data-bg="gradient"] { background: linear-gradient(140deg, #dbe7ea 0%, #eeeeec 48%, #f3e4d3 100%); }
    .root[data-theme="light"] .bg[data-bg="spotlight"] { background: radial-gradient(90% 75% at 50% 0%, #ffffff 0%, #e6e8ea 55%, #cfd2d5 100%); }
    .root[data-theme="light"] .bg[data-bg="image"] { background: repeating-linear-gradient(135deg, #dfe3e5 0 6px, #ced3d6 6px 12px); }
    .studio[data-bg="image"] { --on-stage: #ffffff; }
    .studio[data-bg="image"] .pane-head { text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); }
    .wall { position: absolute; inset: -70px; width: calc(100% + 140px); height: calc(100% + 140px); object-fit: cover; }

    @media (prefers-reduced-motion: reduce) {
      /* Fades and colour changes stay. Movement goes. */
      *, *::before, *::after { transition-property: opacity, background-color, color, box-shadow, visibility, display !important; animation: none !important; }
      .btn:active, .chip:active, .swatch:active { transform: none; }
    }
  `;

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  window.addEventListener('keydown', onKey, true);
  registerMenus();
  if (visible) {
    mount();
    if (studioWasOpen()) openStudio();
  }
})();
