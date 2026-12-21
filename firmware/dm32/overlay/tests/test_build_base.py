# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from build_dm32_base import BASES, check_modes, make_vars  # noqa: E402

RF = {"CONFIG_P25": "1", "CONFIG_NXDN": "1", "CONFIG_YSF": "1", "CONFIG_APRS_RX": "1", "CONFIG_SATELLITE_TLE": "1",
      "CONFIG_BRICO_SNAKE": "1", "CONFIG_BRICO_SSTV": "1"}
M17F = {**RF, "CONFIG_M17": "1", "CONFIG_DPMR": "1", "CONFIG_OOK": "0", "CONFIG_DSTAR": "0"}


class BaseProfileTest(unittest.TestCase):
    def test_radiofoundry_is_the_default_shape(self):
        self.assertIn("radiofoundry", BASES)
        self.assertNotIn("CONFIG_DSTAR=y", make_vars("radiofoundry", False))
        with self.assertRaises(SystemExit):
            make_vars("radiofoundry", True)
        check_modes(RF, "radiofoundry", False)
        for broken in ({"CONFIG_SATELLITE_TLE": "0"}, {"CONFIG_BRICO_SSTV": "0"}, {"CONFIG_P25": None}):
            with self.assertRaises(SystemExit, msg=str(broken)):
                check_modes({k: v for k, v in {**RF, **broken}.items() if v is not None}, "radiofoundry", False)

    def test_m17forge_dstar_only_local(self):
        self.assertIn("CONFIG_DSTAR=n", make_vars("m17forge", False))
        self.assertIn("CONFIG_DSTAR=y", make_vars("m17forge", True))
        for base in BASES:
            self.assertIn("CONFIG_OOK=n", make_vars(base, False))
        check_modes(M17F, "m17forge", False)
        check_modes({**M17F, "CONFIG_DSTAR": "1"}, "m17forge", True)
        for broken in ({"CONFIG_DSTAR": "1"}, {"CONFIG_OOK": "1"}, {"CONFIG_M17": None}):
            with self.assertRaises(SystemExit, msg=str(broken)):
                check_modes({k: v for k, v in {**M17F, **broken}.items() if v is not None}, "m17forge", False)


if __name__ == "__main__":
    unittest.main()
