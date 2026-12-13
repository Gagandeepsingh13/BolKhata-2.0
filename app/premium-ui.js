
import { state } from "./state.js";

import {
    calculateAnalytics,
    getDateRange
} from "./business-analytics.js";

import {
    buildTrend
} from "./business-charts.js";

import {
    getSession
} from "../lib/auth/session.js";

const money = value =>
    "₹" + Number(value || 0).toLocaleString("en-IN");

function escape(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        c => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[c]
    );
}

let previousSignature = "";

export function renderPremiumHome() {
    const session = getSession();

    if (!session) return;

    const home = document.getElementById("screen-home");

    if (!home || home.hidden) return;

    const overview = home.querySelector(".bk-overview");

    if (!overview) return;

    const report = calculateAnalytics(
        state.customers,
        state.txns,
        getDateRange("7")
    );

    const trend = buildTrend(report);

    let panel = document.getElementById(
        "bkHomeIntelligence"
    );

    const signature = JSON.stringify({
        user: session.userId,
        range: report.range.from,
        credit: report.credit,
        collections: report.collections,
        outstanding: report.outstanding,
        rows: trend.rows,
        insights: report.insights
    });

    if (panel && signature === previousSignature) {
        return;
    }

    if (!panel) {
        panel = document.createElement("section");
        panel.id = "bkHomeIntelligence";

        const bento = overview.querySelector(".bk-bento");

        if (bento) {
            bento.insertAdjacentElement(
                "afterend",
                panel
            );
        } else {
            overview.appendChild(panel);
        }
    }

    previousSignature = signature;

    const max = Math.max(
        1,
        ...trend.rows.flatMap(row => [
            row.credit,
            row.collections
        ])
    );

    panel.innerHTML = `
        <div class="ph-heading">
            <div>
                <div class="ph-eyebrow">
                    BUSINESS INTELLIGENCE
                </div>

                <h3>Weekly performance</h3>
            </div>

            <a href="#reports">
                Full analytics
            </a>
        </div>

        <div class="ph-metrics">
            <div class="ph-metric">
                <span>Credit given</span>

                <strong style="color:#c4b5fd">
                    ${money(report.credit)}
                </strong>
            </div>

            <div class="ph-metric">
                <span>Collections</span>

                <strong style="color:#5eead4">
                    ${money(report.collections)}
                </strong>
            </div>
        </div>

        <div class="ph-chart"
            role="img"
            aria-label="Seven day credit and collection chart">

            ${trend.rows.map(row => `
                <div class="ph-day">

                    <div class="ph-bars">

                        <div class="ph-bar ph-credit"
                            title="${escape(row.label)}:
                                Credit ${money(row.credit)}"
                            style="height:${
                                row.credit / max * 100
                            }%">
                        </div>

                        <div class="ph-bar ph-collection"
                            title="${escape(row.label)}:
                                Collections ${money(row.collections)}"
                            style="height:${
                                row.collections / max * 100
                            }%">
                        </div>

                    </div>

                    <small>
                        ${escape(row.label)}
                    </small>

                </div>
            `).join("")}

        </div>

        <div class="ph-legend">
            <span style="color:#c4b5fd">
                ● Credit given
            </span>

            <span style="color:#5eead4">
                ● Collections
            </span>
        </div>

        <div class="ph-insight">
            ${escape(
                report.insights[0] ||
                "Record transactions to unlock business insights."
            )}
        </div>
    `;
}
