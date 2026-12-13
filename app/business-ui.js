import { renderAdvancedCharts } from "./business-charts.js";
﻿import {
    getDateRange,
    calculateAnalytics
} from "./business-analytics.js";

import { state } from "./state.js";
import { getSession } from "../lib/auth/session.js";

let period = "30";
let custom = {};

const money = value =>
    "₹" + Number(value).toLocaleString("en-IN", {
        maximumFractionDigits: 2
    });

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

function metric(label, value, color = "") {
    return `
        <article class="bi-metric ${color}">
            <span>${escape(label)}</span>
            <strong>${escape(value)}</strong>
        </article>
    `;
}

function chart(rows) {
    if (!rows.length) {
        return '<p class="bi-muted">No activity in this period.</p>';
    }

    const max = Math.max(
        1,
        ...rows.flatMap(r => [r.credit, r.collections])
    );

    return `
        <div class="bi-chart">
            ${rows.map(r => `
                <div class="bi-chart-row">
                    <span>${escape(r.month)}</span>

                    <div class="bi-bars">
                        <div class="bi-track">
                            <div class="bi-bar credit"
                                style="width:${r.credit / max * 100}%">
                            </div>
                        </div>

                        <small>${money(r.credit)}</small>

                        <div class="bi-track">
                            <div class="bi-bar collection"
                                style="width:${r.collections / max * 100}%">
                            </div>
                        </div>

                        <small>${money(r.collections)}</small>
                    </div>
                </div>
            `).join("")}
        </div>
    `;
}

export function renderBusinessAnalytics() {
    const screen = document.getElementById("screen-reports");

    if (!screen || !getSession()) return;

    let panel = document.getElementById("bkBusinessAnalytics");

    if (!panel) {
        panel = document.createElement("section");
        panel.id = "bkBusinessAnalytics";
        screen.prepend(panel);
    }

    let range;

    try {
        range = getDateRange(period, custom);
    } catch {
        period = "30";
        range = getDateRange(period);
    }

    const a = calculateAnalytics(
        state.customers,
        state.txns,
        range
    );

    panel.innerHTML = `
        <div class="bi-header">
            <div>
                <div class="bi-eyebrow">
                    BOLKHATA INTELLIGENCE
                </div>
                <h2>Business performance</h2>
                <p>Understand your business beyond the ledger.</p>
            </div>
            <span class="bi-local">LOCAL ANALYTICS</span>
        </div>

        <div class="bi-periods">
            ${[
                ["7", "7 days"],
                ["30", "30 days"],
                ["90", "90 days"],
                ["180", "6 months"],
                ["365", "1 year"]
            ].map(([id, label]) => `
                <button type="button"
                    data-bi-period="${id}"
                    class="${period === id ? "active" : ""}">
                    ${label}
                </button>
            `).join("")}
        </div>

        <form class="bi-dates">
            <label>
                From
                <input type="date" name="from"
                    value="${escape(range.from)}" required>
            </label>

            <label>
                To
                <input type="date" name="to"
                    value="${escape(range.to)}" required>
            </label>

            <button type="submit">Apply</button>
        </form>

        <p class="bi-muted">
            ${escape(range.from)} to ${escape(range.to)}
        </p>

        <div class="bi-grid">
            ${metric("Credit given", money(a.credit))}
            ${metric("Collections", money(a.collections), "green")}
            ${metric("Outstanding at period end", money(a.outstanding), "amber")}
            ${metric("Transactions", a.transactionCount)}
            ${metric("Opening net balance", money(a.opening))}
            ${metric("Closing net balance", money(a.closingNet))}
            ${metric("Customer advances", money(a.advances))}
            ${metric(
                "Collections / credit",
                a.ratio === null ? "N/A" : a.ratio + "%",
                "green"
            )}
        </div>

        <article class="bi-card">
            <h3>Financial trends</h3>

            <div class="bi-legend">
                <span class="credit-dot">Credit given</span>
                <span class="collection-dot">Collections</span>
            </div>

            ${renderAdvancedCharts(a)}
        </article>

        <article class="bi-card">
            <h3>Collection priorities</h3>

            ${a.topCustomers.length
                ? a.topCustomers.slice(0, 10).map((c, i) => `
                    <div class="bi-customer">
                        <span class="bi-rank">${i + 1}</span>
                        <span>${escape(c.name)}</span>
                        <strong>${money(c.balance)}</strong>
                    </div>
                `).join("")
                : '<p class="bi-muted">No outstanding receivables.</p>'
            }
        </article>

        <article class="bi-card bi-insights">
            <div class="bi-eyebrow">SMART INSIGHTS</div>
            <h3>What your numbers tell you</h3>

            ${a.insights.map(i => `
                <p>${escape(i)}</p>
            `).join("")}
        </article>

        <p class="bi-disclaimer">
            Based on recorded ledger transactions only.
            Not audited accounts or a complete cash-flow statement.
            Collections may include payments against earlier credit.
        </p>
    `;

    panel.querySelectorAll("[data-bi-period]")
        .forEach(button => {
            button.addEventListener("click", () => {
                period = button.dataset.biPeriod;
                renderBusinessAnalytics();
            });
        });

    panel.querySelector(".bi-dates")
        .addEventListener("submit", event => {
            event.preventDefault();

            const data = new FormData(event.currentTarget);

            const next = {
                from: data.get("from"),
                to: data.get("to")
            };

            try {
                getDateRange("custom", next);
                custom = next;
                period = "custom";
                renderBusinessAnalytics();
            } catch (error) {
                window.alert(error.message);
            }
        });
}

export function currentBusinessReport() {
    if (!getSession()) {
        throw new Error("Sign in to generate reports.");
    }

    return calculateAnalytics(
        state.customers,
        state.txns,
        getDateRange(period, custom)
    );
}
