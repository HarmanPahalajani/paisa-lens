"""SQLite database initialization and query helpers for PaisaLens."""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from typing import Any, Iterator

DEFAULT_DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "paisa_lens.db",
)


def get_db_path() -> str:
    """Return the configured SQLite database path."""
    return os.environ.get("PAISALENS_DB_PATH", DEFAULT_DB_PATH)


@contextmanager
def get_connection(db_path: str | None = None) -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection with foreign keys enabled and Row factory."""
    path = db_path or get_db_path()
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str | None = None) -> None:
    """Create tables and indexes if they do not already exist."""
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS statements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                uploaded_at TEXT NOT NULL,
                period_start TEXT,
                period_end TEXT,
                transaction_count INTEGER NOT NULL DEFAULT 0,
                opening_balance REAL,
                closing_balance REAL
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                statement_id INTEGER NOT NULL REFERENCES statements(id) ON DELETE CASCADE,
                txn_date TEXT NOT NULL,
                description TEXT NOT NULL,
                normalized_merchant TEXT NOT NULL,
                reference_no TEXT,
                debit REAL NOT NULL DEFAULT 0.0,
                credit REAL NOT NULL DEFAULT 0.0,
                balance REAL,
                txn_type TEXT NOT NULL CHECK(txn_type IN ('debit', 'credit')),
                flow_class TEXT NOT NULL CHECK(flow_class IN ('income', 'expense', 'transfer', 'refund')),
                category TEXT NOT NULL,
                is_category_manual INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS ai_insights_cache (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                statement_id INTEGER NOT NULL REFERENCES statements(id) ON DELETE CASCADE,
                filter_hash TEXT NOT NULL,
                source TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_txn_statement_date
                ON transactions(statement_id, txn_date);
            CREATE INDEX IF NOT EXISTS idx_txn_category
                ON transactions(category);
            CREATE INDEX IF NOT EXISTS idx_txn_merchant
                ON transactions(normalized_merchant);
            CREATE INDEX IF NOT EXISTS idx_insights_stmt_hash
                ON ai_insights_cache(statement_id, filter_hash);
            """
        )


def build_transaction_where_clause(
    statement_id: int,
    start_date: str | None = None,
    end_date: str | None = None,
    category: str | None = None,
    txn_type: str | None = None,
    search: str | None = None,
) -> tuple[str, list[Any]]:
    """Build parameterized WHERE clause for transaction queries."""
    clauses = ["statement_id = ?"]
    params: list[Any] = [statement_id]

    if start_date:
        clauses.append("txn_date >= ?")
        params.append(start_date)
    if end_date:
        clauses.append("txn_date <= ?")
        params.append(end_date)
    if category and category.lower() != "all":
        clauses.append("category = ?")
        params.append(category)
    if txn_type and txn_type.lower() in ("debit", "credit"):
        clauses.append("txn_type = ?")
        params.append(txn_type.lower())
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(description LIKE ? OR normalized_merchant LIKE ? OR COALESCE(reference_no, '') LIKE ?)")
        params.extend([like, like, like])

    return " AND ".join(clauses), params


def invalidate_insights_cache(statement_id: int, db_path: str | None = None) -> None:
    """Delete cached AI insights for a statement when its transactions change."""
    with get_connection(db_path) as conn:
        conn.execute("DELETE FROM ai_insights_cache WHERE statement_id = ?", (statement_id,))
