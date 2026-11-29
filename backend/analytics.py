"""Pandas-powered financial analytics, anomaly detection, and recurring detection."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import pandas as pd

from backend.categorizer import CATEGORIES
from backend.db import build_transaction_where_clause, get_connection

ANOMALY_DISCLAIMER = (
    "This is a statistical anomaly alert, not a fraud-detection guarantee."
)


def _load_filtered_df(
    statement_id: int,
    filters: dict[str, Any] | None = None,
    db_path: str | None = None,
) -> pd.DataFrame:
    f = filters or {}
    where_sql, params = build_transaction_where_clause(
        statement_id=statement_id,
        start_date=f.get("start_date"),
        end_date=f.get("end_date"),
        category=f.get("category"),
        txn_type=f.get("txn_type"),
        search=f.get("search"),
    )
    query = f"""
        SELECT id, statement_id, txn_date, description, normalized_merchant,
               reference_no, debit, credit, balance, txn_type, flow_class,
               category, is_category_manual
        FROM transactions
        WHERE {where_sql}
        ORDER BY txn_date ASC, id ASC
    """
    with get_connection(db_path) as conn:
        rows = conn.execute(query, params).fetchall()

    if not rows:
        return pd.DataFrame(
            columns=[
                "id",
                "statement_id",
                "txn_date",
                "description",
                "normalized_merchant",
                "reference_no",
                "debit",
                "credit",
                "balance",
                "txn_type",
                "flow_class",
                "category",
                "is_category_manual",
            ]
        )
    df = pd.DataFrame([dict(r) for r in rows])
    df["debit"] = pd.to_numeric(df["debit"], errors="coerce").fillna(0.0)
    df["credit"] = pd.to_numeric(df["credit"], errors="coerce").fillna(0.0)
    df["dt"] = pd.to_datetime(df["txn_date"], format="%Y-%m-%d", errors="coerce")
    return df


def _compute_anomalies(expenses_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Detect statistical spending outliers using category-level mean/median/std/IQR."""
    if expenses_df.empty or len(expenses_df) < 4:
        return []

    global_q1 = float(expenses_df["debit"].quantile(0.25))
    global_q3 = float(expenses_df["debit"].quantile(0.75))
    global_iqr = global_q3 - global_q1
    global_fence = global_q3 + 1.5 * global_iqr
    global_mean = float(expenses_df["debit"].mean())
    global_std = float(expenses_df["debit"].std(ddof=0)) or 1.0

    anomalies: list[dict[str, Any]] = []
    for cat, group in expenses_df.groupby("category"):
        if len(group) >= 3:
            mean = float(group["debit"].mean())
            median = float(group["debit"].median())
            std = float(group["debit"].std(ddof=0))
            q1 = float(group["debit"].quantile(0.25))
            q3 = float(group["debit"].quantile(0.75))
            iqr = q3 - q1
            iqr_fence = q3 + 1.5 * iqr
            use_global = False
        else:
            mean = global_mean
            median = float(expenses_df["debit"].median())
            std = global_std
            iqr_fence = global_fence
            use_global = True

        for _, row in group.iterrows():
            amt = float(row["debit"])
            if amt < 1000.0:
                continue
            z_score = ((amt - mean) / std) if std > 0 else 0.0
            is_iqr_outlier = amt > iqr_fence and amt > median * 2.0
            is_z_outlier = z_score >= 2.0 and amt > mean * 1.6

            if is_z_outlier or is_iqr_outlier:
                scope_label = "overall spending" if use_global else f"{cat}"
                anomalies.append(
                    {
                        "id": int(row["id"]),
                        "txn_date": row["txn_date"],
                        "description": row["description"],
                        "merchant": row["normalized_merchant"],
                        "category": cat,
                        "amount": round(amt, 2),
                        "category_mean": round(mean, 2),
                        "category_median": round(median, 2),
                        "z_score": round(z_score, 2),
                        "reason": (
                            f"₹{amt:,.2f} is {z_score:.1f}σ above {scope_label} "
                            f"mean (₹{mean:,.2f}, median ₹{median:,.2f})."
                        ),
                        "disclaimer": ANOMALY_DISCLAIMER,
                    }
                )

    anomalies.sort(key=lambda x: x["amount"], reverse=True)
    return anomalies[:10]


def _compute_recurring(expenses_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Identify recurring subscriptions, EMIs, rent, and utility bills."""
    if expenses_df.empty:
        return []

    recurring: list[dict[str, Any]] = []
    for merchant, group in expenses_df.groupby("normalized_merchant"):
        if len(group) < 2:
            continue
        sorted_g = group.sort_values("dt")
        dates = sorted_g["dt"].dropna().tolist()
        amounts = sorted_g["debit"].tolist()
        if len(dates) < 2:
            continue

        min_amt, max_amt = min(amounts), max(amounts)
        if min_amt <= 0 or (max_amt / min_amt) > 1.20:
            continue

        intervals = [(dates[i] - dates[i - 1]).days for i in range(1, len(dates))]
        avg_interval = sum(intervals) / len(intervals)
        days_of_month = [d.day for d in dates]
        dom_spread = max(days_of_month) - min(days_of_month)

        frequency: str | None = None
        if 24 <= avg_interval <= 36 or dom_spread <= 4:
            frequency = "Monthly"
        elif 5 <= avg_interval <= 9:
            frequency = "Weekly"

        if not frequency:
            continue

        last_dt = dates[-1]
        step_days = 30 if frequency == "Monthly" else 7
        next_dt = last_dt + timedelta(days=step_days)
        avg_amt = round(sum(amounts) / len(amounts), 2)

        recurring.append(
            {
                "merchant": merchant,
                "category": sorted_g["category"].iloc[-1],
                "avg_amount": avg_amt,
                "frequency": frequency,
                "occurrences": len(sorted_g),
                "last_date": last_dt.strftime("%Y-%m-%d"),
                "next_expected_date": next_dt.strftime("%Y-%m-%d"),
            }
        )

    recurring.sort(key=lambda x: x["avg_amount"], reverse=True)
    return recurring


def compute_dashboard_analytics(
    statement_id: int,
    filters: dict[str, Any] | None = None,
    db_path: str | None = None,
) -> dict[str, Any]:
    """Compute complete dashboard KPIs, charts, rankings, anomalies, and behavior."""
    df = _load_filtered_df(statement_id, filters, db_path)

    if df.empty:
        return {
            "kpis": {
                "total_income": 0.0,
                "total_expenses": 0.0,
                "total_transfers": 0.0,
                "net_cash_flow": 0.0,
                "total_transactions": 0,
                "average_transaction_value": 0.0,
                "highest_transaction": None,
                "largest_spending_category": None,
            },
            "categories": [],
            "monthly": [],
            "daily": [],
            "weekly": [],
            "debit_vs_credit": [],
            "merchants": {"most_frequent": [], "highest_spending": []},
            "top_insights": {
                "highest_spending_days": [],
                "largest_transactions": [],
                "top_categories": [],
            },
            "anomalies": [],
            "recurring": [],
            "behavior": {
                "mom_deltas": [],
                "top3_concentration_pct": 0.0,
                "weekend_spend": 0.0,
                "weekday_spend": 0.0,
            },
        }

    income_df = df[(df["txn_type"] == "credit") & (df["flow_class"] == "income")]
    expenses_df = df[(df["txn_type"] == "debit") & (df["flow_class"] == "expense")]
    transfers_df = df[df["flow_class"] == "transfer"]

    total_income = round(float(income_df["credit"].sum()), 2)
    total_expenses = round(float(expenses_df["debit"].sum()), 2)
    total_transfers = round(
        float(transfers_df["debit"].sum() + transfers_df["credit"].sum()), 2
    )
    net_cash_flow = round(total_income - total_expenses, 2)
    total_transactions = int(len(df))

    # Fallback to all debits if filter is e.g. only transfers
    spend_df = expenses_df if not expenses_df.empty else df[df["txn_type"] == "debit"]
    avg_txn = round(float(spend_df["debit"].mean()), 2) if not spend_df.empty else 0.0

    highest_txn = None
    if not spend_df.empty:
        top_row = spend_df.loc[spend_df["debit"].idxmax()]
        highest_txn = {
            "amount": round(float(top_row["debit"]), 2),
            "merchant": top_row["normalized_merchant"],
            "description": top_row["description"],
            "txn_date": top_row["txn_date"],
            "category": top_row["category"],
        }

    # Category breakdown
    categories_list: list[dict[str, Any]] = []
    if not spend_df.empty and total_expenses > 0:
        cat_grp = (
            spend_df.groupby("category")["debit"]
            .agg(["sum", "count"])
            .reset_index()
            .sort_values("sum", ascending=False)
        )
        cat_total = float(cat_grp["sum"].sum()) or 1.0
        for _, r in cat_grp.iterrows():
            amt = round(float(r["sum"]), 2)
            categories_list.append(
                {
                    "category": r["category"],
                    "amount": amt,
                    "count": int(r["count"]),
                    "percentage": round((amt / cat_total) * 100.0, 1),
                }
            )

    largest_cat = (
        {
            "category": categories_list[0]["category"],
            "amount": categories_list[0]["amount"],
            "percentage": categories_list[0]["percentage"],
        }
        if categories_list
        else None
    )

    # Monthly spending & Debit vs Credit
    df["month_key"] = df["dt"].dt.strftime("%Y-%m")
    df["month_label"] = df["dt"].dt.strftime("%b %Y")
    all_months = (
        df[["month_key", "month_label"]]
        .drop_duplicates()
        .sort_values("month_key")
        .to_dict("records")
    )

    monthly_list: list[dict[str, Any]] = []
    debit_vs_credit_list: list[dict[str, Any]] = []
    for m in all_months:
        mk = m["month_key"]
        m_exp = round(float(expenses_df[expenses_df["dt"].dt.strftime("%Y-%m") == mk]["debit"].sum()), 2)
        m_inc = round(float(income_df[income_df["dt"].dt.strftime("%Y-%m") == mk]["credit"].sum()), 2)
        monthly_list.append({"month": mk, "label": m["month_label"], "expenses": m_exp})
        debit_vs_credit_list.append(
            {"month": mk, "label": m["month_label"], "income": m_inc, "expenses": m_exp}
        )

    # Daily & Weekly trends
    daily_list: list[dict[str, Any]] = []
    weekly_list: list[dict[str, Any]] = []
    if not spend_df.empty:
        d_grp = spend_df.groupby("txn_date")["debit"].sum().reset_index().sort_values("txn_date")
        daily_list = [
            {"date": r["txn_date"], "amount": round(float(r["debit"]), 2)}
            for _, r in d_grp.iterrows()
        ]
        spend_copy = spend_df.copy()
        spend_copy["week_start"] = (
            spend_copy["dt"] - pd.to_timedelta(spend_copy["dt"].dt.weekday, unit="D")
        ).dt.strftime("%Y-%m-%d")
        w_grp = spend_copy.groupby("week_start")["debit"].sum().reset_index().sort_values("week_start")
        weekly_list = [
            {"week_start": r["week_start"], "amount": round(float(r["debit"]), 2)}
            for _, r in w_grp.iterrows()
        ]

    # Merchant Analysis
    most_frequent: list[dict[str, Any]] = []
    highest_spending: list[dict[str, Any]] = []
    if not spend_df.empty:
        m_grp = (
            spend_df.groupby("normalized_merchant")
            .agg(total=("debit", "sum"), count=("id", "count"), category=("category", "last"))
            .reset_index()
        )
        for _, r in m_grp.sort_values(["count", "total"], ascending=[False, False]).head(8).iterrows():
            most_frequent.append(
                {
                    "merchant": r["normalized_merchant"],
                    "count": int(r["count"]),
                    "total": round(float(r["total"]), 2),
                    "category": r["category"],
                }
            )
        for _, r in m_grp.sort_values("total", ascending=False).head(8).iterrows():
            highest_spending.append(
                {
                    "merchant": r["normalized_merchant"],
                    "count": int(r["count"]),
                    "total": round(float(r["total"]), 2),
                    "category": r["category"],
                }
            )

    # Top Spending Insights
    highest_days = sorted(daily_list, key=lambda x: x["amount"], reverse=True)[:5]
    largest_txns = []
    if not spend_df.empty:
        for _, r in spend_df.sort_values("debit", ascending=False).head(5).iterrows():
            largest_txns.append(
                {
                    "id": int(r["id"]),
                    "txn_date": r["txn_date"],
                    "merchant": r["normalized_merchant"],
                    "description": r["description"],
                    "category": r["category"],
                    "amount": round(float(r["debit"]), 2),
                }
            )

    # Behavior: MoM category deltas + concentration + weekend vs weekday
    mom_deltas: list[dict[str, Any]] = []
    if len(all_months) >= 2 and not spend_df.empty:
        prev_m = all_months[-2]["month_key"]
        curr_m = all_months[-1]["month_key"]
        prev_cat = spend_df[spend_df["dt"].dt.strftime("%Y-%m") == prev_m].groupby("category")["debit"].sum()
        curr_cat = spend_df[spend_df["dt"].dt.strftime("%Y-%m") == curr_m].groupby("category")["debit"].sum()
        for cat in sorted(set(prev_cat.index) | set(curr_cat.index)):
            p_val = float(prev_cat.get(cat, 0.0))
            c_val = float(curr_cat.get(cat, 0.0))
            delta = round(c_val - p_val, 2)
            pct_change = round(((c_val - p_val) / p_val) * 100.0, 1) if p_val > 0 else (100.0 if c_val > 0 else 0.0)
            mom_deltas.append(
                {
                    "category": cat,
                    "previous_month": round(p_val, 2),
                    "current_month": round(c_val, 2),
                    "delta": delta,
                    "pct_change": pct_change,
                }
            )
        mom_deltas.sort(key=lambda x: abs(x["delta"]), reverse=True)

    top3_pct = round(sum(c["percentage"] for c in categories_list[:3]), 1)
    weekend_spend = 0.0
    weekday_spend = 0.0
    if not spend_df.empty:
        is_wknd = spend_df["dt"].dt.weekday >= 5
        weekend_spend = round(float(spend_df[is_wknd]["debit"].sum()), 2)
        weekday_spend = round(float(spend_df[~is_wknd]["debit"].sum()), 2)

    return {
        "kpis": {
            "total_income": total_income,
            "total_expenses": total_expenses,
            "total_transfers": total_transfers,
            "net_cash_flow": net_cash_flow,
            "total_transactions": total_transactions,
            "average_transaction_value": avg_txn,
            "highest_transaction": highest_txn,
            "largest_spending_category": largest_cat,
        },
        "categories": categories_list,
        "monthly": monthly_list,
        "daily": daily_list,
        "weekly": weekly_list,
        "debit_vs_credit": debit_vs_credit_list,
        "merchants": {
            "most_frequent": most_frequent,
            "highest_spending": highest_spending,
        },
        "top_insights": {
            "highest_spending_days": highest_days,
            "largest_transactions": largest_txns,
            "top_categories": categories_list[:3],
        },
        "anomalies": _compute_anomalies(spend_df),
        "recurring": _compute_recurring(spend_df),
        "behavior": {
            "mom_deltas": mom_deltas[:6],
            "top3_concentration_pct": top3_pct,
            "weekend_spend": weekend_spend,
            "weekday_spend": weekday_spend,
            "available_categories": CATEGORIES,
        },
    }
