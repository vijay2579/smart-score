#!/usr/bin/env python3
"""Embed supabase/functions/_shared/vtu-normalize.ts into handle-paper-upload.

handle-paper-upload is deployed as a single self-contained file, so it
cannot import from _shared. This script keeps an identical copy between the
markers and removes the older duplicate parseSemester / normalizeSubjectCode
definitions. Run after editing vtu-normalize.ts, then run
`node scripts/check-vtu-normalize.mjs`.

Usage: python3 scripts/embed_vtu_normalize.py
"""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
canon_path = root / "supabase/functions/_shared/vtu-normalize.ts"
upload_path = root / "supabase/functions/handle-paper-upload/index.ts"
OPEN = "// >>> vtu-normalize (generated, do not edit) >>>"
CLOSE = "// <<< vtu-normalize <<<"

canon = canon_path.read_text()
body = re.sub(r"^export ", "", canon, flags=re.M).rstrip()
u = upload_path.read_text()

# Replace an existing embedded block.
if OPEN in u and CLOSE in u:
    a = u.index(OPEN)
    b = u.index(CLOSE) + len(CLOSE)
    u = u[:a] + OPEN + "\n" + body + "\n" + CLOSE + u[b:]
else:
    # First run: remove the old duplicated definitions.
    a = u.index("const ROMAN_MAP: Record<string, number> = {")
    b = u.index("function parseSemester(raw: string | number): number | null {")
    b = u.index("\n}\n", b) + 3
    u = u[:a] + u[b:]
    for name in (
        "function normalizeSubjectCode(raw: string | null | undefined): string | null {",
        "function inferSchemeYearFromSubjectCode(",
    ):
        a = u.index(name)
        b = u.index("\n}\n", a) + 3
        u = u[:a] + u[b:]
    a = u.index("function log(msg: string) {")
    b = u.index("\n}\n", a) + 3
    u = u[:a] + u[b:] + "\n" + OPEN + "\n" + body + "\n" + CLOSE + "\n"

# Call sites outside the block use the numeric form (combined -> lower semester).
a = u.index(OPEN)
b = u.index(CLOSE) + len(CLOSE)
to_num = lambda x: re.sub(r"(?<![\w.])parseSemester\(", "parseSemesterNumber(", x)
u = to_num(u[:a]) + u[a:b] + to_num(u[b:])
upload_path.write_text(u)
print("embedded vtu-normalize into", upload_path.relative_to(root))
