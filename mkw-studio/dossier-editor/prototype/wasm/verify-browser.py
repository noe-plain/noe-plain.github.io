"""Verify the browser fixture exported and downloaded in check.cjs."""
import re
from subprocess import check_output
from sys import argv

def pdf(*args):
    return check_output(args, text=True)

for file in argv[1:]:
    assert re.search(r"^Page size:.*\(A4\)$", pdf("pdfinfo", file), re.M)
    pages = pdf("pdftotext", "-layout", file, "-").split("\f")[:-1]
    assert all(page.strip() for page in pages)
    assert "Projektüberblick" in pages[1] and "Kontaktpunkt" in pages[-1]
    rows = [(int(n), i) for i, page in enumerate(pages)
            for n in re.findall(r"Budgetposition (\d+):", page)]
    assert [n for n, _ in rows] == list(range(1, 65))
    assert all("Nr." in pages[i] and "Budgetposition" in pages[i] for _, i in rows)
    fonts = pdf("pdffonts", file).splitlines()[2:]
    assert any("DejaVuSerif" in font for font in fonts)
    assert all(re.search(r"\byes\s+yes\s+yes\b", font) for font in fonts)
    assert "https://example.org/dossier" in pdf("pdfinfo", "-url", file)
    print(f"{file}: {len(pages)} A4 pages, 64 ordered budget rows, repeated headers, searchable embedded fonts and link")
