"""Expense categorization, merchant normalization, and flow classification."""

from __future__ import annotations

import re

CATEGORIES: list[str] = [
    "Food & Dining",
    "Shopping",
    "Transportation",
    "Utilities & Bills",
    "Entertainment",
    "Healthcare",
    "Education",
    "Travel",
    "Subscriptions",
    "Cash Withdrawals",
    "Investments",
    "Others",
]

# Ordered rules: more specific categories (e.g. Subscriptions, Investments, Cash Withdrawals)
# are evaluated before broader ones (e.g. Entertainment, Shopping).
CATEGORY_RULES: list[tuple[str, re.Pattern[str]]] = [
    (
        "Cash Withdrawals",
        re.compile(
            r"\b(atm|cash\s*wdl|cash\s*withdrawal|atm\s*wdl|atw|nwd)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Investments",
        re.compile(
            r"\b(sip|zerodha|groww|kuvera|coin|upstox|angel\s*one|mutual\s*fund|mf\s*purchase|"
            r"ppf|nps|epf|lic|icici\s*pru|hdfc\s*life|sbi\s*life|nps|fd\s*open|rd\s*installment|"
            r"clearing\s*corp|iccl|bse\s*star)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Subscriptions",
        re.compile(
            r"\b(netflix|spotify|youtube\s*premium|apple\s*(?:one|music|icloud)|"
            r"amazon\s*prime|hotstar|jiohotstar|disney\+|sonyliv|zee5|chatgpt|openai|"
            r"notion|google\s*one|microsoft\s*365|adobe|canva|linkedin\s*premium|"
            r"audible|kindle\s*unlimited|subscription|recurring)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Food & Dining",
        re.compile(
            r"\b(swiggy|zomato|eatsure|magicpin|starbucks|cafe|coffee|ccd|"
            r"restaurant|dining|biryani|pizza|domino|mcdonald|kfc|burger\s*king|"
            r"subway|haldiram|bikanervala|barbeque|bakery|sweet|chai|tea\s*post|"
            r"diner|kitchen|bistro|food)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Travel",
        re.compile(
            r"\b(irctc|makemytrip|mmt|goibibo|cleartrip|easemytrip|yatra|"
            r"indigo|air\s*india|vistara|akasa|spicejet|flight|airline|"
            r"oyo|hotel|resort|airbnb|hostel|redbus|abhibus|railways|ixigo)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Transportation",
        re.compile(
            r"\b(uber|ola|rapido|namma\s*yatri|blusmart|metro|dmrc|bmtc|best\s*bus|"
            r"petrol|diesel|fuel|hpcl|bpcl|indian\s*oil|iocl|bharat\s*petroleum|"
            r"shell|fastag|toll|parking|cab|auto|rickshaw)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Utilities & Bills",
        re.compile(
            r"\b(electricity|bescom|msedcl|mseb|tata\s*power|adani\s*elec|"
            r"torrent\s*power|bses|cesc|broadband|act\s*fibernet|airtel|jio|"
            r"vodafone|vi\s*postpaid|bsnl|recharge|mobile\s*bill|postpaid|"
            r"gas\s*bill|indane|hp\s*gas|bharat\s*gas|mahanagar\s*gas|igl|"
            r"water\s*bill|municipal|dth|tata\s*play|rent|maintenance|society)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Healthcare",
        re.compile(
            r"\b(apollo|pharmeasy|1mg|tata\s*1mg|netmeds|medplus|pharmacy|"
            r"chemist|medical|hospital|clinic|diagnostic|pathology|lal\s*path|"
            r"thyrocare|dental|optician|health|doctor|practo|medanta|fortis|max\s*health)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Education",
        re.compile(
            r"\b(udemy|coursera|edx|upgrad|unacademy|byju|physics\s*wallah|"
            r"college|university|school|tuition|exam\s*fee|books|bookstore|"
            r"crossword|sapna\s*book|stationery|certification|workshop)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Entertainment",
        re.compile(
            r"\b(bookmyshow|pvr|inox|cinepolis|cinema|movie|theatre|concert|"
            r"event|steam|playstation|xbox|nintendo|gaming|bowling|arcade|"
            r"amusement|wonderla|club)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Shopping",
        re.compile(
            r"\b(amazon|flipkart|myntra|ajio|nykaa|meesho|tatacliq|croma|"
            r"reliance\s*digital|vijay\s*sales|blinkit|zepto|instamart|bigbasket|"
            r"dmart|jiomart|spencer|westside|zudio|pantaloons|shoppers\s*stop|"
            r"decathlon|ikea|lenskart|uniqlo|zara|h&m|retail|store|mart|supermarket)\b",
            re.IGNORECASE,
        ),
    ),
]

TRANSFER_PATTERN = re.compile(
    r"\b(self\s*transfer|own\s*account|to\s*self|from\s*self|"
    r"internal\s*transfer|sweep\s*(?:in|out)|credit\s*card\s*bill|cc\s*payment|"
    r"transfer\s*to\s*savings|linked\s*account)\b",
    re.IGNORECASE,
)

REFUND_PATTERN = re.compile(
    r"\b(refund|reversal|rev[-/]|cashback|chargeback|return\s*credit)\b",
    re.IGNORECASE,
)

INCOME_PATTERN = re.compile(
    r"\b(salary|payroll|stipend|interest\s*cr|int\.?\s*pd|dividend|"
    r"freelance|consulting|reimbursement|bonus|payout)\b",
    re.IGNORECASE,
)

KNOWN_MERCHANTS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bswiggy\b", re.I), "Swiggy"),
    (re.compile(r"\bzomato\b", re.I), "Zomato"),
    (re.compile(r"\bamazon\s*prime\b", re.I), "Amazon Prime"),
    (re.compile(r"\bamazon\b", re.I), "Amazon"),
    (re.compile(r"\bflipkart\b", re.I), "Flipkart"),
    (re.compile(r"\bmyntra\b", re.I), "Myntra"),
    (re.compile(r"\bajio\b", re.I), "Ajio"),
    (re.compile(r"\bnykaa\b", re.I), "Nykaa"),
    (re.compile(r"\bblinkit\b", re.I), "Blinkit"),
    (re.compile(r"\bzepto\b", re.I), "Zepto"),
    (re.compile(r"\bbigbasket\b", re.I), "BigBasket"),
    (re.compile(r"\bdmart\b", re.I), "DMart"),
    (re.compile(r"\buber\b", re.I), "Uber"),
    (re.compile(r"\bola\b", re.I), "Ola"),
    (re.compile(r"\brapido\b", re.I), "Rapido"),
    (re.compile(r"\bnetflix\b", re.I), "Netflix"),
    (re.compile(r"\bspotify\b", re.I), "Spotify"),
    (re.compile(r"\byoutube\s*premium\b", re.I), "YouTube Premium"),
    (re.compile(r"\bchatgpt|openai\b", re.I), "OpenAI ChatGPT"),
    (re.compile(r"\bbookmyshow\b", re.I), "BookMyShow"),
    (re.compile(r"\bpvr\b", re.I), "PVR Cinemas"),
    (re.compile(r"\binox\b", re.I), "INOX"),
    (re.compile(r"\birctc\b", re.I), "IRCTC"),
    (re.compile(r"\bmakemytrip|mmt\b", re.I), "MakeMyTrip"),
    (re.compile(r"\bindigo\b", re.I), "IndiGo"),
    (re.compile(r"\bairtel\b", re.I), "Airtel"),
    (re.compile(r"\bjio\b", re.I), "Jio"),
    (re.compile(r"\bbescom\b", re.I), "BESCOM"),
    (re.compile(r"\btata\s*power\b", re.I), "Tata Power"),
    (re.compile(r"\bapollo\b", re.I), "Apollo Pharmacy"),
    (re.compile(r"\b1mg|tata\s*1mg\b", re.I), "Tata 1mg"),
    (re.compile(r"\bpharmeasy\b", re.I), "PharmEasy"),
    (re.compile(r"\bzerodha\b", re.I), "Zerodha"),
    (re.compile(r"\bgroww\b", re.I), "Groww"),
    (re.compile(r"\bstarbucks\b", re.I), "Starbucks"),
    (re.compile(r"\budemy\b", re.I), "Udemy"),
    (re.compile(r"\bcoursera\b", re.I), "Coursera"),
    (re.compile(r"\batm\b|\bcash\s*wdl\b", re.I), "ATM Withdrawal"),
]


def normalize_merchant(description: str) -> str:
    """Extract a clean, human-readable merchant/payee name from bank narration."""
    for pattern, canonical in KNOWN_MERCHANTS:
        if pattern.search(description):
            return canonical

    cleaned = description.strip()
    # Strip common Indian bank transfer prefixes and UPI/VPA tokens
    cleaned = re.sub(
        r"^(?:UPI|IMPS|NEFT|RTGS|POS|ATM|ACH|NACH|ECS|BIL|MMT|VIN)[/\-\s]+",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"^(?:DR|CR)[/\-\s]+", "", cleaned, flags=re.IGNORECASE)
    # Remove email/VPA handles like merchant@okicici
    cleaned = re.sub(r"\S+@\S+", " ", cleaned)
    # Remove long reference numbers (6+ digits) and masked card numbers
    cleaned = re.sub(r"\b\d{6,}\b", " ", cleaned)
    cleaned = re.sub(r"\b\d{4}[Xx*]{4,}\d{2,4}\b", " ", cleaned)
    # Split on slashes/pipes/double-hyphens and pick first meaningful segment
    parts = [p.strip() for p in re.split(r"[/|]+|\s+-\s+", cleaned) if p.strip()]
    candidate = parts[0] if parts else cleaned
    # Remove stray punctuation and collapse whitespace
    candidate = re.sub(r"[^A-Za-z0-9\s&'.-]", " ", candidate)
    candidate = re.sub(r"\s+", " ", candidate).strip(" -.")

    if not candidate or len(candidate) < 2:
        return "General Merchant"

    words = candidate.split()[:4]
    return " ".join(w.capitalize() if w.isupper() or w.islower() else w for w in words)


def classify_flow(description: str, txn_type: str) -> str:
    """Distinguish actual income/expense from internal transfers and refunds."""
    if TRANSFER_PATTERN.search(description):
        return "transfer"
    if txn_type == "credit":
        if REFUND_PATTERN.search(description):
            return "refund"
        return "income"
    return "expense"


def categorize_transaction(
    description: str,
    txn_type: str,
    normalized_merchant: str = "",
) -> str:
    """Assign one of the 12 exact categories to a transaction."""
    text = f"{description} {normalized_merchant}".strip()
    if txn_type == "credit":
        # Credits still get a meaningful category if they are refunds/cashback or others
        for category, pattern in CATEGORY_RULES:
            if pattern.search(text):
                return category
        return "Others"

    for category, pattern in CATEGORY_RULES:
        if pattern.search(text):
            return category
    return "Others"
