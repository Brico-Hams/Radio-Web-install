# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from brand_radiofoundry import brand  # noqa: E402

NOTICE = "// Copyright (c) 2026 The RadioFoundry Authors\n"
SCREENS = (NOTICE + '#include "ui_screens.h"\n'
           'void ui_draw_splash(const char *board_name, const char *version, const char *line1, const char *line2)\n{\n'
           '\tconst char *word = "M17Forge";\n}\n')


class BrandTest(unittest.TestCase):
    def brand_about(self, line):
        with tempfile.TemporaryDirectory() as work:
            ui = Path(work) / "core/ui"
            ui.mkdir(parents=True)
            (ui / "ui_screens.c").write_text(SCREENS)
            (ui / "ui_menus.c").write_text(NOTICE + line + "\n")
            brand(Path(work))
            return (ui / "ui_menus.c").read_text(), (ui / "ui_screens.c").read_text()

    def test_hand_port_keeps_both_credits(self):
        menus, screens = self.brand_about(r'	sb_str(&b, "RadioFoundry\nM17, dPMR: M17Forge\n");')
        self.assertIn(r'"BricoHams DM-32UV\nBased on RadioFoundry\nM17, dPMR: M17Forge\n"', menus)
        self.assertIn('const char *word = "BricoHams";', screens)
        self.assertIn("// Copyright (c) 2026 BricoHams\n", menus)

    def test_m17forge_base(self):
        menus, _ = self.brand_about(r'	sb_str(&b, "M17Forge\nBased on RadioFoundry\n");')
        self.assertIn(r'"BricoHams DM-32UV\nBased on M17Forge and RadioFoundry\n"', menus)

    def test_unknown_about_line_stops(self):
        with self.assertRaises(SystemExit):
            self.brand_about(r'	sb_str(&b, "SomethingElse\n");')


if __name__ == "__main__":
    unittest.main()
