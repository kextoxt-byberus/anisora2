/* ===================================================================
   ANISORA — icon set
   Small stroke-based SVG icons (24x24, currentColor). Replaces emoji
   with consistent line iconography across the site.
   Usage: <span data-icon="search"></span>  → injected on DOMContentLoaded
=================================================================== */

const ICONS = {
  search: `<path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/><path d="m21 21-4.3-4.3"/>`,
  play: `<path d="M6 4.8v14.4a1 1 0 0 0 1.53.85l11.2-7.2a1 1 0 0 0 0-1.7l-11.2-7.2A1 1 0 0 0 6 4.8Z"/>`,
  pause: `<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>`,
  heart: `<path d="M19.4 13.3 12 20.6l-7.4-7.3a4.6 4.6 0 0 1 6.5-6.5l.9.9.9-.9a4.6 4.6 0 0 1 6.5 6.5Z"/>`,
  star: `<path d="m12 2.5 2.95 6.1 6.55.8-4.85 4.55 1.25 6.55L12 17.6l-5.9 2.9 1.25-6.55-4.85-4.55 6.55-.8L12 2.5Z"/>`,
  bookmark: `<path d="M6 3.5h12a.5.5 0 0 1 .5.5v17l-6.5-4-6.5 4v-17a.5.5 0 0 1 .5-.5Z"/>`,
  chevronDown: `<path d="m6 9 6 6 6-6"/>`,
  chevronRight: `<path d="m9 6 6 6-6 6"/>`,
  arrowRight: `<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>`,
  x: `<path d="M18 6 6 18"/><path d="M6 6l12 12"/>`,
  menu: `<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>`,
  filter: `<path d="M4 5h16"/><path d="M7 12h10"/><path d="M10 19h4"/>`,
  flame: `<path d="M12 2.5c1 3 .2 4.4-1 5.8C9.4 10 8 11.7 8 14a4 4 0 0 0 8 0c0-1-.3-1.8-.8-2.6.9.7 1.8 2 1.8 3.6a5 5 0 0 1-10 0c0-4.2 3-6 4-9 .3 1.2 1 2 2 3Z"/>`,
  clock: `<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"/><path d="M12 7v5l3.2 1.9"/>`,
  calendar: `<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M16 3v4M8 3v4M3.5 10h17"/>`,
  tv: `<rect x="3" y="4.5" width="18" height="13" rx="2"/><path d="M8 21h8M12 17.5V21"/>`,
  sword: `<path d="m14.5 3.5 6 6-9.5 9.5L7 22l-3-3 3-4 9.5-9.5Z"/><path d="m17 6 1.5-1.5"/>`,
  ghost: `<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.5-2-2 2-2.5-2-2.5 2-2-2-2.5 2Z"/><circle cx="9" cy="11" r="1"/><circle cx="15" cy="11" r="1"/>`,
  sparkle: `<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>`,
  drama: `<circle cx="9" cy="9" r="6.5"/><path d="M15 13a6.5 6.5 0 1 0-5.7 6.4A6.5 6.5 0 0 0 15 13Z"/>`,
  rocket: `<path d="M13.5 3.5c3 0 5.5 2.5 5.5 6 0 4-3 7.5-7 9.5l-2-2c2-4 5.5-7 5.5-7-3.5 0-6.5 2-9 5.5l-2-2c2-4 5.5-9 9-10Z"/><circle cx="14.5" cy="9.5" r="1.3"/><path d="M7 17c-1.5 0-3 1.5-3 3.5C6 21 8 19.5 8 18"/>`,
  volume: `<path d="M5 9.5v5h3.5L13 18V6L8.5 9.5H5Z"/><path d="M16.5 9a3.5 3.5 0 0 1 0 6"/><path d="M18.5 6.5a7 7 0 0 1 0 11"/>`,
  settings: `<circle cx="12" cy="12" r="2.6"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1Z"/>`,
  maximize: `<path d="M8 3.5H4.5V8M16 3.5h3.5V8M8 20.5H4.5V16M16 20.5h3.5V16"/>`,
  skipForward: `<path d="M5 5v14l9-7-9-7Z"/><path d="M18 5v14"/>`,
  skipBack: `<path d="M19 5v14l-9-7 9-7Z"/><path d="M6 5v14"/>`,
  list: `<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>`,
  layers: `<path d="m12 2.5 9 5-9 5-9-5 9-5Z"/><path d="m3 13.5 9 5 9-5"/>`,
  trending: `<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>`,
  check: `<path d="m5 12 5 5 9-9"/>`,
  moon: `<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>`,
  info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>`,
  globe: `<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.5 6 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-6-3.5-9s1-6.5 3.5-9Z"/>`,
  captions: `<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M7 13.5a2.2 2.2 0 1 1 0-3.2M13.5 13.5a2.2 2.2 0 1 1 0-3.2"/>`,
  pip: `<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><rect x="12.5" y="11" width="7" height="5.5" rx="1" fill="currentColor" stroke="none"/>`,
  theater: `<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M2.5 9.5h19M2.5 14.5h19"/>`,
};

function paintIcons(root = document){
  root.querySelectorAll("[data-icon]").forEach(el => {
    const name = el.getAttribute("data-icon");
    const body = ICONS[name];
    if(!body) return;
    const stroke = el.hasAttribute("data-fill") ? "none" : "currentColor";
    const fill = el.hasAttribute("data-fill") ? "currentColor" : "none";
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  });
}
