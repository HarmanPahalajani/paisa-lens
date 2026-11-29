"""Server-side PDF financial report generator using ReportLab."""

from __future__ import annotations

import io
from datetime import datetime
from typing import Any

from reportlab.graphics.charts.barcharts import HorizontalBarChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

INK = colors.HexColor("#141413")
MUTED = colors.HexColor("#5C5A55")
BORDER = colors.HexColor("#E5E2DC")
SURFACE = colors.HexColor("#F7F6F2")
EMERALD = colors.HexColor("#0D7A5F")
CORAL = colors.HexColor("#C93B3B")


def _fmt_inr(value: float) -> str:
    """Format number in Indian Rupee grouping (e.g. Rs. 1,24,500.00)."""
    sign = "-" if value < 0 else ""
    num = abs(float(value))
    whole, dec = f"{num:.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        parts = []
        while len(rest) > 2:
            parts.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.insert(0, rest)
        formatted_whole = ",".join(parts) + "," + last3
    else:
        formatted_whole = whole
    return f"{sign}INR {formatted_whole}.{dec}"


def _build_category_bar_drawing(categories: list[dict[str, Any]]) -> Drawing | None:
    """Create a crisp vector horizontal bar chart for top spending categories."""
    top = categories[:7]
    if not top:
        return None
    drawing = Drawing(480, 175)
    chart = HorizontalBarChart()
    chart.x = 125
    chart.y = 18
    chart.height = 140
    chart.width = 330
    chart.data = [[c["amount"] for c in reversed(top)]]
    chart.categoryAxis.categoryNames = [c["category"] for c in reversed(top)]
    chart.categoryAxis.labels.fontSize = 8
    chart.categoryAxis.labels.fillColor = INK
    chart.valueAxis.valueMin = 0
    chart.valueAxis.labels.fontSize = 8
    chart.valueAxis.labels.fillColor = MUTED
    chart.bars[0].fillColor = EMERALD
    chart.bars[0].strokeColor = EMERALD
    drawing.add(chart)
    return drawing


def build_pdf_report(
    statement: dict[str, Any],
    analytics: dict[str, Any],
    insights_result: dict[str, Any] | None = None,
) -> bytes:
    """Generate a formatted multi-section PDF report and return raw bytes."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="PaisaLens Financial Report",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "PLTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=INK,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "PLSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=MUTED,
        spaceAfter=14,
    )
    h2_style = ParagraphStyle(
        "PLH2",
        parent=styles["Heading2"],
        fontSize=12.5,
        textColor=INK,
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "PLBody",
        parent=styles["Normal"],
        fontSize=9,
        leading=13,
        textColor=INK,
    )
    note_style = ParagraphStyle(
        "PLNote",
        parent=styles["Normal"],
        fontSize=8.2,
        leading=11,
        textColor=CORAL,
    )

    story: list[Any] = []
    story.append(Paragraph("PaisaLens — Personal Financial Report", title_style))
    period = f"{statement.get('period_start', 'N/A')} to {statement.get('period_end', 'N/A')}"
    generated = datetime.now().strftime("%d %b %Y, %I:%M %p")
    story.append(
        Paragraph(
            f"Statement: {statement.get('filename', 'Statement')} &nbsp;|&nbsp; Period: {period} &nbsp;|&nbsp; Generated: {generated}",
            subtitle_style,
        )
    )

    # 1. KPI Summary Table
    kpis = analytics.get("kpis", {})
    largest_cat = kpis.get("largest_spending_category")
    largest_cat_str = (
        f"{largest_cat['category']} ({_fmt_inr(largest_cat['amount'])})"
        if largest_cat
        else "N/A"
    )
    kpi_rows = [
        ["Metric", "Value", "Metric", "Value"],
        [
            "Total Income",
            _fmt_inr(kpis.get("total_income", 0.0)),
            "Total Expenses",
            _fmt_inr(kpis.get("total_expenses", 0.0)),
        ],
        [
            "Net Cash Flow",
            _fmt_inr(kpis.get("net_cash_flow", 0.0)),
            "Total Transactions",
            str(kpis.get("total_transactions", 0)),
        ],
        [
            "Avg Expense",
            _fmt_inr(kpis.get("average_transaction_value", 0.0)),
            "Largest Category",
            largest_cat_str,
        ],
    ]
    kpi_table = Table(kpi_rows, colWidths=[34 * mm, 54 * mm, 36 * mm, 54 * mm])
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), SURFACE),
                ("TEXTCOLOR", (0, 0), (-1, 0), INK),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 10))

    # 2. Category Breakdown + Chart
    cats = analytics.get("categories", [])
    if cats:
        story.append(Paragraph("Category-Wise Expense Breakdown", h2_style))
        drawing = _build_category_bar_drawing(cats)
        if drawing:
            story.append(drawing)
            story.append(Spacer(1, 6))

        cat_rows = [["Category", "Transactions", "Amount", "Share (%)"]]
        for c in cats:
            cat_rows.append(
                [c["category"], str(c["count"]), _fmt_inr(c["amount"]), f"{c['percentage']}%"]
            )
        cat_table = Table(cat_rows, colWidths=[66 * mm, 32 * mm, 50 * mm, 30 * mm])
        cat_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), SURFACE),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(cat_table)

    # 3. Monthly Cash Flow
    monthly = analytics.get("debit_vs_credit", [])
    if monthly:
        story.append(Paragraph("Monthly Income vs. Expenses", h2_style))
        m_rows = [["Month", "Income", "Expenses", "Net"]]
        for m in monthly:
            net_m = m["income"] - m["expenses"]
            m_rows.append(
                [m["label"], _fmt_inr(m["income"]), _fmt_inr(m["expenses"]), _fmt_inr(net_m)]
            )
        m_table = Table(m_rows, colWidths=[45 * mm, 44 * mm, 44 * mm, 45 * mm])
        m_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), SURFACE),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(m_table)

    # 4. Anomalies
    anomalies = analytics.get("anomalies", [])
    story.append(Paragraph("Statistical Anomaly Alerts", h2_style))
    story.append(
        Paragraph(
            "Note: This is a statistical anomaly alert, not a fraud-detection guarantee.",
            note_style,
        )
    )
    story.append(Spacer(1, 4))
    if anomalies:
        a_rows = [["Date", "Merchant", "Category", "Amount", "Z-Score"]]
        for a in anomalies[:6]:
            a_rows.append(
                [
                    a["txn_date"],
                    a["merchant"][:28],
                    a["category"],
                    _fmt_inr(a["amount"]),
                    f"{a['z_score']:.1f}",
                ]
            )
        a_table = Table(a_rows, colWidths=[26 * mm, 52 * mm, 38 * mm, 40 * mm, 22 * mm])
        a_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), SURFACE),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(a_table)
    else:
        story.append(Paragraph("No significant statistical spending anomalies detected.", body_style))

    # 5. Recurring Expenses
    recurring = analytics.get("recurring", [])
    if recurring:
        story.append(Paragraph("Identified Recurring Expenses", h2_style))
        r_rows = [["Merchant", "Category", "Frequency", "Avg Amount", "Next Expected"]]
        for r in recurring[:8]:
            r_rows.append(
                [
                    r["merchant"][:28],
                    r["category"],
                    r["frequency"],
                    _fmt_inr(r["avg_amount"]),
                    r["next_expected_date"],
                ]
            )
        r_table = Table(r_rows, colWidths=[46 * mm, 38 * mm, 26 * mm, 38 * mm, 30 * mm])
        r_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), SURFACE),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ALIGN", (3, 1), (3, -1), "RIGHT"),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(r_table)

    # 6. AI / Statistical Insights
    if insights_result and insights_result.get("insights"):
        ins = insights_result["insights"]
        source_label = (
            "Google Gemini AI Insights"
            if insights_result.get("source") == "gemini"
            else "Statistical Summary (Fallback)"
        )
        story.append(Paragraph(source_label, h2_style))
        if ins.get("summary"):
            story.append(Paragraph(str(ins["summary"]), body_style))
            story.append(Spacer(1, 4))
        for section_key, section_title in [
            ("high_spend_areas", "High-Spend Areas"),
            ("reduction_opportunities", "Reduction Opportunities"),
            ("budgeting_suggestions", "Budgeting Suggestions"),
            ("saving_guidance", "Saving Guidance"),
        ]:
            items = ins.get(section_key) or []
            if items:
                story.append(Paragraph(f"<b>{section_title}:</b>", body_style))
                for item in items:
                    story.append(Paragraph(f"• {item}", body_style))
                story.append(Spacer(1, 3))

    doc.build(story)
    return buf.getvalue()
