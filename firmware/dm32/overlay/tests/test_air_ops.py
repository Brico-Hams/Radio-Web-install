# SPDX-License-Identifier: GPL-3.0-or-later
"""radio_sm.c calls every function of an air mode's table without a check: one left out restarts the radio at PTT release."""
import re
import unittest
from pathlib import Path

PATCH = Path(__file__).parents[1] / "m17forge-port" / "m17-dpmr-on-radiofoundry.patch"
MEMBERS = 9  # radio_air_ops_t: running no_tx tx_prepare tx_go tx_stop tx_abort tx_state tx_clear tx_failed


class AirOps(unittest.TestCase):
    def test_every_table_is_full(self):
        tables = dict(re.findall(r"^\+const radio_air_ops_t (\w+) = \{\n((?:\+\t.*\n)+)", PATCH.read_text("utf-8"), re.M))
        self.assertEqual(set(tables), {"radio_m17_air", "radio_dstar_air", "radio_pocsag_air"})
        for name, body in tables.items():
            members = re.findall(r"\w+", body)
            self.assertEqual(len(members), MEMBERS, name)
            self.assertTrue(members[-1].endswith("tx_failed"), name)


if __name__ == "__main__":
    unittest.main()
