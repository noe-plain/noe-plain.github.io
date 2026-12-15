"""Structural checks for the synthetic fixture. Requires Poppler."""
import re
import subprocess

def command(*args):
    return subprocess.check_output(args, text=True)

info = command("pdfinfo", "fixture.pdf")
assert re.search(r"^Pages:\s+5$", info, re.M)
assert re.search(r"^Page size:\s+595\.276 x 841\.89 pts \(A4\)$", info, re.M)
pages = command("pdftotext", "-layout", "fixture.pdf", "-").split("\f")[:-1]
assert "Projektüberblick" in pages[1] and "Dieser Absatz ist getrennt." in pages[1]
assert "Kontaktpunkt" in pages[-1]
rows = [(int(n), i) for i, page in enumerate(pages)
        for n in re.findall(r"Budgetposition (\d+):", page)]
assert [n for n, _ in rows] == list(range(1, 65))
assert all("Nr." in pages[i] and "Budgetposition" in pages[i] for _, i in rows)
assert "Materialorganisation" in pages[rows[19][1]]
fonts = command("pdffonts", "fixture.pdf").splitlines()[2:]
assert any("LibertinusSerif" in x for x in fonts)
assert any("DejaVuSans" in x for x in fonts)
assert all(re.search(r"\byes\s+yes\s+yes\b", x) for x in fonts)
assert "https://example.org/dossier" in command("pdfinfo", "-url", "fixture.pdf")
print("5 A4 pages, 64 budget rows, repeated headers, searchable embedded fonts and retained link")
