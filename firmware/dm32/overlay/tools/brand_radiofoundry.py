#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 BricoHams
"""Apply the BricoHams startup screen and firmware identity to RadioFoundry."""
from pathlib import Path
import sys


def replace_once(source, before, after, path):
    if after in source:
        return source
    if source.count(before) != 1:
        raise SystemExit(f"Unexpected RadioFoundry source: {path}: {before!r}")
    return source.replace(before, after, 1)


def brand(root: Path) -> None:
    ui = root / "core/ui"
    screens = ui / "ui_screens.c"
    menus = ui / "ui_menus.c"
    splash = 'void ui_draw_splash(const char *board_name, const char *version, const char *line1, const char *line2)\n{'
    source = screens.read_text(encoding="utf-8")
    source = replace_once(source, '#include "ui_screens.h"', '#include "ui_screens.h"\n#include "brico_splash_logo.h"', screens)
    source = replace_once(
        source, splash, splash +
        "\n\tif (brico_draw_splash(version, line1, line2))\n\t\treturn;", screens,
    )
    m17forge = 'const char *word = "M17Forge";' in source
    pairs = (('const char *word = "M17Forge";', 'const char *word = "BricoHams";'),) if m17forge else (
        ('const char *word = "RadioFoundry";', 'const char *word = "BricoHams";'),
        ('gfx_text_width(f, "Radio")', 'gfx_text_width(f, "Brico")'),
        ('gfx_text_width(f, "Foundry")', 'gfx_text_width(f, "Hams")'),
        ('gfx_text(f, x, y, "Radio",', 'gfx_text(f, x, y, "Brico",'),
        ('gfx_text(f, x + w1, y, "Foundry",', 'gfx_text(f, x + w1, y, "Hams",'),
    )
    for before, after in pairs:
        source = replace_once(source, before, after, screens)

    info = menus.read_text(encoding="utf-8")
    if "BricoHams DM-32UV" not in info:
        # The About page's firmware line of each base; the credits of the bases stay
        lines = (
            (r'sb_str(&b, "RadioFoundry\nM17, dPMR: M17Forge\n");',	# the BricoHams hand port
             r'sb_str(&b, "BricoHams DM-32UV\nBased on RadioFoundry\nM17, dPMR: M17Forge\n");'),
            (r'sb_str(&b, "M17Forge\nBased on RadioFoundry\n");',
             r'sb_str(&b, "BricoHams DM-32UV\nBased on M17Forge and RadioFoundry\n");'),
            (r'sb_str(&b, "BricoHams\n");', r'sb_str(&b, "BricoHams DM-32UV\n");'),
            (r'sb_str(&b, "RadioFoundry\n");', r'sb_str(&b, "BricoHams DM-32UV\n");'),
        )
        old, new = next(((o, n) for o, n in lines if o in info), lines[-1])
        info = replace_once(info, old, new, menus)
    notice = "// Copyright (c) 2026 The RadioFoundry Authors\n"
    credit = "// Copyright (c) 2026 BricoHams\n"
    asset = Path(__file__).resolve().parents[1] / "radiofoundry/brico_splash_logo.h"
    data = asset.read_text(encoding="utf-8")
    for path, content in ((screens, source), (menus, info)):
        content = replace_once(content, notice, notice + credit, path)
        path.write_text(content, encoding="utf-8", newline="\n")
    (ui / asset.name).write_text(data, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    brand(Path(sys.argv[1]))
