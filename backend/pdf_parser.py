"""Universal multi-tier PDF bank statement validation and extraction.

Tier 1: pdfplumber table extraction (bordered, then text-strategy borderless)
Tier 2: Text line parser (pdfplumber + PyMuPDF selectable text fallback)
Tier 3: PyMuPDF in-memory PNG rendering + Gemini Vision structured extraction
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime
from typing import Any

import pymupdf
import pdfplumber
from google import genai
from google.genai import types

from backend.categorizer import categorize_transaction, classify_flow, normalize_merchant

MAX_PDF_BYTES = 15 * 1024 * 1024

DATE_PATTERNS = [
    ("%d/%m/%Y", re.compile(r"^\d{1,2}/\d{1,2}/\d{4}$")),
    ("%d-%m-%Y", re.compile(r"^\d{1,2}-\d{1,2}-\d{4}$")),
    ("%d/%m/%y", re.compile(r"^\d{1,2}/\d{1,2}/\d{2}$")),
    ("%d-%m-%y", re.compile(r"^\d{1,2}-\d{1,2}-\d{2}$")),
    ("%Y-%m-%d", re.compile(r"^\d{4}-\d{1,2}-\d{1,2}$")),
    ("%Y/%m/%d", re.compile(r"^\d{4}/\d{1,2}/\d{1,2}$")),
    ("%d %b %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]{3}\s+\d{4}$")),
    ("%d-%b-%Y", re.compile(r"^\d{1,2}-[A-Za-z]{3}-\d{4}$")),
    ("%d/%b/%Y", re.compile(r"^\d{1,2}/[A-Za-z]{3}/\d{4}$")),
    ("%d %b %y", re.compile(r"^\d{1,2}\s+[A-Za-z]{3}\s+\d{2}$")),
    ("%d-%b-%y", re.compile(r"^\d{1,2}-[A-Za-z]{3}-\d{2}$")),
    ("%d/%b/%y", re.compile(r"^\d{1,2}/[A-Za-z]{3}/\d{2}$")),
    ("%d %B %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]+\s+\d{4}$")),
    ("%d-%B-%Y", re.compile(r"^\d{1,2}-[A-Za-z]+-\d{4}$")),
    ("%d %b, %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]{3},\s*\d{4}$")),
    ("%d %B, %Y", re.compile(r"^\d{1,2}\s+[A-Za-z]+,\s*\d{4}$")),
    ("%b %d, %Y", re.compile(r"^[A-Za-z]{3}\s+\d{1,2},\s*\d{4}$")),
]

INLINE_DATE_RE = re.compile(
    r"^("
    r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?"
    r"|\d{4}[/-]\d{1,2}[/-]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?"
    r"|\d{1,2}[\s/-][A-Za-z]{3,9}[\s/-]\d{2,4}"
    r"|\d{1,2}\s+[A-Za-z]{3,9},\s*\d{4}"
    r"|[A-Za-z]{3}\s+\d{1,2},\s*\d{4}"
    r")(?=\s|$)",
    re.IGNORECASE,
)

TIME_SUFFIX_RE = re.compile(r"\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$", re.IGNORECASE)

NOISE_LINE_RE = re.compile(
    r"^(opening\s*balance|closing\s*balance|balance\s*forward|brought\s*forward|carried\s*forward|"
    r"total|statement\s*summary|page\s*\d+|generated\s*on|end\s*of\s*statement|"
    r"reward\s*points\s*statement|scheme\s+opening\s+points)",
    re.IGNORECASE,
)

STOP_SECTION_RE = re.compile(
    r"^(reward\s*points\s*statement|important\s*information|end\s*of\s*statement)",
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
    """Normalize common Indian & international bank date formats to ISO YYYY-MM-DD."""
    if not raw:
        return None
    cleaned = re.sub(r"\s+", " ", raw.strip())
    cleaned = TIME_SUFFIX_RE.sub("", cleaned).strip()
    cleaned = re.sub(r",\s*", ", ", cleaned)
    for fmt, pattern in DATE_PATTERNS:
        if pattern.match(cleaned):
            try:
                return datetime.strptime(cleaned, fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
    return None


def parse_amount_with_sign(raw: str | None) -> tuple[float, str | None]:
    """Parse amount string into (abs_float, 'debit'|'credit'|None)."""
    if raw is None:
        return 0.0, None
    text = str(raw).strip()
    if not text or text in ("-", "--", "NA", "N/A", "nil", "Nil"):
        return 0.0, None

    hint: str | None = None
    if re.search(r"\bdr\.?$", text, re.I) or text.startswith("-") or (
        text.startswith("(") and text.endswith(")")
    ):
        hint = "debit"
    elif re.search(r"\bcr\.?$", text, re.I) or text.startswith("+"):
        hint = "credit"

    cleaned = re.sub(r"[₹$,\s()+\-]|INR|Rs\.?|Dr\.?|Cr\.?", "", text, flags=re.IGNORECASE)
    if not cleaned:
        return 0.0, hint
    try:
        return round(abs(float(cleaned)), 2), hint
    except ValueError:
        return 0.0, hint


def parse_amount(raw: str | None) -> float:
    """Sanitize currency strings (commas, ₹, INR, spaces) into float."""
    val, _ = parse_amount_with_sign(raw)
    return val


def _map_headers(header_row: list[str | None]) -> dict[str, int] | None:
    """Map table header cells to canonical field indices (supports Dr/Cr and single Amount)."""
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
        elif re.search(r"\b(dr\s*/\s*cr|cr\s*/\s*dr|type|txn\s*type|d/c)\b", label):
            mapping["dr_cr"] = idx
        elif any(k in label for k in ("debit", "withdrawal")) or re.fullmatch(r"dr\.?(?:\s*amt)?", label):
            mapping["debit"] = idx
        elif any(k in label for k in ("credit", "deposit")) or re.fullmatch(r"cr\.?(?:\s*amt)?", label):
            mapping["credit"] = idx
        elif any(k in label for k in ("amount", "txn amt", "amt")) and "balance" not in label:
            mapping["amount"] = idx
        elif "balance" in label:
            mapping["balance"] = idx

    has_money = "debit" in mapping or "credit" in mapping or "amount" in mapping
    if "date" in mapping and "description" in mapping and has_money:
        return mapping
    return None


def _clean_description(text: str) -> str:
    """Collapse multi-line whitespace and strip control characters."""
    return re.sub(r"\s+", " ", text or "").strip()


def _resolve_debit_credit(
    raw_debit: str,
    raw_credit: str,
    raw_amount: str,
    raw_drcr: str,
    desc: str,
) -> tuple[float, float]:
    """Resolve (debit, credit) from either separate columns or single Amount + Dr/Cr."""
    debit, d_hint = parse_amount_with_sign(raw_debit)
    credit, c_hint = parse_amount_with_sign(raw_credit)
    if debit > 0 or credit > 0:
        if d_hint == "credit" and debit > 0 and credit == 0:
            return 0.0, debit
        if c_hint == "debit" and credit > 0 and debit == 0:
            return credit, 0.0
        return debit, credit

    amt, a_hint = parse_amount_with_sign(raw_amount)
    if amt <= 0:
        return 0.0, 0.0

    flag = raw_drcr.strip().lower()
    if flag in ("cr", "cr.", "credit", "c", "deposit") or a_hint == "credit":
        return 0.0, amt
    if flag in ("dr", "dr.", "debit", "d", "withdrawal") or a_hint == "debit":
        return amt, 0.0

    # Infer from description if type column wasn't explicit
    if re.search(r"\b(cr|credit|salary|refund|deposit|interest\s*cr)\b", desc, re.I):
        return 0.0, amt
    return amt, 0.0


def _extract_from_tables(
    pdf: pdfplumber.PDF,
    table_settings: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], float | None, float | None]:
    """Extract transactions from tabular PDF pages, merging multi-line descriptions."""
    records: list[dict[str, Any]] = []
    opening_balance: float | None = None
    closing_balance: float | None = None
    active_map: dict[str, int] | None = None

    for page in pdf.pages:
        tables = (
            page.extract_tables(table_settings=table_settings)
            if table_settings
            else page.extract_tables()
        ) or []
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
                raw_amount = cell("amount")
                raw_drcr = cell("dr_cr")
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
                    debit, credit = _resolve_debit_credit(
                        raw_debit, raw_credit, raw_amount, raw_drcr, raw_desc
                    )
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
                elif records and raw_desc and not raw_debit and not raw_credit and not raw_amount:
                    records[-1]["description"] = _clean_description(
                        f"{records[-1]['description']} {raw_desc}"
                    )

    return records, opening_balance, closing_balance


def _extract_from_text_lines(lines: list[str]) -> tuple[list[dict[str, Any]], float | None]:
    """Parse raw text lines supporting grouped same-day txns, multi-line narrations, and running balance sign check."""
    records: list[dict[str, Any]] = []
    amount_token_re = re.compile(
        r"[+-]?\s*(?:₹|INR|Rs\.?)?\s*(?:\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2}(?:\s*(?:Dr|Cr)\.?)?",
        re.IGNORECASE,
    )
    pending_date: str | None = None
    pending_desc: str = ""
    last_date: str | None = None
    prev_balance: float | None = None
    opening_balance: float | None = None

    def _classify_by_balance_or_hint(
        amt: float,
        bal: float | None,
        hint: str | None,
        text_context: str,
    ) -> tuple[float, float]:
        nonlocal prev_balance
        if prev_balance is not None and bal is not None:
            if abs((prev_balance + amt) - bal) < 0.05:
                prev_balance = bal
                return 0.0, amt
            if abs((prev_balance - amt) - bal) < 0.05:
                prev_balance = bal
                return amt, 0.0
        if bal is not None:
            prev_balance = bal
        if hint == "credit" or (
            hint is None and re.search(r"\b(cr|credit|cradj|salary|refund|deposit|interest)\b", text_context, re.I)
        ):
            return 0.0, amt
        return amt, 0.0

    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if STOP_SECTION_RE.match(stripped):
            break

        # Handle BALANCE FORWARD / OPENING BALANCE lines (capture balance, skip as txn)
        if re.search(r"\b(balance\s*forward|opening\s*balance|brought\s*forward)\b", stripped, re.I):
            amts = amount_token_re.findall(stripped)
            if amts:
                bal_val = parse_amount(amts[-1])
                if opening_balance is None:
                    opening_balance = bal_val
                prev_balance = bal_val
            date_m = INLINE_DATE_RE.match(stripped)
            if date_m:
                last_date = parse_indian_date(date_m.group(1)) or last_date
            pending_date = None
            pending_desc = ""
            continue

        if NOISE_LINE_RE.match(stripped) or re.match(
            r"^(?:Value\s+)?Date\s+Description\b", stripped, re.I
        ):
            continue

        date_match = INLINE_DATE_RE.match(stripped)
        if date_match:
            iso_date = parse_indian_date(date_match.group(1))
            if iso_date:
                last_date = iso_date
            rest = stripped[date_match.end():].strip()
            # Strip optional second date (Value Date) at start of rest
            val_date_m = INLINE_DATE_RE.match(rest)
            if val_date_m:
                rest = rest[val_date_m.end():].strip()

            amounts = amount_token_re.findall(rest)
            if iso_date and len(amounts) >= 1:
                pending_date = None
                pending_desc = ""
                if len(amounts) >= 2:
                    balance = parse_amount(amounts[-1])
                    amt, hint = parse_amount_with_sign(amounts[-2])
                    first_amt_pos = rest.find(amounts[-2])
                else:
                    balance = None
                    amt, hint = parse_amount_with_sign(amounts[-1])
                    first_amt_pos = rest.find(amounts[-1])

                desc = _clean_description(rest[:first_amt_pos])
                debit, credit = _classify_by_balance_or_hint(amt, balance, hint, rest)
                if debit > 0 or credit > 0:
                    records.append(
                        {
                            "txn_date": iso_date,
                            "description": desc or "Bank Transaction",
                            "reference_no": None,
                            "debit": debit,
                            "credit": credit,
                            "balance": balance,
                        }
                    )
            elif iso_date:
                pending_date = iso_date
                pending_desc = rest
        elif pending_date:
            amounts = amount_token_re.findall(stripped)
            if amounts:
                if len(amounts) >= 2:
                    balance = parse_amount(amounts[-1])
                    amt, hint = parse_amount_with_sign(amounts[-2])
                    first_amt_pos = stripped.find(amounts[-2])
                else:
                    balance = None
                    amt, hint = parse_amount_with_sign(amounts[-1])
                    first_amt_pos = stripped.find(amounts[-1])

                full_desc = _clean_description(f"{pending_desc} {stripped[:first_amt_pos]}")
                debit, credit = _classify_by_balance_or_hint(amt, balance, hint, f"{full_desc} {stripped}")
                if debit > 0 or credit > 0:
                    records.append(
                        {
                            "txn_date": pending_date,
                            "description": full_desc or "Bank Transaction",
                            "reference_no": None,
                            "debit": debit,
                            "credit": credit,
                            "balance": balance,
                        }
                    )
                pending_date = None
                pending_desc = ""
            else:
                pending_desc = _clean_description(f"{pending_desc} {stripped}")
        else:
            # Same-day grouped transaction without repeated leading date (must have amount + balance)
            amounts = amount_token_re.findall(stripped)
            if last_date and len(amounts) >= 2:
                balance = parse_amount(amounts[-1])
                amt, hint = parse_amount_with_sign(amounts[-2])
                first_amt_pos = stripped.find(amounts[-2])
                desc = _clean_description(stripped[:first_amt_pos])
                debit, credit = _classify_by_balance_or_hint(amt, balance, hint, stripped)
                if desc and (debit > 0 or credit > 0):
                    records.append(
                        {
                            "txn_date": last_date,
                            "description": desc,
                            "reference_no": None,
                            "debit": debit,
                            "credit": credit,
                            "balance": balance,
                        }
                    )
                    continue
            if records and not amount_token_re.search(stripped):
                records[-1]["description"] = _clean_description(
                    f"{records[-1]['description']} {stripped}"
                )

    return records, opening_balance


def _extract_with_gemini_vision(
    doc: pymupdf.Document,
) -> tuple[list[dict[str, Any]], float | None, float | None]:
    """Render PDF pages in memory with PyMuPDF and extract transactions via Gemini Vision."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        has_text = any((page.get_text("text") or "").strip() for page in doc)
        if has_text:
            raise ValueError(
                "Could not recognize this PDF's statement layout, and GEMINI_API_KEY is not configured for AI layout extraction."
            )
        raise ValueError(
            "This appears to be a scanned or image-only PDF. Configure GEMINI_API_KEY to enable AI Vision extraction."
        )

    client = genai.Client(api_key=api_key)
    records: list[dict[str, Any]] = []
    opening_balance: float | None = None
    closing_balance: float | None = None

    batch_size = 3
    matrix = pymupdf.Matrix(150 / 72, 150 / 72)

    prompt = (
        "Extract every bank transaction from these bank statement page images. "
        "Return a JSON object with exact keys: "
        "opening_balance (number or null), closing_balance (number or null), and "
        "transactions (array of objects with txn_date in YYYY-MM-DD, description string, "
        "reference_no string or null, debit number >= 0, credit number >= 0, balance number or null). "
        "Ignore page headers, footers, and summary totals."
    )

    for start in range(0, len(doc), batch_size):
        parts: list[Any] = [prompt]
        for page_idx in range(start, min(start + batch_size, len(doc))):
            pix = doc[page_idx].get_pixmap(matrix=matrix, alpha=False)
            parts.append(types.Part.from_bytes(data=pix.tobytes("png"), mime_type="image/png"))

        response = None
        last_exc: Exception | None = None
        for model_name in ("gemini-3.5-flash", "gemini-3.5-flash-lite"):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=parts,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.1,
                    ),
                )
                break
            except Exception as exc:
                last_exc = exc

        if response is None:
            raise ValueError(
                f"AI Vision extraction failed ({str(last_exc)[:120]})."
            )

        parsed = json.loads((response.text or "{}").strip())
        if opening_balance is None and parsed.get("opening_balance") is not None:
            opening_balance = parse_amount(str(parsed["opening_balance"]))
        if parsed.get("closing_balance") is not None:
            closing_balance = parse_amount(str(parsed["closing_balance"]))

        for item in parsed.get("transactions") or []:
            iso_date = parse_indian_date(str(item.get("txn_date") or ""))
            if not iso_date:
                continue
            debit = parse_amount(str(item.get("debit") or 0))
            credit = parse_amount(str(item.get("credit") or 0))
            if debit == 0.0 and credit == 0.0:
                continue
            bal_raw = item.get("balance")
            balance = parse_amount(str(bal_raw)) if bal_raw is not None else None
            records.append(
                {
                    "txn_date": iso_date,
                    "description": _clean_description(str(item.get("description") or "Bank Transaction")),
                    "reference_no": _clean_description(str(item.get("reference_no") or "")) or None,
                    "debit": debit,
                    "credit": credit,
                    "balance": balance,
                }
            )

    return records, opening_balance, closing_balance


def parse_bank_statement_pdf(file_path: str, password: str | None = None) -> dict[str, Any]:
    """Parse any bank statement PDF into normalized, categorized transactions."""
    doc = pymupdf.open(file_path)
    try:
        if len(doc) == 0:
            raise ValueError("PDF contains no readable pages.")

        if doc.is_encrypted:
            if not doc.authenticate(password or ""):
                raise ValueError(
                    "This PDF is password-protected. Please provide the correct PDF password."
                )

        records: list[dict[str, Any]] = []
        opening_balance: float | None = None
        closing_balance: float | None = None

        with pdfplumber.open(file_path, password=password) as pdf:
            if not pdf.pages:
                raise ValueError("PDF contains no readable pages.")

            # Tier 1a: bordered table extraction
            records, opening_balance, closing_balance = _extract_from_tables(pdf)

            # Tier 1b: borderless text-strategy table extraction
            if not records:
                records, opening_balance, closing_balance = _extract_from_tables(
                    pdf,
                    table_settings={
                        "vertical_strategy": "text",
                        "horizontal_strategy": "text",
                        "snap_tolerance": 4,
                        "join_tolerance": 4,
                    },
                )

            # Tier 2a: pdfplumber text line fallback
            if not records:
                lines: list[str] = []
                for page in pdf.pages:
                    lines.extend((page.extract_text() or "").splitlines())
                records, opening_balance = _extract_from_text_lines(lines)

        # Tier 2b: PyMuPDF text extraction fallback
        if not records:
            fitz_lines: list[str] = []
            for page in doc:
                fitz_lines.extend((page.get_text("text") or "").splitlines())
            records, opening_balance = _extract_from_text_lines(fitz_lines)

        # Tier 3: PyMuPDF page render + Gemini Vision fallback for scanned/unrecognized PDFs
        if not records:
            records, opening_balance, closing_balance = _extract_with_gemini_vision(doc)
    finally:
        doc.close()

    if not records:
        raise ValueError(
            "No transactions could be extracted from this PDF. Please verify it is a valid bank statement."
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
