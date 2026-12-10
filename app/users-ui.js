
import {
  listUsers,
  createOperator,
  setOperatorDisabled
} from "./users.js";

import {
  getSession,
  onSessionChange
} from "../lib/auth/session.js";

import {
  requirePermission
} from "../lib/auth/permissions.js";

let dialog;
let busy = false;

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  if (text !== undefined) {
    node.textContent = text;
  }

  return node;
}

function button(text, className = "bku-button") {
  const node = element(
    "button",
    className,
    text
  );

  node.type = "button";

  return node;
}

function showMessage(message, error = false) {
  const status = dialog?.querySelector(
    "#bkuStatus"
  );

  if (!status) return;

  status.textContent = message;

  status.className = error
    ? "bku-status bku-error"
    : "bku-status";
}

function closeDialog() {
  if (!dialog) return;

  dialog.close();
  dialog.remove();
  dialog = null;
}

async function refreshUsers() {
  requirePermission("users.manage");

  const current = dialog;

  const users = await listUsers();

  if (!current || dialog !== current) {
    return;
  }

  const list = dialog.querySelector("#bkuList");

  list.replaceChildren();

  dialog.querySelector("#bkuTotal").textContent =
    users.length;

  dialog.querySelector("#bkuActive").textContent =
    users.filter(user => !user.disabled).length;

  dialog.querySelector("#bkuVoice").textContent =
    users.filter(user => user.voiceEnrolled).length;

  for (const user of users) {
    const card = element("article", "bku-user");

    const header = element("div", "bku-user-header");

    const initials = user.fullName
      .split(/\s+/)
      .slice(0, 2)
      .map(word => word[0] || "")
      .join("")
      .toUpperCase();

    const avatar = element(
      "div",
      "bku-avatar",
      initials
    );

    const identity = element(
      "div",
      "bku-identity"
    );

    identity.append(
      element("strong", "", user.fullName),

      element(
        "small",
        "",
        `@${user.username} - ${user.role}`
      )
    );

    const status = element(
      "span",
      user.disabled
        ? "bku-inactive"
        : "bku-active",

      user.disabled ? "Disabled" : "Active"
    );

    header.append(
      avatar,
      identity,
      status
    );

    const footer = element(
      "div",
      "bku-user-footer"
    );

    footer.append(
      element(
        "small",
        "",
        user.voiceEnrolled
          ? "Voice profile enrolled"
          : "Voice enrollment pending"
      )
    );

    if (user.role === "operator") {
      const toggle = button(
        user.disabled ? "Enable" : "Disable"
      );

      toggle.addEventListener(
        "click",
        async () => {
          if (busy) return;

          const action = user.disabled
            ? "Enable"
            : "Disable";

          if (!window.confirm(
            `${action} ${user.fullName}?`
          )) {
            return;
          }

          busy = true;
          toggle.disabled = true;

          try {
            await setOperatorDisabled(
              user.id,
              !user.disabled
            );

            await refreshUsers();

            showMessage("Account status updated.");

          } catch (error) {
            showMessage(error.message, true);

          } finally {
            busy = false;
            toggle.disabled = false;
          }
        }
      );

      footer.append(toggle);
    }

    card.append(header, footer);

    list.append(card);
  }
}

export async function openUsersManager() {
  requirePermission("users.manage");

  if (dialog) return;

  dialog = element("dialog", "bku-dialog");

  dialog.innerHTML = `
    <section class="bku-container">

      <header class="bku-header">
        <div>
          <small class="bku-brand">
            BOLKHATA 2.0
          </small>

          <h1>Manage Users</h1>

          <p>Manage your business team and access.</p>
        </div>

        <button type="button"
          class="bku-close"
          id="bkuClose"
          aria-label="Close">
          &times;
        </button>
      </header>

      <div class="bku-stats">

        <div>
          <small>Total users</small>
          <strong id="bkuTotal">0</strong>
        </div>

        <div>
          <small>Active users</small>
          <strong id="bkuActive">0</strong>
        </div>

        <div>
          <small>Voice enrolled</small>
          <strong id="bkuVoice">0</strong>
        </div>

      </div>

      <button type="button"
        class="bku-primary"
        id="bkuAdd">
        + Add operator
      </button>

      <form id="bkuForm" hidden>

        <h2>Create operator account</h2>

        <label>
          Full name
          <input name="fullName"
            maxlength="100"
            autocomplete="off"
            required>
        </label>

        <label>
          Username
          <input name="username"
            maxlength="32"
            autocomplete="off"
            autocapitalize="none"
            required>
        </label>

        <label>
          Password
          <input name="password"
            type="password"
            minlength="8"
            maxlength="128"
            autocomplete="new-password"
            required>
        </label>

        <label>
          Confirm password
          <input name="confirmPassword"
            type="password"
            maxlength="128"
            autocomplete="new-password"
            required>
        </label>

        <div class="bku-actions">

          <button type="submit"
            class="bku-primary"
            id="bkuSubmit">
            Create operator
          </button>

          <button type="button"
            class="bku-button"
            id="bkuCancel">
            Cancel
          </button>

        </div>

      </form>

      <p id="bkuStatus"
        class="bku-status"
        role="status"></p>

      <div id="bkuList"></div>

      <p class="bku-hint">
        All accounts share this device's business ledger.
        Voice verification is not yet available.
      </p>

    </section>
  `;

  document.body.append(dialog);

  const current = dialog;

  dialog.addEventListener("close", () => {
    current.remove();

    if (dialog === current) {
      dialog = null;
    }
  });

  dialog.querySelector("#bkuClose")
    .addEventListener("click", closeDialog);

  const form = dialog.querySelector("#bkuForm");

  const submit = dialog.querySelector("#bkuSubmit");

  dialog.querySelector("#bkuAdd")
    .addEventListener("click", () => {
      form.hidden = !form.hidden;

      if (!form.hidden) {
        form.querySelector("input").focus();
      }
    });

  dialog.querySelector("#bkuCancel")
    .addEventListener("click", () => {
      form.reset();
      form.hidden = true;
    });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (busy) return;

    busy = true;
    submit.disabled = true;

    try {
      const data = Object.fromEntries(
        new FormData(form)
      );

      await createOperator(data);

      form.reset();
      form.hidden = true;

      await refreshUsers();

      showMessage("Operator account created.");

    } catch (error) {
      showMessage(error.message, true);

    } finally {
      busy = false;
      submit.disabled = false;
    }
  });

  dialog.showModal();

  try {
    await refreshUsers();

  } catch (error) {
    showMessage(error.message, true);
  }
}

export function mountUsersManager() {
  if (document.querySelector("#bkUsersButton")) {
    return;
  }

  const trigger = button(
    "Manage Users",
    "bku-trigger"
  );

  trigger.id = "bkUsersButton";

  trigger.hidden = true;

  document.body.append(trigger);

  function sync() {
    const session = getSession();

    trigger.hidden = session?.role !== "owner";

    if (trigger.hidden) {
      closeDialog();
    }
  }

  trigger.addEventListener("click", async () => {
    try {
      await openUsersManager();

    } catch (error) {
      window.alert(error.message);
    }
  });

  onSessionChange(sync);

  sync();
}
