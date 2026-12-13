
const money = n => "₹" + Number(n).toLocaleString("en-IN");

const escape = value => String(value ?? "").replace(
    /[&<>"']/g,
    c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]
);

function startDay(value) {
    const d = new Date(value);
    d.setHours(0, 0, 0, 0);
    return d;
}

function key(d) {
    return [
        d.getFullYear(),
        d.getMonth() + 1,
        d.getDate()
    ].join("-");
}

export function buildTrend(report) {
    const days = Math.round(
        (report.range.end - report.range.start) / 86400000
    );

    const mode = days <= 31
        ? "daily"
        : days <= 100
            ? "weekly"
            : "monthly";

    const rows = [];
    let cursor = startDay(report.range.start);

    if (mode === "monthly") {
        cursor.setDate(1);
    }

    while (cursor.getTime() <= report.range.end) {
        const next = new Date(cursor);

        if (mode === "monthly") {
            next.setMonth(next.getMonth() + 1);
        } else {
            next.setDate(
                next.getDate() + (mode === "weekly" ? 7 : 1)
            );
        }

        const label = cursor.toLocaleDateString("en-IN", {
            ...(mode === "monthly"
                ? { month: "short", year: "2-digit" }
                : { day: "numeric", month: "short" })
        });

        rows.push({
            key: key(cursor),
            label,
            start: cursor.getTime(),
            end: next.getTime() - 1,
            credit: 0,
            collections: 0,
            balance: 0
        });

        cursor = next;
    }

    for (const txn of report.transactions) {
        const row = rows.find(r =>
            Number(txn.at) >= r.start &&
            Number(txn.at) <= r.end
        );

        if (!row) continue;

        if (txn.kind === "credit") {
            row.credit += Number(txn.amount);
        } else if (txn.kind === "payment") {
            row.collections += Number(txn.amount);
        }
    }

    let running = 0;

    for (const row of rows) {
        running += row.credit - row.collections;
        row.balance = running;
    }

    return { mode, rows };
}

function barChart(rows) {
    const width = Math.max(600, rows.length * 38);
    const height = 280;
    const left = 70;
    const top = 20;
    const bottom = 220;
    const plotWidth = width - left - 20;

    const max = Math.max(
        1,
        ...rows.flatMap(r => [r.credit, r.collections])
    );

    const step = plotWidth / Math.max(1, rows.length);
    const barWidth = Math.min(24, step * 0.32);

    let content = "";

    for (let i = 0; i <= 4; i++) {
        const y = bottom - i * 50;

        content += `
            <line x1="${left}" y1="${y}"
                x2="${width - 20}" y2="${y}"
                stroke="#334155" stroke-width="1"/>

            <text x="${left - 8}" y="${y + 4}"
                text-anchor="end" fill="#94a3b8"
                font-size="10">
                ${money(Math.round(max * i / 4))}
            </text>
        `;
    }

    rows.forEach((r, i) => {
        const x = left + step * i + step / 2;
        const creditH = r.credit / max * 200;
        const receivedH = r.collections / max * 200;

        content += `
            <rect x="${x - barWidth - 2}"
                y="${bottom - creditH}"
                width="${barWidth}"
                height="${creditH}"
                rx="3" fill="#a78bfa">
                <title>
                    ${escape(r.label)}:
                    Credit ${money(r.credit)}
                </title>
            </rect>

            <rect x="${x + 2}"
                y="${bottom - receivedH}"
                width="${barWidth}"
                height="${receivedH}"
                rx="3" fill="#2dd4bf">
                <title>
                    ${escape(r.label)}:
                    Collections ${money(r.collections)}
                </title>
            </rect>
        `;

        if (
            rows.length <= 15 ||
            i % Math.ceil(rows.length / 15) === 0
        ) {
            content += `
                <text x="${x}" y="245"
                    text-anchor="middle"
                    fill="#94a3b8" font-size="10">
                    ${escape(r.label)}
                </text>
            `;
        }
    });

    return `
        <div class="bc-scroll">
            <svg viewBox="0 0 ${width} ${height}"
                style="min-width:${width}px"
                role="img"
                aria-label="Credit and collection bar chart">
                ${content}
            </svg>
        </div>
    `;
}

function lineChart(rows) {
    const width = Math.max(600, rows.length * 38);
    const height = 270;

    const left = 70;
    const right = width - 25;
    const top = 25;
    const bottom = 215;

    const values = rows.map(r => r.balance);
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    const span = Math.max(1, max - min);

    const x = i => left +
        i * (right - left) / Math.max(1, rows.length - 1);

    const y = v => bottom -
        (v - min) / span * (bottom - top);

    const points = rows.map((r, i) =>
        `${x(i)},${y(r.balance)}`
    ).join(" ");

    let grid = "";

    for (let i = 0; i <= 4; i++) {
        const value = min + span * i / 4;
        const yy = y(value);

        grid += `
            <line x1="${left}" y1="${yy}"
                x2="${right}" y2="${yy}"
                stroke="#334155"/>

            <text x="${left - 8}" y="${yy + 4}"
                text-anchor="end"
                fill="#94a3b8" font-size="10">
                ${money(Math.round(value))}
            </text>
        `;
    }

    return `
        <div class="bc-scroll">
            <svg viewBox="0 0 ${width} ${height}"
                style="min-width:${width}px"
                role="img"
                aria-label="Cumulative net credit movement">

                ${grid}

                <polyline points="${points}"
                    fill="none"
                    stroke="#2dd4bf"
                    stroke-width="3"
                    stroke-linejoin="round"/>

                ${rows.map((r, i) => `
                    <circle cx="${x(i)}"
                        cy="${y(r.balance)}"
                        r="4" fill="#5eead4">
                        <title>
                            ${escape(r.label)}:
                            ${money(r.balance)}
                        </title>
                    </circle>

                    ${
                        rows.length <= 15 ||
                        i % Math.ceil(rows.length / 15) === 0
                        ? `<text x="${x(i)}" y="240"
                            text-anchor="middle"
                            fill="#94a3b8" font-size="10">
                            ${escape(r.label)}
                           </text>`
                        : ""
                    }
                `).join("")}
            </svg>
        </div>
    `;
}

function donut(report) {
    const total = report.credit + report.collections;

    const creditShare = total
        ? report.credit / total * 100
        : 0;

    const collectionShare = total
        ? report.collections / total * 100
        : 0;

    return `
        <div class="bc-donut-layout">
            <div class="bc-donut"
                style="background:${
                    total
                    ? `conic-gradient(
                        #a78bfa 0% ${creditShare}%,
                        #2dd4bf ${creditShare}% 100%
                       )`
                    : "#334155"
                }">
                <div class="bc-donut-center">
                    <strong>${money(total)}</strong>
                    <small>Total activity</small>
                </div>
            </div>

            <div class="bc-donut-legend">
                <p>
                    <span class="bc-purple">●</span>
                    Credit given
                    <strong>${money(report.credit)}</strong>
                    <small>${creditShare.toFixed(1)}%</small>
                </p>

                <p>
                    <span class="bc-green">●</span>
                    Collections
                    <strong>${money(report.collections)}</strong>
                    <small>${collectionShare.toFixed(1)}%</small>
                </p>
            </div>
        </div>
    `;
}

function customerChart(report) {
    const customers = report.topCustomers.slice(0, 10);

    if (!customers.length) {
        return "<p>No outstanding customer balances.</p>";
    }

    const max = Math.max(
        1,
        ...customers.map(c => c.balance)
    );

    return customers.map(c => `
        <div class="bc-customer">
            <div class="bc-customer-label">
                <span>${escape(c.name)}</span>
                <strong>${money(c.balance)}</strong>
            </div>

            <div class="bc-track">
                <div class="bc-fill"
                    style="width:${c.balance / max * 100}%">
                </div>
            </div>
        </div>
    `).join("");
}

function intelligentInsights(report, trend) {
    const insights = [...report.insights];

    const busiest = [...trend.rows]
        .sort((a, b) =>
            (b.credit + b.collections) -
            (a.credit + a.collections)
        )[0];

    if (
        busiest &&
        busiest.credit + busiest.collections > 0
    ) {
        insights.push(
            "Highest transaction activity: " +
            busiest.label + ", with " +
            money(busiest.credit + busiest.collections) +
            " in recorded credit and collections."
        );
    }

    if (report.credit > 0) {
        insights.push(
            "Collections equal " +
            report.ratio +
            "% of credit given during the selected period. " +
            "This may include collections of older balances."
        );
    }

    const repeated = new Map();

    for (const t of report.transactions) {
        const signature = [
            t.customerId,
            t.kind,
            t.amount,
            key(new Date(Number(t.at)))
        ].join("|");

        repeated.set(
            signature,
            (repeated.get(signature) || 0) + 1
        );
    }

    const possibleDuplicates = [...repeated.values()]
        .reduce((sum, count) =>
            sum + Math.max(0, count - 1), 0
        );

    if (possibleDuplicates) {
        insights.push(
            possibleDuplicates +
            " repeated same-day transaction(s) detected. " +
            "Review them to confirm they are separate entries. " +
            "No records have been removed."
        );
    }

    return insights.map(i =>
        `<div class="bc-insight">${escape(i)}</div>`
    ).join("");
}

export function renderAdvancedCharts(report) {
    const trend = buildTrend(report);

    return `
        <section class="bc-dashboard">

            <article class="bc-card">
                <div class="bc-heading">
                    <h3>Credit and collection trends</h3>
                    <span>${trend.mode.toUpperCase()}</span>
                </div>

                <div class="bc-legend">
                    <span class="bc-purple">● Credit given</span>
                    <span class="bc-green">● Collections</span>
                </div>

                ${barChart(trend.rows)}
            </article>

            <div class="bc-grid">
                <article class="bc-card">
                    <h3>Transaction distribution</h3>
                    ${donut(report)}
                </article>

                <article class="bc-card">
                    <h3>Customer collection priorities</h3>
                    ${customerChart(report)}
                </article>
            </div>

            <article class="bc-card">
                <h3>Cumulative net credit movement</h3>
                <p class="bc-muted">
                    Credit minus collections within this period.
                </p>
                ${lineChart(trend.rows)}
            </article>

            <article class="bc-card">
                <div class="bc-heading">
                    <h3>Intelligent business insights</h3>
                    <span>LOCAL ANALYSIS</span>
                </div>

                ${intelligentInsights(report, trend)}
            </article>

        </section>
    `;
}
