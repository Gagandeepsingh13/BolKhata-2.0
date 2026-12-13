
import {
    exportGraphicalPDF
} from "./graphical-export.js";

import {
    getSession
} from "../lib/auth/session.js";

import {
    requirePermission
} from "../lib/auth/permissions.js";

let preparedFile = null;
let preparedSession = null;

function verifyAccess() {
    requirePermission("reports.export");

    const session = getSession();

    if (!session) {
        throw new Error("Please sign in.");
    }

    return session;
}

function downloadFile(file) {
    const url = URL.createObjectURL(file);

    const link = document.createElement("a");

    link.href = url;
    link.download = file.name;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 30000);
}

export function openReportSharing() {
    verifyAccess();

    preparedFile = null;
    preparedSession = null;

    document.getElementById(
        "bkReportShareDialog"
    )?.remove();

    const dialog = document.createElement("dialog");

    dialog.id = "bkReportShareDialog";

    dialog.innerHTML = `
        <div class="rs-header">
            <div>
                <small>BUSINESS FINANCIAL PASSPORT</small>
                <h2>Share graphical report</h2>
            </div>

            <button type="button" id="rsClose">
                Close
            </button>
        </div>

        <p>
            Generate a PDF containing your selected
            financial analytics, graphs and business insights.
        </p>

        <div class="rs-preview">
            <strong>BolKhata Business Report</strong>

            <span>Financial summary</span>
            <span>Credit and collection graphs</span>
            <span>Customer outstanding analysis</span>
            <span>Intelligent business insights</span>
        </div>

        <button type="button" id="rsGenerate">
            Generate graphical PDF
        </button>

        <button type="button" id="rsShare" disabled>
            Share PDF attachment
        </button>

        <button type="button" id="rsDownload" disabled>
            Download PDF
        </button>

        <p id="rsStatus" role="status">
            Ready to generate your report.
        </p>
    `;

    document.body.appendChild(dialog);

    const generate = dialog.querySelector("#rsGenerate");
    const share = dialog.querySelector("#rsShare");
    const download = dialog.querySelector("#rsDownload");
    const status = dialog.querySelector("#rsStatus");

    generate.addEventListener("click", async () => {
        generate.disabled = true;
        share.disabled = true;
        download.disabled = true;

        preparedFile = null;
        preparedSession = null;

        status.textContent =
            "Preparing charts and financial report...";

        try {
            const session = verifyAccess();

            const file = await exportGraphicalPDF({
                returnFile: true
            });

            if (getSession()?.id !== session.id) {
                throw new Error("Session expired.");
            }

            if (!dialog.isConnected || !dialog.open) {
                return;
            }

            if (!(file instanceof File)) {
                throw new Error("PDF generation failed.");
            }

            preparedFile = file;
            preparedSession = session.id;

            download.disabled = false;

            const supported =
                typeof navigator.share === "function" &&
                typeof navigator.canShare === "function" &&
                navigator.canShare({
                    files: [preparedFile]
                });

            share.disabled = !supported;

            status.textContent = supported
                ? "Report ready. Select Share PDF attachment."
                : "Report ready. Download it and attach it manually in WhatsApp.";

        } catch (error) {
            status.textContent =
                error.message || "Report generation failed.";
        } finally {
            generate.disabled = false;
        }
    });

    share.addEventListener("click", async () => {
        try {
            const session = verifyAccess();

            if (
                !preparedFile ||
                preparedSession !== session.id
            ) {
                throw new Error(
                    "Please generate the report again."
                );
            }

            await navigator.share({
                files: [preparedFile],
                title: "BolKhata Business Report"
            });

            status.textContent =
                "Report handed to the sharing application.";

        } catch (error) {
            status.textContent =
                error.name === "AbortError"
                    ? "Sharing cancelled."
                    : error.message;
        }
    });

    download.addEventListener("click", () => {
        try {
            const session = verifyAccess();

            if (
                !preparedFile ||
                preparedSession !== session.id
            ) {
                throw new Error(
                    "Please generate the report again."
                );
            }

            downloadFile(preparedFile);

            status.textContent =
                "Download requested. Attach the PDF in WhatsApp.";

        } catch (error) {
            status.textContent = error.message;
        }
    });

    dialog.querySelector("#rsClose")
        .addEventListener("click", () => {
            dialog.close();
        });

    dialog.addEventListener("close", () => {
        preparedFile = null;
        preparedSession = null;
        dialog.remove();
    });

    dialog.showModal();
}
