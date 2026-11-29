"""PDF bank statement validation and extraction via pdfplumber."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

import pdfplumber

from backend.categorizer import categorize_transaction, classify_flow, normalize_merchant

MAX_PDF_BYTES = 15 * 1024 * 1024

DATE_PATTERNS = [
    ("%d/%m/%Y", re.compile(r"^\d{2}/\d{2}/\d{4}$")),
    ("%d-%m-%Y", re.compile(r"^\d{2}-\d{2}-\d{4}$")),
    ("%d/%m/%y", re.compile(r"^\d{2}/\d{2}/\d{2}$")),
    ("%d-%m-%y", re.compile(r"^\d{2}-\d{2}-\d{2}$")),
    ("%Y-%m-%d", re.compile(r"^\d{4}-\d{2}-\d{2}$")),
    ("%d %b %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]{3}\s+\d{4}$")),
    ("%d-%b-%Y", re.compile(r"^\d{1,2}-[A-Za-z]{3}-\d{4}$")),
    ("%d %B %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]+\s+\d{4}$")),
]

INLINE_DATE_RE = re.compile(
    r"^(\d{2}[/-]\d{2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s-][A-Za-z]{3}[\s-]\d{4})\b"
)

NOISE_LINE_RE = re.compile(
    r"^(opening\s*balance|closing\s*balance|brought\s*forward|carried\s*forward|"
    r"total|statement\s*summary|page\s*\d+|generated\s*on|end\s*of\s*statement)",
    re.IGNORECASE,
)


def validate_pdf_bytes(file_bytes: bytes, filename: str) -> None:
    """Validate extension, non-empty size, max size, and PDF magic bytes."""
    if not filename or not filename.lower().endswith(".pdf"):
        raise ValueError("Invalid file type. Please upload a .pdf bank statement.")
    if not file_bytes:
        raise ValueError("Uploaded PDF file is empty.")
    if len(file_bytes) > MAX_PDF_BYTES:
        raise ValueError("PDF file exceeds the 15 MB size limit.")
    if not file_bytes.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature. The file does not appear to be a valid PDF.")


def parse_indian_date(raw: str | None) -> str | None:
    """Normalize common Indian bank statement date formats to ISO YYYY-MM-DD."""
    if not raw:
        return None
    cleaned = re.sub(r"\s+", " ", raw.strip())
    for fmt, pattern in DATE_PATTERNS:
        if pattern.match(cleaned):
            try:
                return datetime.strptime(cleaned, fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
    return None


def parse_amount(raw: str | None) -> float:
    """Sanitize currency strings (commas, ₹, INR, spaces) into float."""
    if raw is None:
        return 0.0
    text = str(raw).strip()
    if not text or text in ("-", "--", "NA", "N/A", "nil", "Nil"):
        return 0.0
    text = re.sub(r"[₹$,\s]|INR|Rs\.?|Dr\.?|Cr\.?", "", text, flags=re.IGNORECASE)
    if not text:
        return 0.0
    try:
        return round(abs(float(text)), 2)
    except ValueError:
        return 0.0


def _map_headers(header_row: list[str | None]) -> dict[str, int] | None:
    """Map table header cells to canonical field indices."""
    mapping: dict[str, int] = {}
    for idx, cell in enumerate(header_row):
        label = re.sub(r"\s+", " ", (cell or "").strip().lower())
        if not label:
            continue
        if "date" in label and "value" not in label and "date" not in mapping:
            mapping["date"] = idx
        elif "value" in label and "date" in label and "date" not in mapping:
            mapping["date"] = idx
        elif any(k in label for k in ("description", "narration", "particular", "remarks", "details")):
            mapping["description"] = idx
        elif any(k in label for k in ("ref", "chq", "cheque", "utr", "instrument")):
            mapping["reference_no"] = idx
        elif any(k in label for k in ("debit", "withdrawal", "dr")):
            mapping["debit"] = idx
        elif any(k in label for k in ("credit", "deposit", "cr")):
            mapping["credit"] = idx
        elif "balance" in label:
            mapping["balance"] = idx

    if "date" in mapping and "description" in mapping and ("debit" in mapping or "credit" in mapping):
        return mapping
    return None


def _clean_description(text: str) -> str:
    """Collapse multi-line whitespace and strip control characters."""
    return re.sub(r"\s+", " ", text or "").strip()


def _extract_from_tables(pdf: pdfplumber.PDF) -> tuple[list[dict[str, Any]], float | None, float | None]:
    """Extract transactions from tabular PDF pages, merging multi-line descriptions."""
    records: list[dict[str, Any]] = []
    opening_balance: float | None = None
    closing_balance: float | None = None
    active_map: dict[str, int] | None = None

    for page in pdf.pages:
        tables = page.extract_tables() or []
        for table in tables:
            for row in table:
                if not row or all(not (c or "").strip() for c in row):
                    continue

                header_guess = _map_headers(row)
                if header_guess:
                    active_map = header_guess
                    continue

                if not active_map:
                    continue

                def cell(key: str) -> str:
                    idx = active_map.get(key)
                    if idx is None or idx >= len(row):
                        return ""
                    return (row[idx] or "").strip()

                raw_date = cell("date")
                raw_desc = cell("description")
                raw_debit = cell("debit")
                raw_credit = cell("credit")
                raw_balance = cell("balance")
                raw_ref = cell("reference_no")

                joined_row = " ".join((c or "").strip() for c in row)
                if NOISE_LINE_RE.match(raw_desc) or NOISE_LINE_RE.match(joined_row):
                    bal_val = parse_amount(raw_balance) if raw_balance else 0.0
                    if "opening" in joined_row.lower() and bal_val > 0 and opening_balance is None:
                        opening_balance = bal_val
                    if "closing" in joined_row.lower() and bal_val > 0:
                        closing_balance = bal_val
                    continue

                iso_date = parse_indian_date(raw_date)
                if iso_date:
                    debit = parse_amount(raw_debit)
                    credit = parse_amount(raw_credit)
                    balance = parse_amount(raw_balance) if raw_balance else None
                    if debit == 0.0 and credit == 0.0:
                        continue
                    records.append(
                        {
                            "txn_date": iso_date,
                            "description": _clean_description(raw_desc),
                            "reference_no": _clean_description(raw_ref) or None,
                            "debit": debit,
                            "credit": credit,
                            "balance": balance,
                        }
                    )
                elif records and raw_desc and not raw_debit and not raw_credit:
                    # Continuation line of previous transaction narration
                    records[-1]["description"] = _clean_description(
                        f"{records[-1]['description']} {raw_desc}"
                    )

    return records, opening_balance, closing_balance


def _extract_from_text_fallback(pdf: pdfplumber.PDF) -> list[dict[str, Any]]:
    """Fallback line parser for text-based statements without explicit table borders."""
    records: list[dict[str, Any]] = []
    amount_token_re = re.compile(r"(?:\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2}")

    for page in pdf.pages:
        text = page.extract_text() or ""
        for line in text.splitlines():
            stripped = line.strip()
            if not stripped or NOISE_LINE_RE.match(stripped):
                continue
            date_match = INLINE_DATE_RE.match(stripped)
            if date_match:
                iso_date = parse_indian_date(date_match.group(1))
                rest = stripped[date_match.end():].strip()
                amounts = amount_token_re.findall(rest)
                if iso_date and len(amounts) >= 2:
                    # Assume last is balance, second-last is amount (check Dr/Cr hint)
                    balance = parse_amount(amounts[-1])
                    amt = parse_amount(amounts[-2])
                    first_amt_pos = rest.find(amounts[-2])
                    desc = _clean_description(rest[:first_amt_pos])
                    is_credit = bool(re.search(r"\b(cr|credit|salary|refund|deposit)\b", rest, re.I))
                    records.append(
                        {
                            "txn_date": iso_date,
                            "description": desc or "Bank Transaction",
                            "reference_no": None,
                            "debit": 0.0 if is_credit else amt,
                            "credit": amt if is_credit else 0.0,
                            "balance": balance,
                        }
                    )
            elif records and not amount_token_re.search(stripped):
                records[-1]["description"] = _clean_description(
                    f"{records[-1]['description']} {stripped}"
                )

    return records


def parse_bank_statement_pdf(file_path: str) -> dict[str, Any]:
    """Parse an Indian bank statement PDF into normalized, categorized transactions."""
    with pdfplumber.open(file_path) as pdf:
        if not pdf.pages:
            raise ValueError("PDF contains no readable pages.")

        records, opening_balance, closing_balance = _extract_from_tables(pdf)
        if not records:
            records = _extract_from_text_fallback(pdf)

    if not records:
        raise ValueError(
            "No extractable transactions found. Scanned or image-only PDFs are not supported."
        )

    enriched: list[dict[str, Any]] = []
    for rec in records:
        debit = rec["debit"]
        credit = rec["credit"]
        txn_type = "credit" if credit > 0 and debit == 0 else "debit"
        desc = rec["description"] or "Bank Transaction"
        merchant = normalize_merchant(desc)
        flow_class = classify_flow(desc, txn_type)
        category = categorize_transaction(desc, txn_type, merchant)

        enriched.append(
            {
                "txn_date": rec["txn_date"],
                "description": desc,
                "normalized_merchant": merchant,
                "reference_no": rec.get("reference_no"),
                "debit": debit,
                "credit": credit,
                "balance": rec.get("balance"),
                "txn_type": txn_type,
                "flow_class": flow_class,
                "category": category,
                "is_category_manual": 0,
            }
        )

    dates = [r["txn_date"] for r in enriched]
    if opening_balance is None and enriched[0]["balance"] is not None:
        first = enriched[0]
        opening_balance = round(first["balance"] + first["debit"] - first["credit"], 2)
    if closing_balance is None and enriched[-1]["balance"] is not None:
        closing_balance = enriched[-1]["balance"]

    return {
        "transactions": enriched,
        "period_start": min(dates),
        "period_end": max(dates),
        "transaction_count": len(enriched),
        "opening_balance": opening_balance,
        "closing_balance": closing_balance,
    }
