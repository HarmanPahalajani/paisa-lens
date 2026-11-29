"""Gemini AI financial insights with privacy-minimized payload and honest fallback."""

from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Any

from google import genai
from google.genai import types

from backend.db import get_connection


def _build_filter_hash(filters: dict[str, Any] | None) -> str:
    canonical = json.dumps(filters or {}, sort_keys=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def _minimize_payload(analytics: dict[str, Any]) -> dict[str, Any]:
    """Strip all PII and raw narrations; retain only aggregated financial metrics."""
    kpis = analytics.get("kpis", {})
    return {
        "kpis": {
            "total_income_inr": kpis.get("total_income", 0.0),
            "total_expenses_inr": kpis.get("total_expenses", 0.0),
            "net_cash_flow_inr": kpis.get("net_cash_flow", 0.0),
            "total_transactions": kpis.get("total_transactions", 0),
            "average_expense_inr": kpis.get("average_transaction_value", 0.0),
            "largest_category": kpis.get("largest_spending_category"),
        },
        "category_breakdown": analytics.get("categories", []),
        "monthly_cash_flow": analytics.get("debit_vs_credit", []),
        "top_merchants": analytics.get("merchants", {}).get("highest_spending", [])[:5],
        "recurring_expenses": [
            {
                "merchant": r["merchant"],
                "category": r["category"],
                "avg_amount_inr": r["avg_amount"],
                "frequency": r["frequency"],
            }
            for r in analytics.get("recurring", [])[:8]
        ],
        "statistical_anomalies": [
            {
                "category": a["category"],
                "amount_inr": a["amount"],
                "category_mean_inr": a["category_mean"],
                "z_score": a["z_score"],
            }
            for a in analytics.get("anomalies", [])[:5]
        ],
        "behavior": analytics.get("behavior", {}),
    }


def _build_statistical_fallback(analytics: dict[str, Any]) -> dict[str, Any]:
    """Generate a deterministic statistical summary when Gemini is unavailable."""
    kpis = analytics.get("kpis", {})
    cats = analytics.get("categories", [])
    recurring = analytics.get("recurring", [])
    anomalies = analytics.get("anomalies", [])
    mom = analytics.get("behavior", {}).get("mom_deltas", [])

    income = kpis.get("total_income", 0.0)
    expenses = kpis.get("total_expenses", 0.0)
    net = kpis.get("net_cash_flow", 0.0)
    savings_rate = round((net / income) * 100.0, 1) if income > 0 else 0.0

    high_spend = [
        f"{c['category']} accounts for ₹{c['amount']:,.2f} ({c['percentage']}% of expenses)."
        for c in cats[:3]
    ] or ["No expense categories recorded in the current selection."]

    mom_obs = [
        f"{m['category']} changed by ₹{m['delta']:+,.2f} ({m['pct_change']:+.1f}%) vs. prior month."
        for m in mom[:3]
    ] or ["At least two months of data are needed for month-over-month comparisons."]

    reduction = []
    if cats:
        top = cats[0]
        reduction.append(
            f"Trimming {top['category']} by 15% would save approximately ₹{top['amount'] * 0.15:,.2f}."
        )
    if anomalies:
        reduction.append(
            f"Review {len(anomalies)} statistical outlier transaction(s), led by ₹{anomalies[0]['amount']:,.2f} in {anomalies[0]['category']}."
        )

    recurring_tips = (
        [
            f"{r['merchant']} ({r['frequency']}, ~₹{r['avg_amount']:,.2f}) — verify ongoing usage."
            for r in recurring[:4]
        ]
        if recurring
        else ["No recurring subscriptions or fixed bills detected in this period."]
    )

    return {
        "summary": (
            f"Recorded ₹{income:,.2f} in income and ₹{expenses:,.2f} in expenses, "
            f"resulting in a net cash flow of ₹{net:,.2f} ({savings_rate}% savings rate)."
        ),
        "high_spend_areas": high_spend,
        "mom_comparisons": mom_obs,
        "reduction_opportunities": reduction or ["Spending is evenly distributed across categories."],
        "budgeting_suggestions": [
            f"Cap top category ({cats[0]['category']}) below ₹{cats[0]['amount'] * 0.9:,.0f} next month."
            if cats
            else "Track weekly spending against a fixed monthly target."
        ],
        "saving_guidance": [
            f"Current net savings rate is {savings_rate}%. Aim for 20%+ by automating transfers after salary credit."
        ],
        "recurring_review_tips": recurring_tips,
    }


def generate_insights(
    statement_id: int,
    analytics: dict[str, Any],
    filters: dict[str, Any] | None = None,
    force_refresh: bool = False,
    db_path: str | None = None,
) -> dict[str, Any]:
    """Return cached or freshly generated Gemini AI insights, with honest fallback."""
    filter_hash = _build_filter_hash(filters)

    if not force_refresh:
        with get_connection(db_path) as conn:
            row = conn.execute(
                """
                SELECT source, payload_json, created_at
                FROM ai_insights_cache
                WHERE statement_id = ? AND filter_hash = ?
                ORDER BY id DESC LIMIT 1
                """,
                (statement_id, filter_hash),
            ).fetchone()
        if row:
            return {
                "source": row["source"],
                "error": None,
                "cached": True,
                "created_at": row["created_at"],
                "insights": json.loads(row["payload_json"]),
            }

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    minimized = _minimize_payload(analytics)

    if not api_key:
        fallback = _build_statistical_fallback(analytics)
        return {
            "source": "statistical_fallback",
            "error": "GEMINI_API_KEY is not configured. Showing deterministic statistical summary.",
            "cached": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "insights": fallback,
        }

    prompt = (
        "You are a personal finance analyst for an Indian user. Analyze the following "
        "minimized, anonymized financial summary (amounts in INR ₹) and return a JSON object "
        "with exact keys: summary (string), high_spend_areas (array of 2-3 concise strings), "
        "mom_comparisons (array of 2-3 concise strings), reduction_opportunities (array of 2-3 concise strings), "
        "budgeting_suggestions (array of 2-3 concise strings), saving_guidance (array of 2-3 concise strings), "
        "recurring_review_tips (array of 2-3 concise strings). Use Indian Rupee formatting (₹) and reference "
        "only numbers present in the data.\n\n"
        f"DATA:\n{json.dumps(minimized, ensure_ascii=False)}"
    )

    try:
        client = genai.Client(api_key=api_key)
        response = None
        last_exc: Exception | None = None
        for model_name in ("gemini-3.5-flash", "gemini-3.5-flash-lite"):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.3,
                    ),
                )
                break
            except Exception as model_exc:
                last_exc = model_exc
        if response is None:
            raise last_exc or RuntimeError("No Gemini model succeeded.")
        raw_text = (response.text or "").strip()
        parsed = json.loads(raw_text)
        required_keys = [
            "summary",
            "high_spend_areas",
            "mom_comparisons",
            "reduction_opportunities",
            "budgeting_suggestions",
            "saving_guidance",
            "recurring_review_tips",
        ]
        for k in required_keys:
            if k not in parsed:
                raise ValueError(f"Missing expected key '{k}' in Gemini response.")

        now_iso = datetime.now(timezone.utc).isoformat()
        with get_connection(db_path) as conn:
            conn.execute(
                "DELETE FROM ai_insights_cache WHERE statement_id = ? AND filter_hash = ?",
                (statement_id, filter_hash),
            )
            conn.execute(
                """
                INSERT INTO ai_insights_cache (statement_id, filter_hash, source, payload_json, created_at)
                VALUES (?, ?, 'gemini', ?, ?)
                """,
                (statement_id, filter_hash, json.dumps(parsed), now_iso),
            )

        return {
            "source": "gemini",
            "error": None,
            "cached": False,
            "created_at": now_iso,
            "insights": parsed,
        }
    except Exception as exc:
        # Never expose raw API keys or sensitive stack traces
        safe_msg = str(exc)
        if api_key and api_key in safe_msg:
            safe_msg = safe_msg.replace(api_key, "[REDACTED]")
        fallback = _build_statistical_fallback(analytics)
        return {
            "source": "statistical_fallback",
            "error": f"Gemini API unavailable ({safe_msg[:140]}). Showing deterministic statistical summary.",
            "cached": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "insights": fallback,
        }
