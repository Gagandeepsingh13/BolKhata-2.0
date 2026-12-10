
/* ==================================================
   BOLKHATA 2.0 — LOCAL INTERACTION ENGINE
   ================================================== */

const gsap = globalThis.gsap;

const $ = (id) => document.getElementById(id);

const reducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
);

const wide = window.matchMedia("(min-width: 980px)");

/* ==================================================
   1. WEBGL LIQUID VOICE ORB
   ================================================== */

function initVoiceOrb() {
  const canvas = $("voiceOrbCanvas");
  const mic = $("mic");
  const listen = $("listen");

  if (!canvas || !mic || !listen) return;

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power"
  });

  if (!gl) {
    canvas.hidden = true;
    return;
  }

  const vertexSource = `
    attribute vec2 a_position;

    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const fragmentSource = `
    precision mediump float;

    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_level;
    uniform float u_mode;

    void main() {

      vec2 uv = gl_FragCoord.xy / u_resolution;

      vec2 p = uv * 2.0 - 1.0;

      float t = u_time * 0.7;

      float angle = atan(p.y, p.x);

      float radius = length(p);

      float distortion =
        sin(angle * 5.0 + t * 2.0) * 0.025
        + sin(angle * 8.0 - t) * 0.018;

      distortion *= 1.0 + u_level * 2.0;

      float edge = 0.64 + distortion;

      float mask =
        1.0 - smoothstep(edge - 0.012, edge, radius);

      float flow =
        sin(p.x * 7.0 + p.y * 5.0 + t)
        + cos(p.y * 8.0 - p.x * 3.0 - t);

      vec3 violet = vec3(0.42, 0.28, 0.95);

      vec3 cyan = vec3(0.18, 0.88, 0.85);

      vec3 blue = vec3(0.10, 0.19, 0.55);

      vec3 mint = vec3(0.35, 1.0, 0.73);

      vec3 color = mix(
        violet,
        cyan,
        smoothstep(-1.5, 1.5, flow)
      );

      color = mix(
        color,
        blue,
        smoothstep(0.15, 0.8, radius)
      );

      if (u_mode > 0.5 && u_mode < 1.5) {
        color = mix(color, mint, 0.35);
      }

      if (u_mode > 1.5) {
        color = mix(color, violet, 0.5);
      }

      float shine = pow(
        max(
          0.0,
          1.0 - length(p - vec2(-0.25, 0.28))
        ),
        5.0
      );

      color += shine * 0.8;

      float ring = exp(
        -abs(radius - edge) * 28.0
      );

      float halo = exp(
        -abs(radius - 0.72) * 9.0
      ) * 0.18;

      color += ring * 0.28;

      float alpha = max(mask, halo);

      gl_FragColor = vec4(color, alpha);
    }
  `;

  function compile(type, source) {
    const shader = gl.createShader(type);

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(
      shader,
      gl.COMPILE_STATUS
    )) {
      console.warn(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }

    return shader;
  }

  const vertex = compile(
    gl.VERTEX_SHADER,
    vertexSource
  );

  const fragment = compile(
    gl.FRAGMENT_SHADER,
    fragmentSource
  );

  if (!vertex || !fragment) {
    canvas.hidden = true;
    return;
  }

  const program = gl.createProgram();

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(
    program,
    gl.LINK_STATUS
  )) {
    canvas.hidden = true;
    return;
  }

  gl.useProgram(program);

  const buffer = gl.createBuffer();

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);

  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
       1,  1
    ]),
    gl.STATIC_DRAW
  );

  const position = gl.getAttribLocation(
    program,
    "a_position"
  );

  gl.enableVertexAttribArray(position);

  gl.vertexAttribPointer(
    position,
    2,
    gl.FLOAT,
    false,
    0,
    0
  );

  const resolution = gl.getUniformLocation(
    program,
    "u_resolution"
  );

  const time = gl.getUniformLocation(
    program,
    "u_time"
  );

  const levelUniform = gl.getUniformLocation(
    program,
    "u_level"
  );

  const modeUniform = gl.getUniformLocation(
    program,
    "u_mode"
  );

  // Limit rendering resolution for lower-end phones.

  canvas.width = 256;
  canvas.height = 256;

  gl.viewport(
    0,
    0,
    canvas.width,
    canvas.height
  );

  gl.uniform2f(
    resolution,
    canvas.width,
    canvas.height
  );

  let frame = 0;
  let lastFrame = 0;
  let currentLevel = 0;
  let contextLost = false;

  function render(now) {
    frame = 0;

    if (
      document.hidden ||
      $("screen-home").hidden ||
      contextLost
    ) return;

    // Cap animation at approximately 30 FPS.

    if (now - lastFrame >= 33) {
      lastFrame = now;

      const listening =
        mic.classList.contains("is-listening");

      const processing =
        mic.classList.contains("is-processing");

      const level = Number(
        listen.style.getPropertyValue("--level")
      ) || 0;

      const targetLevel = listening
        ? Math.max(0, Math.min(1, level))
        : 0;

      currentLevel +=
        (targetLevel - currentLevel) * 0.15;

      const mode = processing
        ? 2
        : listening
          ? 1
          : 0;

      gl.uniform1f(
        time,
        reducedMotion.matches ? 0 : now * 0.001
      );

      gl.uniform1f(levelUniform, currentLevel);

      gl.uniform1f(modeUniform, mode);

      gl.clearColor(0, 0, 0, 0);

      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.drawArrays(
        gl.TRIANGLE_STRIP,
        0,
        4
      );
    }

    if (!reducedMotion.matches) {
      frame = requestAnimationFrame(render);
    }
  }

  function start() {
    if (
      !frame &&
      !document.hidden &&
      !$("screen-home").hidden &&
      !contextLost
    ) {
      frame = requestAnimationFrame(render);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) stop();
      else start();
    }
  );

  new MutationObserver(() => {
    if ($("screen-home").hidden) stop();
    else start();
  }).observe($("screen-home"), {
    attributes: true,
    attributeFilter: ["hidden"]
  });

  new MutationObserver(start).observe(mic, {
    attributes: true,
    attributeFilter: ["class"]
  });

  reducedMotion.addEventListener?.(
    "change",
    () => {
      stop();
      start();
    }
  );

  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      contextLost = true;
      stop();
      canvas.hidden = true;
    }
  );

  canvas.classList.add("bk-webgl-ready");

  start();
}

/* ==================================================
   2. FUNCTIONAL QUICK ACTION MENU
   ================================================== */

function initQuickActions() {
  const toggle = $("bkQuickToggle");
  const menu = $("bkQuickMenu");
  const input = $("text");

  if (!toggle || !menu || !input) return;

  let pendingTemplate = null;

  function closeMenu() {
    toggle.setAttribute(
      "aria-expanded",
      "false"
    );

    menu.hidden = true;
  }

  function openMenu() {
    menu.hidden = false;

    toggle.setAttribute(
      "aria-expanded",
      "true"
    );

    if (gsap && !reducedMotion.matches) {
      gsap.fromTo(
        menu.querySelectorAll("button"),
        {
          opacity: 0,
          scale: 0.3,
          x: 45,
          y: 70
        },
        {
          opacity: 1,
          scale: 1,
          x: 0,
          y: 0,
          duration: 0.45,
          stagger: 0.055,
          ease: "back.out(1.7)",
          clearProps: "transform,opacity"
        }
      );
    }
  }

  toggle.addEventListener("click", () => {
    if (menu.hidden) openMenu();
    else closeMenu();
  });

  function fillTemplate() {
    if (!pendingTemplate) return;

    if ($("screen-home").hidden) return;

    const value = pendingTemplate;
    pendingTemplate = null;

    if (!wide.matches && $("typing").hidden) {
      document.querySelector(
        '#nav [data-nav="type"]'
      )?.click();
    }

    input.value = value;

    input.focus();

    input.setSelectionRange(
      input.value.length,
      input.value.length
    );

    input.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion.matches
        ? "instant"
        : "smooth"
    });
  }

  const templates = {
    credit: " ko  rupaye udhaar diya",
    payment: " ne  rupaye jama kiye",
    balance: " ka balance batao"
  };

  menu.addEventListener("click", (event) => {
    const button = event.target.closest(
      "[data-quick]"
    );

    if (!button) return;

    const action = button.dataset.quick;

    closeMenu();

    if (action === "reports") {
      location.hash = "#reports";
      return;
    }

    if (!templates[action]) return;

    pendingTemplate = templates[action];

    if ($("screen-home").hidden) {
      location.hash = "#home";
    } else {
      fillTemplate();
    }
  });

  window.addEventListener("hashchange", () => {
    closeMenu();
    requestAnimationFrame(fillTemplate);
  });

  document.addEventListener("click", (event) => {
    if (
      !menu.hidden &&
      !menu.contains(event.target) &&
      !toggle.contains(event.target)
    ) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });

  // Keep quick actions away from transaction decisions.

  new MutationObserver(() => {
    const blocked =
      !$("status").hidden ||
      !$("listen").hidden ||
      !$("typing").hidden;

    toggle.hidden = blocked;

    if (blocked) closeMenu();

  }).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"]
  });
}

/* ==================================================
   3. MICROPHONE-REACTIVE WORKSPACE
   ================================================== */

function initVoiceFeedback() {
  const mic = $("mic");
  const listen = $("listen");
  const workspace = document.querySelector(
    ".bk-voice-workspace"
  );

  if (!mic || !listen || !workspace) return;

  const indicator = workspace.querySelector(
    ".bk-engine-indicator"
  );

  const bars = workspace.querySelectorAll(
    ".bk-voice-wave i"
  );

  function update() {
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
        0.35 + Math.abs(Math.sin(index * 1.8)) * 0.65;

      const height = ready
        ? 6 + level * variation * 34
        : 6;

      bar.style.height = `${height}px`;
    });
  }

  new MutationObserver(update).observe(mic, {
    attributes: true,
    attributeFilter: ["class"]
  });

  new MutationObserver(update).observe(listen, {
    attributes: true,
    attributeFilter: ["style"]
  });

  update();
}

/* ==================================================
   4. GSAP SCREEN TRANSITIONS
   ================================================== */

function initTransitions() {
  if (!gsap || reducedMotion.matches) return;

  const screens = document.querySelectorAll(
    ".screen"
  );

  screens.forEach((screen) => {

    new MutationObserver(() => {
      if (screen.hidden) return;

      gsap.fromTo(
        screen,
        {
          opacity: 0,
          y: 12
        },
        {
          opacity: 1,
          y: 0,
          duration: 0.32,
          ease: "power2.out",
          clearProps: "transform,opacity"
        }
      );

    }).observe(screen, {
      attributes: true,
      attributeFilter: ["hidden"]
    });
  });

  gsap.fromTo(
    ".bk-welcome, .bk-bento, .bk-voice-workspace, .bk-customer-workspace",
    {
      opacity: 0,
      y: 18
    },
    {
      opacity: 1,
      y: 0,
      duration: 0.55,
      stagger: 0.09,
      ease: "power3.out",
      clearProps: "transform,opacity"
    }
  );
}

/* ==================================================
   5. INITIALIZE
   ================================================== */

function init() {
  initVoiceOrb();
  initQuickActions();
  initVoiceFeedback();
  initTransitions();

  console.info(
    "BolKhata 2.0: Local interaction engine initialized."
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
