
import { currentBusinessReport } from "./business-ui.js";
import { getSession } from "../lib/auth/session.js";
import { requirePermission } from "../lib/auth/permissions.js";

let exporting = false;

function context() {
    requirePermission("reports.export");

    const session = getSession();

    if (!session) {
        throw new Error("Please sign in.");
    }

    const panel = document.getElementById(
        "bkBusinessAnalytics"
    );

    if (!panel || !panel.querySelector(".bc-dashboard")) {
        throw new Error(
            "Open the graphical Reports page first."
        );
    }

    return {
        session,
        panel,
        report: currentBusinessReport()
    };
}

function verifySession(session) {
    requirePermission("reports.export");

    if (getSession()?.id !== session.id) {
        throw new Error("Session expired. Please sign in again.");
    }
}

function filename(report, extension) {
    return `BolKhata_Analytics_${report.range.from}_to_${report.range.to}.${extension}`;
}

async function capture(element) {
    if (!window.html2canvas) {
        throw new Error("Chart capture library not loaded.");
    }

    const container = document.createElement("div");

    Object.assign(container.style, {
        position: "fixed",
        left: "-12000px",
        top: "0",
        width: "1100px",
        padding: "20px",
        background: "#101827",
        color: "#f1f5f9",
        pointerEvents: "none"
    });

    const clone = element.cloneNode(true);

    clone.style.width = "100%";
    clone.style.maxWidth = "none";
    clone.style.animation = "none";

    clone.querySelectorAll("*").forEach(node => {
        node.style.animation = "none";
        node.style.transition = "none";
    });

    clone.querySelectorAll(".bc-scroll").forEach(node => {
        node.style.overflow = "visible";

        const svg = node.querySelector("svg");

        if (svg) {
            svg.style.minWidth = "0";
            svg.style.width = "100%";
        }
    });

    container.appendChild(clone);
    document.body.appendChild(container);

    try {
        if (document.fonts?.ready) {
            await document.fonts.ready;
        }

        const canvas = await window.html2canvas(container, {
            scale: 1.5,
            backgroundColor: "#101827",
            logging: false,
            useCORS: false,
            allowTaint: false,
            windowWidth: 1400,
            windowHeight: Math.max(
                1000,
                container.scrollHeight + 100
            )
        });

        return {
            data: canvas.toDataURL("image/png"),
            width: canvas.width,
            height: canvas.height
        };
    } finally {
        container.remove();
    }
}

function getSections(panel) {
    const sections = [];

    const summary = panel.querySelector(".bi-grid");

    if (summary) {
        sections.push({
            title: "Executive financial summary",
            element: summary
        });
    }

    panel.querySelectorAll(".bc-card").forEach(card => {
        sections.push({
            title: card.querySelector("h3")?.textContent ||
                "Business analysis",
            element: card
        });
    });

    return sections;
}

function fitImage(image, maxWidth, maxHeight) {
    const scale = Math.min(
        maxWidth / image.width,
        maxHeight / image.height
    );

    return {
        w: image.width * scale,
        h: image.height * scale
    };
}

async function collectCharts(ctx) {
    const sections = getSections(ctx.panel);

    if (!sections.length) {
        throw new Error("No graphical analytics found.");
    }

    const images = [];

    for (const section of sections) {
        verifySession(ctx.session);

        images.push({
            title: section.title,
            image: await capture(section.element)
        });
    }

    verifySession(ctx.session);

    return images;
}

export async function exportGraphicalPDF(
            { returnFile = false } = {}
        ) {
    const ctx = context();

    if (!window.jspdf?.jsPDF) {
        throw new Error("PDF library not loaded.");
    }

    const charts = await collectCharts(ctx);

    const doc = new window.jspdf.jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4"
    });

    charts.forEach((chart, index) => {
        if (index > 0) {
            doc.addPage();
        }

        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, 297, 210, "F");

        doc.setTextColor(45, 212, 191);
        doc.setFontSize(10);

        doc.text(
            "BOLKHATA | BUSINESS FINANCIAL PASSPORT",
            12, 12
        );

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);

        doc.text(chart.title, 12, 24);

        doc.setFontSize(10);

        doc.text(
            `${ctx.report.range.from} to ${ctx.report.range.to}`,
            12, 32
        );

        const size = fitImage(
            chart.image,
            273,
            153
        );

        doc.addImage(
            chart.image.data,
            "PNG",
            (297 - size.w) / 2,
            38,
            size.w,
            size.h
        );

        doc.setTextColor(148, 163, 184);
        doc.setFontSize(8);

        doc.text(
            "Self-reported ledger data. Not audited financial statements.",
            12, 202
        );

        doc.text(
            `${index + 1} / ${charts.length}`,
            270, 202
        );
    });

    verifySession(ctx.session);

    if (returnFile) {
            return new File(
                [doc.output("blob")],
                filename(ctx.report, "pdf"),
                { type: "application/pdf" }
            );
        }

        doc.save(filename(ctx.report, "pdf"));
}

export async function exportGraphicalPPT() {
    const ctx = context();

    if (!window.PptxGenJS) {
        throw new Error("PowerPoint library not loaded.");
    }

    const charts = await collectCharts(ctx);

    const pptx = new window.PptxGenJS();

    pptx.layout = "LAYOUT_WIDE";
    pptx.author = "BolKhata";
    pptx.title = "Business Financial Passport";
    pptx.company = ctx.session.businessName || "My Business";

    const cover = pptx.addSlide();

    cover.background = { color: "0F172A" };

    cover.addText("BOLKHATA BUSINESS INTELLIGENCE", {
        x: 0.6, y: 0.6, w: 12, h: 0.4,
        color: "2DD4BF",
        fontSize: 13,
        bold: true
    });

    cover.addText(
        ctx.session.businessName || "My Business",
        {
            x: 0.6, y: 2, w: 12, h: 1,
            color: "FFFFFF",
            fontSize: 36,
            bold: true,
            fit: "shrink"
        }
    );

    cover.addText("Business Financial Passport", {
        x: 0.6, y: 3.2, w: 12, h: 0.6,
        color: "CBD5E1",
        fontSize: 25
    });

    cover.addText(
        `${ctx.report.range.from} to ${ctx.report.range.to}`,
        {
            x: 0.6, y: 4.1, w: 12, h: 0.5,
            color: "2DD4BF",
            fontSize: 18
        }
    );

    for (const chart of charts) {
        const slide = pptx.addSlide();

        slide.background = { color: "0F172A" };

        slide.addText(chart.title, {
            x: 0.5, y: 0.35,
            w: 12.3, h: 0.6,
            color: "FFFFFF",
            fontSize: 25,
            bold: true
        });

        slide.addText(
            `${ctx.report.range.from} to ${ctx.report.range.to}`,
            {
                x: 0.5, y: 1,
                w: 12, h: 0.3,
                color: "2DD4BF",
                fontSize: 12
            }
        );

        const size = fitImage(
            chart.image,
            12.2,
            5.3
        );

        slide.addImage({
            data: chart.image.data,
            x: (13.333 - size.w) / 2,
            y: 1.45,
            w: size.w,
            h: size.h
        });

        slide.addText(
            "Self-reported ledger data | Not audited accounts",
            {
                x: 0.5, y: 7,
                w: 12, h: 0.25,
                color: "94A3B8",
                fontSize: 9
            }
        );
    }

    verifySession(ctx.session);

    await pptx.writeFile({
        fileName: filename(ctx.report, "pptx")
    });
}

export async function runGraphicalExport(type) {
    if (exporting) {
        throw new Error("A report is already being generated.");
    }

    exporting = true;

    try {
        if (type === "pdf") {
            await exportGraphicalPDF();
        } else if (type === "pptx") {
            await exportGraphicalPPT();
        } else {
            throw new Error("Unsupported graphical export.");
        }
    } finally {
        exporting = false;
    }
}
