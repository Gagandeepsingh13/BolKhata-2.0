
/* BOLKHATA 2.0 — LIQUID INTERACTION ENGINE */

const gsap = globalThis.gsap;

const motion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
);

const finePointer = window.matchMedia(
  "(hover: hover) and (pointer: fine)"
);

const SVG = "http://www.w3.org/2000/svg";

const vessels = [];

let frame = 0;
let lastFrame = 0;

/* Create lightweight animated liquid surfaces */

function createWater(card, palette, index) {
  if (!card) return;

  card.classList.add("lg-vessel");

  const water = document.createElement("div");
  water.className = "lg-water";
  water.setAttribute("aria-hidden", "true");

  const svg = document.createElementNS(SVG, "svg");

  svg.setAttribute("viewBox", "0 0 400 220");
  svg.setAttribute("preserveAspectRatio", "none");

  const gradientId = `lg-water-${index}`;

  svg.innerHTML = `
    <defs>
      <linearGradient id="${gradientId}"
        x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"
          stop-color="${palette[0]}"
          stop-opacity=".55"/>
        <stop offset="100%"
          stop-color="${palette[1]}"
          stop-opacity=".85"/>
      </linearGradient>
    </defs>
    <path class="lg-back"
      fill="${palette[0]}"
      opacity=".22"/>
    <path class="lg-front"
      fill="url(#${gradientId})"/>
    <path class="lg-surface"
      fill="none"
      stroke="#ffffff"
      stroke-width="1.5"
      opacity=".65"/>
  `;

  water.append(svg);

  const reflection = document.createElement("div");
  reflection.className = "lg-reflection";
  reflection.setAttribute("aria-hidden", "true");

  card.prepend(water, reflection);

  const vessel = {
    card,
    front: svg.querySelector(".lg-front"),
    back: svg.querySelector(".lg-back"),
    surface: svg.querySelector(".lg-surface"),
    tilt: 0,
    target: 0,
    velocity: 0,
    phase: index * 2,
    visible: true
  };

  vessels.push(vessel);

  card.addEventListener("pointermove", event => {
    if (motion.matches || !finePointer.matches) return;

    const rect = card.getBoundingClientRect();

    const x = Math.max(0, Math.min(1,
      (event.clientX - rect.left) / rect.width
    ));

    const y = Math.max(0, Math.min(1,
      (event.clientY - rect.top) / rect.height
    ));

    vessel.target = (x - .5) * 48;

    card.style.setProperty(
      "--shine-x", `${x * 100}%`
    );

    card.style.setProperty(
      "--shine-y", `${y * 100}%`
    );

    card.style.transform = `
      perspective(1000px)
      rotateX(${(.5 - y) * 8}deg)
      rotateY(${(x - .5) * 10}deg)
      translateY(-3px)
    `;
  });

  card.addEventListener("pointerleave", () => {
    vessel.target = 0;
    card.style.transform = "";
    card.style.setProperty("--shine-x", "50%");
    card.style.setProperty("--shine-y", "0%");
  });

  card.addEventListener("pointerdown", () => {
    if (!motion.matches) {
      vessel.velocity += 4;
    }
  });
}

/* Generate a smooth moving water surface */

function wavePath(time, tilt, phase, depth) {
  const points = [];

  for (let x = 0; x <= 400; x += 10) {
    const ratio = x / 400;

    const y =
      depth +
      Math.sin(ratio * Math.PI * 3 + time + phase) * 6 +
      Math.sin(ratio * Math.PI * 5 - time * .7) * 2 +
      (ratio - .5) * tilt;

    points.push(
      `${x === 0 ? "M" : "L"}${x},${y.toFixed(2)}`
    );
  }

  return points.join(" ");
}

function draw(vessel, time) {
  const force = (vessel.target - vessel.tilt) * .035;

  vessel.velocity =
    (vessel.velocity + force) * .87;

  vessel.tilt += vessel.velocity;

  const front = wavePath(
    time,
    vessel.tilt,
    vessel.phase,
    130
  );

  const back = wavePath(
    -time * .7,
    vessel.tilt * .7,
    vessel.phase + 2,
    118
  );

  vessel.front.setAttribute(
    "d", `${front} L400,220 L0,220 Z`
  );

  vessel.back.setAttribute(
    "d", `${back} L400,220 L0,220 Z`
  );

  vessel.surface.setAttribute("d", front);
}

/* Animation lifecycle — visible cards only */

function canRun() {
  return !document.hidden &&
    !motion.matches &&
    !document.getElementById("screen-home")?.hidden &&
    vessels.some(v => v.visible);
}

function animate(now) {
  frame = 0;

  if (!canRun()) return;

  // Approximately 30 FPS.

  if (now - lastFrame >= 33) {
    lastFrame = now;

    const time = now * .0012;

    for (const vessel of vessels) {
      if (vessel.visible) draw(vessel, time);
    }
  }

  frame = requestAnimationFrame(animate);
}

function start() {
  if (!frame && canRun()) {
    frame = requestAnimationFrame(animate);
  }
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
}

function initWater() {
  createWater(
    document.querySelector(".bk-balance"),
    ["#8edbff", "#368ec8"],
    0
  );

  createWater(
    document.querySelector(".bk-credit"),
    ["#ffc5bd", "#e9949f"],
    1
  );

  createWater(
    document.querySelector(".bk-payment"),
    ["#a1efdf", "#44b9a4"],
    2
  );

  vessels.forEach(v => draw(v, 0));

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const vessel = vessels.find(
          v => v.card === entry.target
        );

        if (vessel) {
          vessel.visible = entry.isIntersecting;
        }
      }

      if (canRun()) start();
      else stop();
    });

    vessels.forEach(v => observer.observe(v.card));
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  const home = document.getElementById("screen-home");

  if (home) {
    new MutationObserver(() => {
      if (home.hidden) stop();
      else start();
    }).observe(home, {
      attributes: true,
      attributeFilter: ["hidden"]
    });
  }

  motion.addEventListener?.("change", () => {
    stop();

    if (motion.matches) {
      vessels.forEach(v => {
        v.tilt = 0;
        v.target = 0;
        v.velocity = 0;
        v.card.style.transform = "";
        draw(v, 0);
      });
    } else {
      start();
    }
  });

  start();
}

/* Spring-based navigation indicator */

function initNavigation() {
  const nav = document.getElementById("nav");

  if (!nav) return;

  const indicator = document.createElement("span");

  indicator.className = "lg-nav-indicator";
  indicator.setAttribute("aria-hidden", "true");

  nav.prepend(indicator);

  let previous = "";

  function update() {
    const active = nav.querySelector(
      "button[data-nav].on"
    );

    if (!active) {
      indicator.hidden = true;
      previous = "";
      return;
    }

    indicator.hidden = false;

    const rect = active.getBoundingClientRect();
    const parent = nav.getBoundingClientRect();

    const x = rect.left - parent.left - nav.clientLeft;
    const y = rect.top - parent.top - nav.clientTop;

    const key = [
      x, y, rect.width, rect.height
    ].join(",");

    if (key === previous) return;

    const initial = !previous;
    previous = key;

    const values = {
      x,
      y,
      width: rect.width,
      height: rect.height
    };

    if (gsap && !motion.matches && !initial) {
      gsap.to(indicator, {
        ...values,
        duration: .55,
        ease: "elastic.out(1,.75)",
        overwrite: true
      });
    } else {
      indicator.style.width = `${rect.width}px`;
      indicator.style.height = `${rect.height}px`;

      indicator.style.transform =
        `translate(${x}px,${y}px)`;
    }
  }

  new MutationObserver(update).observe(nav, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "aria-current"]
  });

  window.addEventListener("resize", update);

  if ("ResizeObserver" in window) {
    new ResizeObserver(update).observe(nav);
  }

  requestAnimationFrame(update);
}

/* Wallet-style customer entry animation */

function initWallet() {
  const list = document.getElementById("customers");

  if (!list || !gsap) return;

  let previous = "";

  function update() {
    const cards = Array.from(
      list.querySelectorAll(".customer")
    );

    const signature = cards.map(card =>
      card.querySelector("[data-id]")?.dataset.id
    ).join("|");

    if (signature === previous) return;

    previous = signature;

    if (motion.matches || list.hidden) return;

    gsap.fromTo(
      cards.slice(0, 8),
      {
        opacity: 0,
        y: 15,
        scale: .97
      },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: .4,
        stagger: .045,
        ease: "power3.out",
        clearProps: "transform,opacity"
      }
    );
  }

  new MutationObserver(update).observe(list, {
    childList: true
  });

  update();
}

/* Boot */

function init() {
  initWater();
  initNavigation();
  initWallet();

  console.info(
    "BolKhata 2.0: Liquid Glass Edition initialized."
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
