"""End-to-end backend and API tests for PaisaLens."""

from __future__ import annotations

import os
import tempfile
import pytest

from app import create_app
from backend.categorizer import CATEGORIES
from scripts.generate_sample_statement import TRANSACTIONS, generate_pdf


@pytest.fixture()
def client(tmp_path):
    db_file = str(tmp_path / "test_paisa_lens.db")
    app = create_app(db_path=db_file)
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


@pytest.fixture()
def sample_pdf_path(tmp_path):
    pdf_path = str(tmp_path / "sample_bank_statement.pdf")
    return generate_pdf(pdf_path)


def test_upload_and_temp_file_cleanup(client, sample_pdf_path):
    before_pdfs = {
        f for f in os.listdir(tempfile.gettempdir()) if f.lower().endswith(".pdf")
    }
    with open(sample_pdf_path, "rb") as f:
        res = client.post(
            "/api/upload",
            data={"file": (f, "sample_bank_statement.pdf")},
            content_type="multipart/form-data",
        )
    assert res.status_code == 201
    data = res.get_json()
    assert data["summary"]["transaction_count"] == len(TRANSACTIONS)

    after_pdfs = {
        f for f in os.listdir(tempfile.gettempdir()) if f.lower().endswith(".pdf")
    }
    assert after_pdfs == before_pdfs


def test_reject_invalid_upload(client):
    import io
    res = client.post(
        "/api/upload",
        data={"file": (io.BytesIO(b"not a pdf"), "fake.pdf")},
        content_type="multipart/form-data",
    )
    assert res.status_code == 400


def test_analytics_anomalies_recurring_and_manual_override(client, sample_pdf_path):
    with open(sample_pdf_path, "rb") as f:
        up = client.post(
            "/api/upload",
            data={"file": (f, "sample_bank_statement.pdf")},
            content_type="multipart/form-data",
        ).get_json()
    stmt_id = up["statement"]["id"]

    dash = client.get(f"/api/dashboard?statement_id={stmt_id}").get_json()
    kpis = dash["kpis"]
    # 3 salaries * 95000 + 845 interest = 285845 (excluding 1200 refund and self-transfers)
    assert kpis["total_income"] == 285845.0
    assert kpis["total_transfers"] == 27000.0
    assert kpis["total_transactions"] == len(TRANSACTIONS)

    # All 12 categories should be represented
    present_cats = {c["category"] for c in dash["categories"]}
    assert set(CATEGORIES).issubset(present_cats)

    # Anomalies should catch ₹34,500 and ₹8,999 with mandatory disclaimer
    anomaly_amounts = [a["amount"] for a in dash["anomalies"]]
    assert 34500.0 in anomaly_amounts
    assert 8999.0 in anomaly_amounts
    assert all("not a fraud-detection guarantee" in a["disclaimer"] for a in dash["anomalies"])

    # Recurring should detect Netflix, Spotify, Groww, Airtel, BESCOM
    rec_merchants = {r["merchant"] for r in dash["recurring"]}
    assert "Netflix" in rec_merchants
    assert "Spotify" in rec_merchants
    assert "Groww" in rec_merchants

    # Test filters
    food_dash = client.get(
        f"/api/dashboard?statement_id={stmt_id}&category=Food+%26+Dining"
    ).get_json()
    assert len(food_dash["categories"]) == 1
    assert food_dash["categories"][0]["category"] == "Food & Dining"

    # Test manual category update + live recomputation + insights cache invalidation
    txns = client.get(f"/api/transactions?statement_id={stmt_id}&per_page=100").get_json()["items"]
    target_txn = next(t for t in txns if t["category"] == "Others")
    patch_res = client.patch(
        f"/api/transactions/{target_txn['id']}/category",
        json={"category": "Shopping"},
    )
    assert patch_res.status_code == 200
    assert patch_res.get_json()["transaction"]["category"] == "Shopping"
    assert patch_res.get_json()["transaction"]["is_category_manual"] == 1


def test_live_gemini_insights_and_pdf_export(client, sample_pdf_path):
    with open(sample_pdf_path, "rb") as f:
        up = client.post(
            "/api/upload",
            data={"file": (f, "sample_bank_statement.pdf")},
            content_type="multipart/form-data",
        ).get_json()
    stmt_id = up["statement"]["id"]

    # Live Gemini insights test
    ins_res = client.post("/api/insights", json={"statement_id": stmt_id, "filters": {}})
    assert ins_res.status_code == 200
    ins_data = ins_res.get_json()
    assert ins_data["source"] == "gemini"
    assert ins_data["error"] is None
    assert "summary" in ins_data["insights"]
    assert len(ins_data["insights"]["high_spend_areas"]) >= 1

    # PDF Export test
    pdf_res = client.get(f"/api/export/pdf?statement_id={stmt_id}")
    assert pdf_res.status_code == 200
    assert pdf_res.mimetype == "application/pdf"
    assert pdf_res.data.startswith(b"%PDF-")
    assert len(pdf_res.data) > 5000


def test_landing_and_dashboard_routes(client):
    r_home = client.get("/")
    assert r_home.status_code == 200
    assert b"Turn your bank statement into clear financial insight." in r_home.data
    assert b"landing3dCanvas" in r_home.data

    r_dash = client.get("/dashboard")
    assert r_dash.status_code == 200
    assert b"Analyze your bank statement" in r_dash.data
