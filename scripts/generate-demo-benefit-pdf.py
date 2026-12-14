"""Generate the demo-only benefit summary without opening any benchmark files."""
from pathlib import Path


def text(x, y, value, size=11, *, bold=False, color="0.10 0.19 0.24"):
    escaped = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    font = "F2" if bold else "F1"
    return f"BT /{font} {size} Tf {color} rg {x} {y} Td ({escaped}) Tj ET"


def panel(x, y, width, height, color):
    return f"{color} rg {x} {y} {width} {height} re f"


commands = [
    panel(0, 656, 612, 136, "0.05 0.23 0.28"),
    text(42, 750, "Cedar Dental Benefits", 14, bold=True, color="1 1 1"),
    text(42, 715, "Dental benefit summary", 27, bold=True, color="1 1 1"),
    text(42, 681, "Member coverage overview  |  Issued December 10, 2026", 11, color="0.83 0.94 0.94"),
    text(42, 632, "MEMBER AND PLAN", 11, bold=True),
]
details = (
    "Carrier: Cedar Dental Benefits",
    "Plan name: Cedar Harbor PPO",
    "Plan type: PPO",
    "Member name: Maya Bennett",
    "Member ID: DEMO-CEDAR-MB-001",
    "Group number: DEMO-CEDAR-G26",
    "Effective date: 2026-01-01",
    "Benefit start: 2026-01-01",
    "Benefit end: 2026-12-31",
    "Currency: USD",
)
for index, value in enumerate(details):
    commands.append(text(42, 613 - index * 14, value))

commands.extend([
    text(42, 462, "BENEFITS BY NETWORK", 11, bold=True),
    panel(42, 427, 528, 24, "0.86 0.94 0.94"),
    text(52, 435, "Benefit", bold=True),
    text(270, 435, "In-network", bold=True),
    text(408, 435, "Out-of-network", bold=True),
])
benefits = (
    ("Annual maximum", "$1,500", "$1,000"),
    ("Individual deductible", "$50", "$100"),
    ("Preventive", "100%", "80%"),
    ("Basic", "80%", "60%"),
    ("Major", "50%", "40%"),
    ("Orthodontic", "0%", "0%"),
)
for index, (label, in_network, out_of_network) in enumerate(benefits):
    y = 411 - index * 19
    if index % 2 == 0:
        commands.append(panel(42, y - 5, 528, 18, "0.95 0.97 0.97"))
    commands.extend((text(52, y, label), text(270, y, in_network), text(408, y, out_of_network)))

commands.extend([
    text(42, 292, "BENEFIT BALANCE AND LIMITATIONS", 11, bold=True),
    text(42, 273, "Remaining in-network annual benefit as of issue date: $1,120."),
    text(42, 255, "Waiting period: Six months from enrollment for major services."),
    text(42, 237, "Frequency limit: Two routine exams and two cleanings per calendar year."),
    text(42, 219, "Frequency limit: One set of bitewings per calendar year."),
    text(42, 201, "Exclusion: Cosmetic whitening and elective orthodontics."),
    text(42, 179, "Out-of-network coverage is based on the plan allowance."),
    text(42, 163, "The member may owe the difference between the billed fee and that allowance."),
    panel(42, 114, 528, 1, "0.75 0.84 0.85"),
    text(42, 96, "Fictional portfolio sample. This document is not evidence of coverage.", 9),
])

payload = "\n".join(commands).encode("ascii")
objects = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources "
    b"<< /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    b"<< /Length %d >>\nstream\n%s\nendstream" % (len(payload), payload),
]
pdf = bytearray(b"%PDF-1.4\n")
offsets = []
for number, obj in enumerate(objects, start=1):
    offsets.append(len(pdf))
    pdf.extend(b"%d 0 obj\n%s\nendobj\n" % (number, obj))
xref = len(pdf)
pdf.extend(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
for offset in offsets:
    pdf.extend(b"%010d 00000 n \n" % offset)
pdf.extend(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref))
(Path(__file__).resolve().parents[1] / "data/demo/cedar-harbor-benefits.pdf").write_bytes(pdf)
