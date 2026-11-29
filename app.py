"""Flask application entrypoint and REST API routes for PaisaLens."""

from __future__ import annotations

import os
import tempfile
from datetime import datetime, timezone
from typing import Any

from dotenv import load_dotenv
from flask import Flask, Response, jsonify, render_template, request

from backend.ai_insights import generate_insights
from backend.analytics import compute_dashboard_analytics
from backend.categorizer import CATEGORIES
from backend.db import (
    build_transaction_where_clause,
    get_connection,
    init_db,
    invalidate_insights_cache,
)
from backend.pdf_parser import parse_bank_statement_pdf, validate_pdf_bytes
from backend.report_exporter import build_pdf_report

load_dotenv()


def _extract_filters(source: dict[str, Any]) -> dict[str, Any]:
    return {
        "start_date": (source.get("start_date") or "").strip() or None,
        "end_date": (source.get("end_date") or "").strip() or None,
        "category": (source.get("category") or "").strip() or None,
        "txn_type": (source.get("txn_type") or "").strip() or None,
        "search": (source.get("search") or "").strip() or None,
    }


def _get_statement_or_404(statement_id: int) -> dict[str, Any] | None:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM statements WHERE id = ?", (statement_id,)).fetchone()
    return dict(row) if row else None


def create_app(db_path: str | None = None) -> Flask:
    """Create and configure the Flask application."""
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024
    if db_path:
        os.environ["PAISALENS_DB_PATH"] = db_path

    init_db(db_path)

    sample_pdf_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "sample_data",
        "sample_bank_statement.pdf",
    )

    @app.get("/")
    def landing():
        return render_template("landing.html", sample_available=os.path.exists(sample_pdf_path))

    @app.get("/dashboard")
    def dashboard():
        return render_template("index.html", sample_available=os.path.exists(sample_pdf_path))

    @app.get("/api/health")
    def health():
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        return jsonify({
            "status": "ok",
            "gemini_configured": bool(api_key),
        })

    @app.post("/api/upload")
    def upload_statement():
        if "file" not in request.files:
            return jsonify({"error": "No PDF file provided in request."}), 400

        uploaded = request.files["file"]
        filename = uploaded.filename or ""
        password = (request.form.get("password") or "").strip() or None
        file_bytes = uploaded.read()

        try:
            validate_pdf_bytes(file_bytes, filename)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name

            parsed = parse_bank_statement_pdf(tmp_path, password=password)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 422
        except Exception:
            return jsonify({"error": "Failed to parse the uploaded PDF statement."}), 422
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

        now_iso = datetime.now(timezone.utc).isoformat()
        with get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO statements (
                    filename, uploaded_at, period_start, period_end,
                    transaction_count, opening_balance, closing_balance
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    os.path.basename(filename),
                    now_iso,
                    parsed["period_start"],
                    parsed["period_end"],
                    parsed["transaction_count"],
                    parsed["opening_balance"],
                    parsed["closing_balance"],
                ),
            )
            statement_id = cur.lastrowid

            conn.executemany(
                """
                INSERT INTO transactions (
                    statement_id, txn_date, description, normalized_merchant,
                    reference_no, debit, credit, balance, txn_type, flow_class,
                    category, is_category_manual
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        statement_id,
                        t["txn_date"],
                        t["description"],
                        t["normalized_merchant"],
                        t["reference_no"],
                        t["debit"],
                        t["credit"],
                        t["balance"],
                        t["txn_type"],
                        t["flow_class"],
                        t["category"],
                        t["is_category_manual"],
                    )
                    for t in parsed["transactions"]
                ],
            )
            stmt_row = conn.execute(
                "SELECT * FROM statements WHERE id = ?", (statement_id,)
            ).fetchone()

        return jsonify({
            "statement": dict(stmt_row),
            "summary": {
                "transaction_count": parsed["transaction_count"],
                "period_start": parsed["period_start"],
                "period_end": parsed["period_end"],
            },
        }), 201

    @app.post("/api/upload/sample")
    def upload_sample_statement():
        if not os.path.exists(sample_pdf_path):
            return jsonify({"error": "Sample statement PDF not found."}), 404

        with open(sample_pdf_path, "rb") as f:
            file_bytes = f.read()

        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name
            parsed = parse_bank_statement_pdf(tmp_path)
        except Exception:
            return jsonify({"error": "Failed to parse sample PDF statement."}), 422
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

        now_iso = datetime.now(timezone.utc).isoformat()
        with get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO statements (
                    filename, uploaded_at, period_start, period_end,
                    transaction_count, opening_balance, closing_balance
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "sample_bank_statement.pdf",
                    now_iso,
                    parsed["period_start"],
                    parsed["period_end"],
                    parsed["transaction_count"],
                    parsed["opening_balance"],
                    parsed["closing_balance"],
                ),
            )
            statement_id = cur.lastrowid
            conn.executemany(
                """
                INSERT INTO transactions (
                    statement_id, txn_date, description, normalized_merchant,
                    reference_no, debit, credit, balance, txn_type, flow_class,
                    category, is_category_manual
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        statement_id,
                        t["txn_date"],
                        t["description"],
                        t["normalized_merchant"],
                        t["reference_no"],
                        t["debit"],
                        t["credit"],
                        t["balance"],
                        t["txn_type"],
                        t["flow_class"],
                        t["category"],
                        t["is_category_manual"],
                    )
                    for t in parsed["transactions"]
                ],
            )
            stmt_row = conn.execute(
                "SELECT * FROM statements WHERE id = ?", (statement_id,)
            ).fetchone()

        return jsonify({
            "statement": dict(stmt_row),
            "summary": {
                "transaction_count": parsed["transaction_count"],
                "period_start": parsed["period_start"],
                "period_end": parsed["period_end"],
            },
        }), 201

    @app.get("/api/statements")
    def list_statements():
        with get_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM statements ORDER BY id DESC"
            ).fetchall()
        return jsonify({"statements": [dict(r) for r in rows]})

    @app.delete("/api/statements/<int:statement_id>")
    def delete_statement(statement_id: int):
        stmt = _get_statement_or_404(statement_id)
        if not stmt:
            return jsonify({"error": "Statement not found."}), 404
        with get_connection() as conn:
            conn.execute("DELETE FROM statements WHERE id = ?", (statement_id,))
        return jsonify({"deleted": True, "id": statement_id})

    @app.get("/api/dashboard")
    def get_dashboard():
        statement_id = request.args.get("statement_id", type=int)
        if not statement_id:
            return jsonify({"error": "statement_id is required."}), 400
        stmt = _get_statement_or_404(statement_id)
        if not stmt:
            return jsonify({"error": "Statement not found."}), 404

        filters = _extract_filters(request.args)
        analytics = compute_dashboard_analytics(statement_id, filters)
        return jsonify({
            "statement": stmt,
            **analytics,
        })

    @app.get("/api/transactions")
    def get_transactions():
        statement_id = request.args.get("statement_id", type=int)
        if not statement_id:
            return jsonify({"error": "statement_id is required."}), 400
        if not _get_statement_or_404(statement_id):
            return jsonify({"error": "Statement not found."}), 404

        filters = _extract_filters(request.args)
        where_sql, params = build_transaction_where_clause(statement_id=statement_id, **filters)

        sort_map = {
            "txn_date": "txn_date",
            "description": "description",
            "category": "category",
            "debit": "debit",
            "credit": "credit",
            "balance": "balance",
        }
        sort_by = sort_map.get(request.args.get("sort_by", "txn_date"), "txn_date")
        sort_dir = "ASC" if request.args.get("sort_dir", "desc").lower() == "asc" else "DESC"

        page = max(1, request.args.get("page", default=1, type=int))
        per_page = min(100, max(5, request.args.get("per_page", default=20, type=int)))
        offset = (page - 1) * per_page

        with get_connection() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) AS cnt FROM transactions WHERE {where_sql}", params
            ).fetchone()["cnt"]
            rows = conn.execute(
                f"""
                SELECT * FROM transactions
                WHERE {where_sql}
                ORDER BY {sort_by} {sort_dir}, id {sort_dir}
                LIMIT ? OFFSET ?
                """,
                [*params, per_page, offset],
            ).fetchall()

        pages = max(1, (total + per_page - 1) // per_page)
        return jsonify({
            "items": [dict(r) for r in rows],
            "total": total,
            "page": page,
            "per_page": per_page,
            "pages": pages,
            "categories": CATEGORIES,
        })

    @app.patch("/api/transactions/<int:txn_id>/category")
    def update_transaction_category(txn_id: int):
        payload = request.get_json(silent=True) or {}
        new_category = (payload.get("category") or "").strip()
        if new_category not in CATEGORIES:
            return jsonify({"error": f"Invalid category. Must be one of: {', '.join(CATEGORIES)}"}), 400

        with get_connection() as conn:
            existing = conn.execute(
                "SELECT * FROM transactions WHERE id = ?", (txn_id,)
            ).fetchone()
            if not existing:
                return jsonify({"error": "Transaction not found."}), 404

            conn.execute(
                "UPDATE transactions SET category = ?, is_category_manual = 1 WHERE id = ?",
                (new_category, txn_id),
            )
            updated = conn.execute(
                "SELECT * FROM transactions WHERE id = ?", (txn_id,)
            ).fetchone()
            statement_id = existing["statement_id"]

        # Refinement 2: invalidate ai_insights_cache so refreshed insights reflect updated categories
        invalidate_insights_cache(statement_id)
        return jsonify({"transaction": dict(updated)})

    @app.post("/api/insights")
    def post_insights():
        payload = request.get_json(silent=True) or {}
        statement_id = payload.get("statement_id")
        if not isinstance(statement_id, int):
            return jsonify({"error": "statement_id (integer) is required."}), 400
        if not _get_statement_or_404(statement_id):
            return jsonify({"error": "Statement not found."}), 404

        filters = _extract_filters(payload.get("filters") or {})
        force_refresh = bool(payload.get("force_refresh", False))
        analytics = compute_dashboard_analytics(statement_id, filters)
        result = generate_insights(statement_id, analytics, filters, force_refresh=force_refresh)
        return jsonify(result)

    @app.get("/api/export/pdf")
    def export_pdf():
        statement_id = request.args.get("statement_id", type=int)
        if not statement_id:
            return jsonify({"error": "statement_id is required."}), 400
        stmt = _get_statement_or_404(statement_id)
        if not stmt:
            return jsonify({"error": "Statement not found."}), 404

        filters = _extract_filters(request.args)
        analytics = compute_dashboard_analytics(statement_id, filters)
        insights_res = generate_insights(statement_id, analytics, filters, force_refresh=False)
        pdf_bytes = build_pdf_report(stmt, analytics, insights_res)

        date_tag = datetime.now().strftime("%Y-%m-%d")
        return Response(
            pdf_bytes,
            mimetype="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="PaisaLens_Report_{date_tag}.pdf"'
            },
        )

    @app.errorhandler(413)
    def file_too_large(_err):
        return jsonify({"error": "PDF file exceeds the 15 MB size limit."}), 413

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
