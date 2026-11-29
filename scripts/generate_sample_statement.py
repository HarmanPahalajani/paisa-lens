"""Generate a realistic 3-month Indian bank statement PDF for PaisaLens testing."""

from __future__ import annotations

import os
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

OUT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "sample_data",
    "sample_bank_statement.pdf",
)

# (date, description, ref_no, debit, credit)
TRANSACTIONS = [
    # August 2026
    ("01/08/2026", "NEFT CR-ACME TECH PVT LTD-SALARY AUG", "NEFT880101", 0.0, 95000.00),
    ("02/08/2026", "UPI/DR/SWIGGY/swiggy@okicici/Dinner", "UTR621401", 480.00, 0.0),
    ("03/08/2026", "UPI/DR/UBER INDIA/uber@okaxis/Office Cab", "UTR621402", 320.00, 0.0),
    ("04/08/2026", "UPI/DR/BLINKIT/blinkit@ybl/Groceries", "UTR621403", 860.00, 0.0),
    ("05/08/2026", "SI/NETFLIX COM/Monthly Subscription", "SI880501", 649.00, 0.0),
    ("06/08/2026", "UPI/DR/ZOMATO/zomato@icici/Lunch", "UTR621404", 390.00, 0.0),
    ("07/08/2026", "UPI/DR/AIRTEL BROADBAND/airtel@okhdfc", "UTR621405", 999.00, 0.0),
    ("08/08/2026", "UPI/DR/BESCOM ELECTRICITY BILL", "UTR621406", 1850.00, 0.0),
    ("10/08/2026", "ACH-MUTUALFUND-GROWW SIP INSTALLMENT", "ACH881001", 10000.00, 0.0),
    ("11/08/2026", "UPI/DR/APOLLO PHARMACY/Medicines", "UTR621407", 640.00, 0.0),
    ("12/08/2026", "SI/SPOTIFY INDIA/Monthly Plan", "SI881201", 119.00, 0.0),
    ("14/08/2026", "POS/HPCL PETROL PUMP/Fuel", "POS881401", 2100.00, 0.0),
    ("15/08/2026", "UPI/DR/BOOKMYSHOW/PVR Movie Tickets", "UTR621408", 780.00, 0.0),
    ("16/08/2026", "UPI/DR/STARBUCKS COFFEE/Latte", "UTR621409", 420.00, 0.0),
    ("18/08/2026", "ATM WDL/HDFC ATM MG ROAD/Cash", "ATM881801", 3000.00, 0.0),
    ("20/08/2026", "UPI/DR/AMAZON INDIA/Headphones", "UTR621410", 2499.00, 0.0),
    ("21/08/2026", "IMPS/SELF TRANSFER TO SAVINGS", "IMPS882101", 15000.00, 0.0),
    ("23/08/2026", "UPI/DR/SWIGGY/swiggy@okicici/Weekend", "UTR621411", 560.00, 0.0),
    ("25/08/2026", "UPI/DR/UDEMY/Python Course", "UTR621412", 499.00, 0.0),
    ("26/08/2026", "UPI/DR/OLA CABS/Airport Drop", "UTR621413", 680.00, 0.0),
    ("27/08/2026", "UPI/DR/IRCTC RAIL/Train Ticket", "UTR621414", 1450.00, 0.0),
    ("28/08/2026", "UPI/DR/MYNTRA/Apparel", "UTR621415", 1899.00, 0.0),
    ("30/08/2026", "UPI/DR/ZOMATO/zomato@icici/Dinner", "UTR621416", 510.00, 0.0),
    ("31/08/2026", "NEFT CR/LOCAL HARDWARE/Misc", "UTR621417", 450.00, 0.0),

    # September 2026
    ("01/09/2026", "NEFT CR-ACME TECH PVT LTD-SALARY SEP", "NEFT990101", 0.0, 95000.00),
    ("02/09/2026", "UPI/DR/SWIGGY/swiggy@okicici/Lunch", "UTR631401", 430.00, 0.0),
    ("03/09/2026", "UPI/DR/UBER INDIA/uber@okaxis/Ride", "UTR631402", 290.00, 0.0),
    ("05/09/2026", "SI/NETFLIX COM/Monthly Subscription", "SI990501", 649.00, 0.0),
    ("06/09/2026", "UPI/DR/FLIPKART/Electronics", "UTR631403", 1750.00, 0.0),
    ("07/09/2026", "UPI/DR/AIRTEL BROADBAND/airtel@okhdfc", "UTR631404", 999.00, 0.0),
    ("08/09/2026", "UPI/DR/BESCOM ELECTRICITY BILL", "UTR631405", 1920.00, 0.0),
    ("10/09/2026", "ACH-MUTUALFUND-GROWW SIP INSTALLMENT", "ACH991001", 10000.00, 0.0),
    ("11/09/2026", "UPI/DR/ZOMATO/zomato@icici/Dinner", "UTR631406", 620.00, 0.0),
    ("12/09/2026", "SI/SPOTIFY INDIA/Monthly Plan", "SI991201", 119.00, 0.0),
    ("14/09/2026", "UPI/DR/TATA 1MG/Health Checkup", "UTR631407", 1250.00, 0.0),
    ("15/09/2026", "UPI/DR/SWIGGY/swiggy@okicici/Team Party Spike", "UTR631408", 8999.00, 0.0),  # Anomaly 1
    ("16/09/2026", "POS/BPCL FUEL STATION/Petrol", "POS991601", 1950.00, 0.0),
    ("18/09/2026", "UPI/DR/ZERODHA/Equity Investment", "UTR631409", 5000.00, 0.0),
    ("20/09/2026", "UPI/DR/PVR CINEMAS/Weekend Movie", "UTR631410", 920.00, 0.0),
    ("21/09/2026", "UPI/DR/CROSSWORD BOOKS/Reading", "UTR631411", 740.00, 0.0),
    ("22/09/2026", "UPI/DR/INDIGO AIRLINES/Flight Booking", "UTR631412", 5400.00, 0.0),
    ("24/09/2026", "ATM WDL/ICICI ATM INDIRANAGAR/Cash", "ATM992401", 4000.00, 0.0),
    ("26/09/2026", "UPI/CR/AMAZON REFUND/Order Return", "UTR631413", 0.0, 1200.00),
    ("28/09/2026", "UPI/DR/JIO POSTPAID/Mobile Bill", "UTR631414", 599.00, 0.0),
    ("30/09/2026", "INT.PD-SAVINGS ACCOUNT INTEREST", "INT993001", 0.0, 845.00),

    # October 2026
    ("01/10/2026", "NEFT CR-ACME TECH PVT LTD-SALARY OCT", "NEFT100101", 0.0, 95000.00),
    ("02/10/2026", "UPI/DR/SWIGGY/swiggy@okicici/Breakfast", "UTR641401", 310.00, 0.0),
    ("04/10/2026", "UPI/DR/ZOMATO/zomato@icici/Dinner", "UTR641402", 540.00, 0.0),
    ("05/10/2026", "SI/NETFLIX COM/Monthly Subscription", "SI100501", 649.00, 0.0),
    ("06/10/2026", "UPI/DR/UBER INDIA/uber@okaxis/Cab", "UTR641403", 350.00, 0.0),
    ("07/10/2026", "UPI/DR/AIRTEL BROADBAND/airtel@okhdfc", "UTR641404", 999.00, 0.0),
    ("08/10/2026", "UPI/DR/BESCOM ELECTRICITY BILL", "UTR641405", 1780.00, 0.0),
    ("10/10/2026", "ACH-MUTUALFUND-GROWW SIP INSTALLMENT", "ACH101001", 10000.00, 0.0),
    ("12/10/2026", "SI/SPOTIFY INDIA/Monthly Plan", "SI101201", 119.00, 0.0),
    ("14/10/2026", "UPI/DR/AMAZON INDIA/Laptop Monitor Outlier", "UTR641406", 34500.00, 0.0),  # Anomaly 2
    ("15/10/2026", "UPI/DR/BLINKIT/blinkit@ybl/Daily Needs", "UTR641407", 920.00, 0.0),
    ("17/10/2026", "UPI/DR/PHARMEASY/Vitamins", "UTR641408", 810.00, 0.0),
    ("18/10/2026", "UPI/DR/BOOKMYSHOW/Concert Pass", "UTR641409", 1500.00, 0.0),
    ("20/10/2026", "UPI/DR/MAKEMYTRIP/Hotel Stay", "UTR641410", 4200.00, 0.0),
    ("21/10/2026", "IMPS/SELF TRANSFER TO SAVINGS", "IMPS102101", 12000.00, 0.0),
    ("23/10/2026", "POS/SHELL PETROL/Fuel", "POS102301", 1800.00, 0.0),
    ("25/10/2026", "UPI/DR/SWIGGY/swiggy@okicici/Dinner", "UTR641411", 460.00, 0.0),
    ("27/10/2026", "UPI/DR/COURSERA/Online Course", "UTR641412", 1600.00, 0.0),
    ("29/10/2026", "ATM WDL/SBI ATM KORAMANGALA/Cash", "ATM102901", 2500.00, 0.0),
    ("30/10/2026", "UPI/DR/LOCAL TAILOR/Misc", "UTR641413", 350.00, 0.0),
]


def generate_pdf(path: str = OUT_PATH) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    doc = SimpleDocTemplate(
        path,
        pagesize=A4,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    story = [
        Paragraph("<b>DEMO NATIONAL BANK — ACCOUNT STATEMENT</b>", styles["Heading2"]),
        Paragraph(
            "Account Holder: Demo Customer &nbsp;|&nbsp; Account No: XXXX-XXXX-4821 &nbsp;|&nbsp; Period: 01 Aug 2026 to 31 Oct 2026",
            styles["Normal"],
        ),
        Spacer(1, 8),
    ]

    balance = 45000.00
    rows = [["Date", "Description", "Ref No", "Debit (INR)", "Credit (INR)", "Balance (INR)"]]
    rows.append(["01/08/2026", "Opening Balance", "-", "-", "-", f"{balance:,.2f}"])

    for dt, desc, ref, debit, credit in TRANSACTIONS:
        balance = round(balance + credit - debit, 2)
        rows.append(
            [
                dt,
                desc,
                ref,
                f"{debit:,.2f}" if debit > 0 else "",
                f"{credit:,.2f}" if credit > 0 else "",
                f"{balance:,.2f}",
            ]
        )

    rows.append(["31/10/2026", "Closing Balance", "-", "-", "-", f"{balance:,.2f}"])

    table = Table(
        rows,
        colWidths=[23 * mm, 76 * mm, 24 * mm, 22 * mm, 22 * mm, 24 * mm],
        repeatRows=1,
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EAE7DF")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CCCCCC")),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(table)
    doc.build(story)
    return path


if __name__ == "__main__":
    out = generate_pdf()
    print(f"Generated sample statement PDF at: {out} ({len(TRANSACTIONS)} transactions)")
