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
    assert b"Paisa Lens" in r_home.data
    assert b"hero3DCanvas" in r_home.data
    assert b"heroBgCanvas" in r_home.data

    r_dash = client.get("/dashboard")
    assert r_dash.status_code == 200
    assert b"Analyze your bank statement" in r_dash.data


def test_single_amount_drcr_and_varied_dates_pdf(tmp_path):
    from reportlab.lib.pagesizes import A4
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle
    from reportlab.lib import colors
    from backend.pdf_parser import parse_bank_statement_pdf

    pdf_path = str(tmp_path / "single_amount_drcr.pdf")
    doc = SimpleDocTemplate(pdf_path, pagesize=A4)
    rows = [
        ["Txn Date", "Particulars", "Ref No", "Transaction Amount", "Dr/Cr", "Closing Balance"],
        ["15-Nov-26", "UPI/DR/SWIGGY/Lunch", "UTR101", "450.00", "Dr", "49,550.00"],
        ["1 Nov, 2026", "NEFT CR-SALARY", "NEFT202", "85,000.00", "Cr", "1,34,550.00"],
        ["18/11/2026 14:22:10", "UPI/DR/UBER/Cab", "UTR303", "320.00", "Dr", "1,34,230.00"],
    ]
    tbl = Table(rows)
    tbl.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.black)]))
    doc.build([tbl])

    parsed = parse_bank_statement_pdf(pdf_path)
    txns = parsed["transactions"]
    assert len(txns) == 3
    assert txns[0]["txn_date"] == "2026-11-15"
    assert txns[0]["debit"] == 450.0 and txns[0]["credit"] == 0.0
    assert txns[1]["txn_date"] == "2026-11-01"
    assert txns[1]["credit"] == 85000.0 and txns[1]["debit"] == 0.0
    assert txns[2]["txn_date"] == "2026-11-18"
    assert txns[2]["debit"] == 320.0


def test_borderless_multiline_text_pdf(tmp_path):
    import pymupdf
    from backend.pdf_parser import parse_bank_statement_pdf

    pdf_path = str(tmp_path / "borderless_multiline.pdf")
    doc = pymupdf.open()
    page = doc.new_page()
    lines = [
        "ACCOUNT STATEMENT",
        "02-Nov-26 UPI/DR/ZOMATO/Dinner",
        "Order #998123 640.00 Dr 49,360.00",
        "05-Nov-26 NEFT CR-FREELANCE PAYOUT 25,000.00 Cr 74,360.00",
    ]
    page.insert_text((40, 60), "\n".join(lines), fontsize=10)
    doc.save(pdf_path)
    doc.close()

    parsed = parse_bank_statement_pdf(pdf_path)
    txns = parsed["transactions"]
    assert len(txns) == 2
    assert txns[0]["txn_date"] == "2026-11-02"
    assert txns[0]["debit"] == 640.0
    assert "ZOMATO" in txns[0]["description"]
    assert txns[1]["txn_date"] == "2026-11-05"
    assert txns[1]["credit"] == 25000.0


def test_encrypted_pdf_error_and_unlock(tmp_path):
    import pymupdf
    from backend.pdf_parser import parse_bank_statement_pdf

    src_path = generate_pdf(str(tmp_path / "plain.pdf"))
    enc_path = str(tmp_path / "locked.pdf")
    doc = pymupdf.open(src_path)
    doc.save(
        enc_path,
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="secret123",
        owner_pw="owner123",
    )
    doc.close()

    with pytest.raises(ValueError, match="password-protected"):
        parse_bank_statement_pdf(enc_path)

    unlocked = parse_bank_statement_pdf(enc_path, password="secret123")
    assert unlocked["transaction_count"] == len(TRANSACTIONS)


def test_scanned_image_pdf_gemini_vision_fallback(tmp_path, monkeypatch):
    import pymupdf
    from types import SimpleNamespace
    import backend.pdf_parser as parser_mod

    # Create a truly image-only PDF (no selectable text)
    img_pdf = str(tmp_path / "scanned.pdf")
    doc = pymupdf.open()
    page = doc.new_page()
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 200, 100), False)
    pix.set_rect(pix.irect, (245, 245, 245))
    page.insert_image(pymupdf.Rect(20, 20, 220, 120), pixmap=pix)
    doc.save(img_pdf)
    doc.close()

    # 1. Without GEMINI_API_KEY, gives clear scanned PDF error
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(ValueError, match="scanned or image-only PDF"):
        parser_mod.parse_bank_statement_pdf(img_pdf)

    # 2. With mocked Gemini Vision response, extracts transactions cleanly
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    class FakeModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(
                text='{"opening_balance": 10000, "closing_balance": 9450, "transactions": [{"txn_date": "2026-11-10", "description": "UPI/SWIGGY", "reference_no": "UTR55", "debit": 550.0, "credit": 0.0, "balance": 9450.0}]}'
            )

    monkeypatch.setattr(
        parser_mod.genai,
        "Client",
        lambda api_key=None: SimpleNamespace(models=FakeModels()),
    )

    parsed = parser_mod.parse_bank_statement_pdf(img_pdf)
    assert parsed["transaction_count"] == 1
    assert parsed["transactions"][0]["txn_date"] == "2026-11-10"
    assert parsed["transactions"][0]["debit"] == 550.0
    assert parsed["transactions"][0]["category"] == "Food & Dining"
