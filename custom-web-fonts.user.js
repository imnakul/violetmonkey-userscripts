// ==UserScript==
// @name         Custom Web Fonts (Clean Sans + Monospace)
// @namespace    https://github.com/imnakul/violetmonkey-userscripts
// @version      1.0.2
// @description  Applies clean sans-serif body typography and crisp monospace code fonts without breaking icon fonts.
// @author       Nakul Srivastava
// @homepageURL  https://github.com/imnakul/violetmonkey-userscripts
// @updateURL    https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/custom-web-fonts.user.js
// @downloadURL  https://raw.githubusercontent.com/imnakul/violetmonkey-userscripts/main/custom-web-fonts.user.js
// @match        *://greasyfork.org/*
// @run-at       document-start
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  GM_addStyle(`
    body,
    p,
    li,
    a,
    h1,
    h2,
    h3,
    h4,
    h5,
    h6,
    input,
    textarea,
    button,
    select,
    label,
    td,
    th,
    dd,
    dt {
      font-family: "Inter", "Geist", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif !important;
      -webkit-font-smoothing: antialiased !important;
      -moz-osx-font-smoothing: grayscale !important;
    }

    code,
    pre,
    kbd,
    samp,
    pre * {
      font-family: "JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
      font-variant-ligatures: contextual;
    }
  `);
})();
