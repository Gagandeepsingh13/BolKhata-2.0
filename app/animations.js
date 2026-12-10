
/* ==================================================
   BOLKHATA 2.0 - LIGHTWEIGHT INTERACTION ENGINE
   ================================================== */

import {
  getSession,
  onSessionChange
} from "../lib/auth/session.js";

const $ = id => document.getElementById(id);

const reducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
);

const wide = window.matchMedia(
  "(min-width: 980px)"
);

let initialized = false;

/* ==================================================
   1. LIGHTWEIGHT VOICE ORB
   ================================================== */

function initVoiceOrb() {
  const canvas = $("voiceOrbCanvas");

  if (!canvas) return;

  canvas.width = 256;
  canvas.height = 256;

  canvas.style.pointerEvents = "none";

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    canvas.hidden = true;
    return;
  }

  function draw() {
    ctx.clearRect(0, 0, 256, 256);

    const gradient = ctx.createRadialGradient(
      95, 85, 8,
      128, 128, 110
    );

    gradient.addColorStop(0, "#b9b0ff");
    gradient.addColorStop(0.25, "#7965ed");
    gradient.addColorStop(0.55, "#4169d8");
    gradient.addColorStop(0.8, "#218f9c");
    gradient.addColorStop(1, "#101625");

    ctx.save();

    ctx.shadowColor = "#7965ed";
    ctx.shadowBlur = 22;

    ctx.beginPath();
    ctx.arc(128, 128, 84, 0, Math.PI * 2);

    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.restore();

    ctx.beginPath();
    ctx.arc(128, 128, 83, 0, Math.PI * 2);

    ctx.strokeStyle = "#a99bff80";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  draw();

  canvas.classList.add("bk-webgl-ready");

  canvas.style.transition =
    reducedMotion.matches
      ? "none"
      : "opacity 180ms ease";

  canvas.setAttribute("aria-hidden", "true");
}

/* ==================================================
   2. QUICK ACTION MENU
   ================================================== */

function initQuickActions() {
  const toggle = $("bkQuickToggle");
  const menu = $("bkQuickMenu");
  const input = $("text");
  const home = $("screen-home");

  const status = $("status");
  const listen = $("listen");
  const typing = $("typing");

  if (!toggle || !menu || !input || !home) {
    return;
  }

  let pendingTemplate = null;

  const overlays = [
    status,
    listen,
    typing
  ].filter(Boolean);

  function isBlocked() {
    return !getSession() ||
      overlays.some(node => !node.hidden) ||
      document.querySelector("dialog[open]") !== null;
  }

  function closeMenu() {
    if (!menu.hidden) {
      menu.hidden = true;
    }

    if (
      toggle.getAttribute("aria-expanded") !== "false"
    ) {
      toggle.setAttribute(
        "aria-expanded",
        "false"
      );
    }
  }

  function openMenu() {
    if (isBlocked()) return;

    menu.hidden = false;

    toggle.setAttribute(
      "aria-expanded",
      "true"
    );
  }

  function syncVisibility() {
    const blocked =
      !getSession() ||
      overlays.some(node => !node.hidden);

    if (toggle.hidden !== blocked) {
      toggle.hidden = blocked;
    }

    if (blocked) {
      closeMenu();
    }
  }

  toggle.addEventListener("click", event => {
    event.preventDefault();

    if (isBlocked()) {
      closeMenu();
      return;
    }

    if (menu.hidden) {
      openMenu();
    } else {
      closeMenu();
    }
  });

  const templates = {
    credit: " ko  rupaye udhaar diya",
    payment: " ne  rupaye jama kiye",
    balance: " ka balance batao"
  };

  function fillTemplate() {
    if (!pendingTemplate) return;

    if (!getSession()) {
      pendingTemplate = null;
      return;
    }

    if (home.hidden) return;

    const value = pendingTemplate;

    pendingTemplate = null;

    if (!wide.matches && typing?.hidden) {
      document.querySelector(
        '#nav [data-nav="type"]'
      )?.click();
    }

    input.value = value;

    input.focus();

    try {
      input.setSelectionRange(0, 0);
    } catch {
      // Selection may not be supported.
    }
  }

  menu.addEventListener("click", event => {
    const button = event.target.closest(
      "[data-quick]"
    );

    if (!button) return;

    if (!getSession()) {
      closeMenu();
      return;
    }

    const action = button.dataset.quick;

    closeMenu();

    if (action === "reports") {
      pendingTemplate = null;
      location.hash = "#reports";
      return;
    }

    if (!Object.hasOwn(templates, action)) {
      return;
    }

    pendingTemplate = templates[action];

    if (home.hidden) {
      location.hash = "#home";
    } else {
      fillTemplate();
    }
  });

  window.addEventListener("hashchange", () => {
    closeMenu();

    requestAnimationFrame(fillTemplate);
  });

  document.addEventListener("click", event => {
    if (
      !menu.hidden &&
      !menu.contains(event.target) &&
      !toggle.contains(event.target)
    ) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });

  /*
   * Observe only the three transaction overlays.
   * Never observe the entire document body.
   *
   * The callback modifies toggle/menu, which are
   * deliberately outside the observed elements.
   */

  const observer = new MutationObserver(
    syncVisibility
  );

  for (const overlay of overlays) {
    observer.observe(overlay, {
      attributes: true,
      attributeFilter: ["hidden"]
    });
  }

  onSessionChange(session => {
    if (!session) {
      pendingTemplate = null;
      closeMenu();
    }

    syncVisibility();
  });

  closeMenu();

  syncVisibility();
}

/* ==================================================
   3. LIGHTWEIGHT MICROPHONE FEEDBACK
   ================================================== */

function initVoiceFeedback() {
  const mic = $("mic");
  const listen = $("listen");

  const workspace = document.querySelector(
    ".bk-voice-workspace"
  );

  if (!mic || !listen || !workspace) {
    return;
  }

  const indicator = workspace.querySelector(
    ".bk-engine-indicator"
  );

  const bars = workspace.querySelectorAll(
    ".bk-voice-wave i"
  );

  let scheduled = false;

  function update() {
    scheduled = false;

    const listening =
      mic.classList.contains("is-listening");

    const ready =
      mic.classList.contains("is-ready");

    const processing =
      mic.classList.contains("is-processing");

    workspace.classList.toggle(
      "bk-listening",
      listening
    );

    workspace.classList.toggle(
      "bk-processing",
      processing
    );

    indicator?.classList.toggle(
      "bk-ready",
      ready
    );

    const level = Math.max(
      0,
      Math.min(
        1,
        Number(
          listen.style.getPropertyValue("--level")
        ) || 0
      )
    );

    bars.forEach((bar, index) => {
      const variation =
        0.35 +
        Math.abs(Math.sin(index * 1.8)) * 0.65;

      const height = ready
        ? 6 + level * variation * 24
        : 6;

      const value = `${Math.round(height)}px`;

      if (bar.style.height !== value) {
        bar.style.height = value;
      }
    });
  }

  function scheduleUpdate() {
    if (scheduled) return;

    scheduled = true;

    requestAnimationFrame(update);
  }

  const micObserver = new MutationObserver(
    scheduleUpdate
  );

  micObserver.observe(mic, {
    attributes: true,
    attributeFilter: ["class"]
  });

  const levelObserver = new MutationObserver(
    scheduleUpdate
  );

  levelObserver.observe(listen, {
    attributes: true,
    attributeFilter: ["style"]
  });

  update();
}

/* ==================================================
   4. SAFE SCREEN TRANSITIONS
   ================================================== */

function initTransitions() {
  let previousScreen = null;
  let animation = null;

  function transition() {
    if (reducedMotion.matches) return;

    if (!getSession()) return;

    const screen = Array.from(
      document.querySelectorAll(".screen")
    ).find(node => !node.hidden);

    if (!screen || screen === previousScreen) {
      return;
    }

    previousScreen = screen;

    if (animation) {
      animation.cancel();
      animation = null;
    }

    if (typeof screen.animate !== "function") {
      return;
    }

    animation = screen.animate(
      [
        {
          opacity: 0.65,
          transform: "translateY(5px)"
        },
        {
          opacity: 1,
          transform: "translateY(0)"
        }
      ],
      {
        duration: 160,
        easing: "ease-out",
        fill: "none"
      }
    );
  }

  window.addEventListener("hashchange", () => {
    requestAnimationFrame(transition);
  });

  onSessionChange(session => {
    if (!session) {
      animation?.cancel();

      animation = null;
      previousScreen = null;
    }
  });
}

/* ==================================================
   5. INITIALIZE ONCE
   ================================================== */

function init() {
  if (initialized) return;

  initialized = true;

  initVoiceOrb();
  initQuickActions();
  initVoiceFeedback();
  initTransitions();

  console.info(
    "BolKhata 2.0: Lightweight interaction engine initialized."
  );
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    init,
    { once: true }
  );
} else {
  init();
}
