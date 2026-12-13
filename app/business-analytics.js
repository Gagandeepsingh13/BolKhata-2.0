function dayStart(value) {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
}

function dateInput(value) {
    const d = new Date(value);

    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

export function getDateRange(period = "30", custom = {}) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);

    const start = new Date();
    start.setHours(0, 0, 0, 0);

    if (period === "custom") {
        if (!custom.from || !custom.to) {
            throw new Error("Select both dates.");
        }

        const from = new Date(custom.from + "T00:00:00");
        const to = new Date(custom.to + "T23:59:59.999");

        if (
            !Number.isFinite(from.getTime()) ||
            !Number.isFinite(to.getTime()) ||
            from > to
        ) {
            throw new Error("Invalid date range.");
        }

        return {
            start: from.getTime(),
            end: to.getTime(),
            from: custom.from,
            to: custom.to
        };
    }

    const days = {
        "7": 7,
        "30": 30,
        "90": 90,
        "180": 180,
        "365": 365
    }[period] || 30;

    start.setDate(start.getDate() - days + 1);

    return {
        start: start.getTime(),
        end: end.getTime(),
        from: dateInput(start),
        to: dateInput(end)
    };
}

export function calculateAnalytics(
    customers = [],
    transactions = [],
    range = getDateRange()
) {
    const valid = transactions.filter(t =>
        ["credit", "payment"].includes(t.kind) &&
        Number.isFinite(Number(t.at)) &&
        Number.isFinite(Number(t.amount)) &&
        Number(t.amount) > 0
    );

    const selected = valid.filter(t =>
        Number(t.at) >= range.start &&
        Number(t.at) <= range.end
    );

    let credit = 0;
    let collections = 0;
    let opening = 0;

    const monthly = new Map();
    const balances = new Map();

    for (const t of valid) {
        const amount = Number(t.amount);
        const signed = t.kind === "credit"
            ? amount
            : -amount;

        if (Number(t.at) < range.start) {
            opening += signed;
        }

        if (Number(t.at) <= range.end) {
            balances.set(
                t.customerId,
                (balances.get(t.customerId) || 0) + signed
            );
        }
    }

    for (const t of selected) {
        const amount = Number(t.amount);

        if (t.kind === "credit") {
            credit += amount;
        } else {
            collections += amount;
        }

        const d = new Date(Number(t.at));

        const key =
            d.getFullYear() + "-" +
            String(d.getMonth() + 1).padStart(2, "0");

        if (!monthly.has(key)) {
            monthly.set(key, {
                month: key,
                credit: 0,
                collections: 0
            });
        }

        const row = monthly.get(key);

        if (t.kind === "credit") {
            row.credit += amount;
        } else {
            row.collections += amount;
        }
    }

    const names = new Map(
        customers.map(c => [c.id, c.name])
    );

    const topCustomers = [...balances.entries()]
        .filter(([, balance]) => balance > 0)
        .map(([id, balance]) => ({
            id,
            name: names.get(id) || "Unknown customer",
            balance
        }))
        .sort((a, b) => b.balance - a.balance);

    const outstanding = topCustomers.reduce(
        (sum, c) => sum + c.balance,
        0
    );

    const advances = [...balances.values()]
        .reduce((sum, b) => sum + Math.max(0, -b), 0);

    const ratio = credit > 0
        ? Math.round(collections / credit * 100)
        : null;

    const insights = [];

    if (!selected.length) {
        insights.push(
            "No transactions recorded during this period."
        );
    } else if (credit > collections) {
        insights.push(
            "New credit exceeded collections during this period."
        );
    } else if (collections > credit) {
        insights.push(
            "Collections exceeded new credit during this period."
        );
    } else {
        insights.push(
            "Credit and collections were equal during this period."
        );
    }

    if (topCustomers.length) {
        const largest = topCustomers[0];

        const concentration = Math.round(
            largest.balance / outstanding * 100
        );

        insights.push(
            largest.name +
            " represents " +
            concentration +
            "% of outstanding customer receivables."
        );

        if (concentration >= 40) {
            insights.push(
                "Review collection priorities because receivables are concentrated."
            );
        }
    }

    return {
        range,
        credit,
        collections,
        opening,
        closingNet: opening + credit - collections,
        net: credit - collections,
        outstanding,
        advances,
        ratio,
        transactionCount: selected.length,
        activeCustomers: new Set(
            selected.map(t => t.customerId)
        ).size,
        monthly: [...monthly.values()]
            .sort((a, b) => a.month.localeCompare(b.month)),
        topCustomers,
        insights,
        transactions: selected
    };
}
