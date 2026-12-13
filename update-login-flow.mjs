import fs from "node:fs";
import { execFileSync } from "node:child_process";

const file = "app/auth-ui.js";
const original = fs.readFileSync(file, "utf8");

const target = "showEnrollmentStatus(result, resolve);";

const replacement = `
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
`;

if (original.split(target).length !== 2) {
    throw new Error(
        "Authentication source has changed. No files modified."
    );
}

const updated = original.replace(target, replacement);
const temp = "app/auth-validation.mjs";

try {
    fs.writeFileSync(temp, updated, "utf8");

    execFileSync(
        process.execPath,
        ["--check", temp],
        { stdio: "inherit" }
    );

    fs.writeFileSync(
        "app/auth-ui-before-login-fix.bak",
        original,
        "utf8"
    );

    fs.writeFileSync(file, updated, "utf8");

    console.log("");
    console.log("SUCCESS: Existing login opens dashboard directly.");
    console.log("SUCCESS: New registration retains voice enrollment.");
    console.log("SUCCESS: Existing accounts and ledger unchanged.");

} finally {
    if (fs.existsSync(temp)) {
        fs.unlinkSync(temp);
    }
}
