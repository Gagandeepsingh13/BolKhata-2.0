import { showVoiceEnrollment } from "./enrollment-ui.js";
import { mountUsersManager } from "./users-ui.js";

import {
  initAuth,
  registerOwner,
  login,
  logout
} from "./auth.js";

import {
  getSession,
  touchSession,
  onSessionChange
} from "../lib/auth/session.js";

let gate;
let sessionButton;
let workspace = [];
let initialized = false;

function hideWorkspace() {
  for (const element of workspace) {
    element.inert = true;
    element.style.visibility = "hidden";
  }
}

function showWorkspace() {
  for (const element of workspace) {
    element.inert = false;
    element.style.visibility = "";
  }
}

function showForm(register, resolve) {
  hideWorkspace();

  gate.hidden = false;

  gate.innerHTML = `
    <section class="bka-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bkaTitle">

      <div class="bka-logo">₹</div>

      <div class="bka-brand">BOLKHATA 2.0</div>

      <h1 id="bkaTitle">
        ${register ? "Create your workspace" : "Welcome back"}
      </h1>

      <p class="bka-description">
        ${register
          ? "Set up your business ledger and owner account."
          : "Sign in to access your business ledger."}
      </p>

      <form id="bkaForm">

        ${register ? `
          <label class="bka-field">
            Full name
            <input name="fullName"
              maxlength="100"
              autocomplete="name"
              placeholder="Your full name"
              required>
          </label>

          <label class="bka-field">
            Business name
            <input name="businessName"
              maxlength="100"
              autocomplete="organization"
              placeholder="Your shop or business"
              required>
          </label>
        ` : ""}

        <label class="bka-field">
          Username
          <input name="username"
            maxlength="32"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            placeholder="Enter username"
            required>
        </label>

        <label class="bka-field">
          Password
          <span class="bka-password-row">
            <input id="bkaPassword"
              name="password"
              type="password"
              maxlength="128"
              autocomplete="${register
                ? "new-password"
                : "current-password"}"
              placeholder="Enter password"
              required>

            <button type="button"
              class="bka-show"
              id="bkaShowPassword">
              Show
            </button>
          </span>
        </label>

        ${register ? `
          <label class="bka-field">
            Confirm password
            <input name="confirmPassword"
              type="password"
              maxlength="128"
              autocomplete="new-password"
              placeholder="Re-enter password"
              required>
          </label>
        ` : ""}

        <p class="bka-error"
          id="bkaError"
          role="alert"></p>

        <button type="submit"
          class="bka-submit"
          id="bkaSubmit">
          ${register ? "Create account" : "Sign in"}
        </button>

      </form>

      <div class="bka-footer">
        LOCAL ACCOUNT · OFFLINE FIRST
      </div>

    </section>
  `;

  const form = gate.querySelector("#bkaForm");
  const errorBox = gate.querySelector("#bkaError");
  const submit = gate.querySelector("#bkaSubmit");
  const password = gate.querySelector("#bkaPassword");
  const toggle = gate.querySelector("#bkaShowPassword");

  toggle.addEventListener("click", () => {
    const visible = password.type === "text";

    password.type = visible ? "password" : "text";
    toggle.textContent = visible ? "Show" : "Hide";
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (submit.disabled) return;

    errorBox.textContent = "";
    submit.disabled = true;
    submit.textContent = "Please wait...";

    try {
      const data = Object.fromEntries(
        new FormData(form)
      );

      const result = register
        ? await registerOwner(data)
        : await login(data.username, data.password);

      form.reset();

      
      if (register) {

        // Offer enrollment only during new registration.
        showEnrollmentStatus(result, resolve);

      } else {

        // Existing users enter the workspace directly.
        if (!getSession()) {
          window.location.reload();
          return;
        }

        touchSession();

        gate.hidden = true;
        showWorkspace();

        sessionButton.hidden = false;
        sessionButton.textContent = "Lock / Sign out";

        mountUsersManager();

        resolve(result);
      }


    } catch (error) {
      errorBox.textContent =
        error.message || "Authentication failed.";

      submit.disabled = false;
      submit.textContent = register
        ? "Create account"
        : "Sign in";
    }
  });

  form.querySelector("input")?.focus();
}

function showEnrollmentStatus(result, resolve) {
  showVoiceEnrollment(gate, () => {
    if (!getSession()) {
      window.location.reload();
      return;
    }

    touchSession();

    gate.hidden = true;

    showWorkspace();

    sessionButton.hidden = false;
    sessionButton.textContent = "Lock / Sign out";

    mountUsersManager();

    resolve(result);
  });
}

export async function mountAuthGate() {
  if (initialized) {
    throw new Error("Authentication UI already initialized.");
  }

  initialized = true;

  workspace = Array.from(document.body.children)
    .filter(element =>
      !["SCRIPT", "STYLE", "LINK"].includes(element.tagName)
    );

  hideWorkspace();

  gate = document.createElement("div");
  gate.id = "bkAuthGate";
  document.body.appendChild(gate);

  sessionButton = document.createElement("button");
  sessionButton.id = "bkSessionButton";
  sessionButton.type = "button";
  sessionButton.hidden = true;

  document.body.appendChild(sessionButton);

  sessionButton.addEventListener("click", async () => {
    hideWorkspace();
    sessionButton.hidden = true;

    try {
      await logout();
    } finally {
      window.location.reload();
    }
  });

  onSessionChange(session => {
    if (!session) {
      hideWorkspace();
      sessionButton.hidden = true;
      window.location.reload();
    }
  });

  for (const event of ["pointerdown", "keydown"]) {
    document.addEventListener(event, () => {
      if (getSession()) {
        touchSession();
      }
    }, { passive: true });
  }

  window.setInterval(() => {
    getSession();
  }, 1000);

  document.addEventListener("visibilitychange", () => {
    getSession();
  });

  gate.innerHTML = `
    <section class="bka-card">
      <div class="bka-logo">₹</div>
      <h1>BolKhata 2.0</h1>
      <p class="bka-description">
        Opening secure account workspace...
      </p>
    </section>
  `;

  try {
    const status = await initAuth();

    return new Promise(resolve => {
      showForm(!status.hasUsers, resolve);
    });

  } catch (error) {
    gate.querySelector(".bka-description").textContent =
      "Unable to open local account storage. " +
      "Please restart the application.";

    throw error;
  }
}
