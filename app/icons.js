/**
 * Bol Khata's own icon set on a 24px grid: a soft filled layer (class "d")
 * under a line layer. Static strings only — never build these from user data.
 */

const PATHS = {
  khata: '<rect class="d" x="5" y="3" width="14" height="18" rx="3"/><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 3v18M12.5 3v7l2-1.7 2 1.7V3"/>',
  aaj: '<path class="d" d="M6 15a6 6 0 0 1 12 0z"/><path d="M6 15a6 6 0 0 1 12 0M3 15h18M6 19h12M12 3.5V6M4.8 7.2l1.7 1.7M19.2 7.2l-1.7 1.7"/>',
  mic: '<rect class="d" x="8.5" y="2.5" width="7" height="12" rx="3.5"/><rect x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path d="M11 6.5h2M11 9.5h2M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"/>',
  likho: '<path class="d" d="M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 3.5V17H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/><path d="M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 3.5V17H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM7.5 10.5H13M16.5 8v5"/>',
  settings: '<path d="M4 6.5h8M17 6.5h3M4 12h3M12 12h8M4 17.5h9M18 17.5h2"/><circle class="d" cx="14.5" cy="6.5" r="2.4"/><circle cx="14.5" cy="6.5" r="2.4"/><circle cx="9.5" cy="12" r="2.4"/><circle cx="15.5" cy="17.5" r="2.4"/>',
  search: '<circle class="d" cx="10.5" cy="10.5" r="6.5"/><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M7.5 10a3 3 0 0 1 3-3"/>',
  udhaar: '<path d="M6.5 17.5 17.5 6.5M9 6.5h8.5V15"/><path d="M4 12v8h8" opacity=".45"/>',
  jama: '<path d="M17.5 6.5 6.5 17.5M15 17.5H6.5V9"/><path d="M12 4h8v8" opacity=".45"/>',
  wallet: '<rect class="d" x="3" y="6" width="18" height="14" rx="4"/><rect x="3" y="6" width="18" height="14" rx="4"/><path d="M6.5 6 15 3.2a1.6 1.6 0 0 1 2 1.5V6M21 11h-4.5a2 2 0 0 0 0 4H21"/>',
  done: '<path class="d" d="m12 2.5 2.3 1.9 3-.1.9 2.9 2.5 1.7-1 2.8 1 2.8-2.5 1.7-.9 2.9-3-.1-2.3 2-2.3-2-3 .1-.9-2.9-2.5-1.7 1-2.8-1-2.8 2.5-1.7.9-2.9 3 .1z"/><path d="m12 2.5 2.3 1.9 3-.1.9 2.9 2.5 1.7-1 2.8 1 2.8-2.5 1.7-.9 2.9-3-.1-2.3 2-2.3-2-3 .1-.9-2.9-2.5-1.7 1-2.8-1-2.8 2.5-1.7.9-2.9 3 .1zM8.5 12.2l2.5 2.4 4.7-5"/>',
  undo: '<path d="M8.5 5 4 9.5 8.5 14M4.5 9.5h10a5.2 5.2 0 0 1 0 10.4H10"/>',
  suno: '<path class="d" d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z"/><path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4zM16 9a4.5 4.5 0 0 1 0 6M18.8 6.5a8.5 8.5 0 0 1 0 11"/>',
  yaad: '<path class="d" d="M21 3 3 10.5l7.5 3L14 21z"/><path d="M21 3 3 10.5l7.5 3L14 21zM10.5 13.5 21 3"/>',
  awaaz: '<circle class="d" cx="12" cy="12" r="9"/><path d="M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10.5v3"/>',
  ai: '<path class="d" d="M10.5 4c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7z"/><path d="M10.5 4c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7zM18.5 3v4M16.5 5h4M19 17v3M17.5 18.5h3"/>',
  key: '<circle class="d" cx="8" cy="15" r="5"/><circle cx="8" cy="15" r="5"/><path d="M11.6 11.4 20 3M16.5 6.5l3 3M14 9l2 2"/><circle cx="7" cy="16" r="1"/>',
  bhasha: '<rect class="d" x="3" y="3" width="12" height="12" rx="4"/><rect x="3" y="3" width="12" height="12" rx="4"/><path d="M6.5 12 9 6l2.5 6M7.3 10.2h3.4M17.5 9.5h.5a3 3 0 0 1 3 3V18a3 3 0 0 1-3 3h-5a3 3 0 0 1-3-3v-.5M13.5 18.5h5"/>',
  flash: '<path class="d" d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/><path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
  hand: '<path class="d" d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z"/><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.5 2.4 4.7-5"/>',
  save: '<path class="d" d="M4 13h4l1.5 2.5h5L16 13h4v4.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M4 13h4l1.5 2.5h5L16 13h4v4.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM12 3v8.5M8.5 8l3.5 3.5L15.5 8"/>',
  load: '<path class="d" d="M4 13h4l1.5 2.5h5L16 13h4v4.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M4 13h4l1.5 2.5h5L16 13h4v4.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM12 11.5V3M8.5 6.5 12 3l3.5 3.5"/>',
  safe: '<path class="d" d="M12 2.8 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.7 4.4-1.5 7.5-5.1 7.5-9.7V6z"/><path d="M12 2.8 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.7 4.4-1.5 7.5-5.1 7.5-9.7V6zM9.5 11.5V10a2.5 2.5 0 0 1 5 0v1.5M8.5 11.5h7v5h-7z"/>',
  edit: '<path class="d" d="m4 20 1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="m4 20 1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM13.5 7l3.5 3.5"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  alert: '<path class="d" d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 3.5 2.8 19.5h18.4zM12 9.5V14M12 17v.1"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle class="d" cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="3"/>',
  report: '<rect class="d" x="3" y="3" width="18" height="18" rx="5"/><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 16.5v-4M12 16.5V8M16 16.5v-6.5"/>',
  rang: '<path class="d" d="M12 3a9 9 0 1 0 0 18c1.5 0 2.2-1 1.8-2.2-.5-1.5.4-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10z"/><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2.2-1 1.8-2.2-.5-1.5.4-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 11v.1M10 7.5v.1M14.5 7.5v.1M17 11v.1"/>',
  sun: '<circle class="d" cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
  moon: '<path class="d" d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  auto: '<path class="d" d="M12 3.5a8.5 8.5 0 0 1 0 17z"/><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/>',
};

export const ICON_NAMES = Object.freeze(Object.keys(PATHS));

export function icon(name) {
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name] || ""}</svg>`;
}

/** Fill every <span data-icon="name"> inside `root`. */
export function mountIcons(root = document) {
  for (const el of root.querySelectorAll("[data-icon]")) el.innerHTML = icon(el.dataset.icon);
}
