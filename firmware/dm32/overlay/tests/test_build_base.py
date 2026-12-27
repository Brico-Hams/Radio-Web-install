# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from build_dm32_base import BASES, check_modes, make_vars, package  # noqa: E402

RF = {"CONFIG_P25": "1", "CONFIG_NXDN": "1", "CONFIG_YSF": "1", "CONFIG_APRS_RX": "1", "CONFIG_SATELLITE_TLE": "1",
      "CONFIG_BRICO_SNAKE": "1", "CONFIG_BRICO_SSTV": "1", "CONFIG_BRICO_PSK31": "1"}
M17F = {**RF, "CONFIG_M17": "1", "CONFIG_DPMR": "1", "CONFIG_OOK": "0", "CONFIG_DSTAR": "0"}


class BaseProfileTest(unittest.TestCase):
    def test_radiofoundry_is_the_default_shape(self):
        self.assertIn("radiofoundry", BASES)
        self.assertNotIn("CONFIG_DSTAR=y", make_vars("radiofoundry", False))
        with self.assertRaises(SystemExit):
            make_vars("radiofoundry", True)
        check_modes(RF, "radiofoundry", False)
        for broken in ({"CONFIG_SATELLITE_TLE": "0"}, {"CONFIG_BRICO_SSTV": "0"}, {"CONFIG_BRICO_PSK31": "0"},
                       {"CONFIG_P25": None}):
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


    def test_radiofoundry_m17_port(self):
        info = BASES["radiofoundry-m17"]
        self.assertEqual(info["rev"], BASES["radiofoundry"]["rev"])
        for base in ("radiofoundry", "radiofoundry-m17"):
            self.assertIn("radiofoundry/doppler-tracking.patch", BASES[base]["patches"])
            for patch in BASES[base]["patches"]:
                self.assertTrue((Path(__file__).resolve().parents[1] / patch).is_file())
        self.assertEqual(make_vars("radiofoundry-m17", False), ("CONFIG_OOK=n", "CONFIG_BRICO_SNAKE=y", "CONFIG_BRICO_SSTV=y",
                                                               "CONFIG_BRICO_PSK31=y"))
        self.assertIn("CONFIG_DSTAR=y", make_vars("radiofoundry-m17", True))	# local test builds only
        good = {**M17F, "CONFIG_DSTAR": "0", "CONFIG_OOK": "0"}
        check_modes(good, "radiofoundry-m17", False)
        for broken in ({"CONFIG_DSTAR": "1"}, {"CONFIG_OOK": "1"}, {"CONFIG_DPMR": "0"}):
            with self.assertRaises(SystemExit):
                check_modes({**good, **broken}, "radiofoundry-m17", False)

    def test_package(self):
        with tempfile.TemporaryDirectory() as work:
            tree = Path(work) / "tree"
            (tree / "build/dm32").mkdir(parents=True)
            (tree / "build/dm32/rfoundry_dm32.bin").write_bytes(b"image")
            (tree / "LICENSE").write_text("MIT")
            (tree / "LICENSES").mkdir()
            (tree / "LICENSES/LGPL-2.1-only.txt").write_text("LGPL")
            image = package(tree, Path(work) / "out", "radiofoundry", False)
            self.assertEqual(image.name, "BricoHams-DM32UV-radiofoundry.bin")
            info = (image.parent / "build-info.txt").read_text()
            self.assertIn("Publishable: yes", info)
            self.assertIn("D-STAR: no", info)
            self.assertIn("M17: no", info)
            self.assertIn("Satellite TLE: yes", info)
            self.assertIn("PSK31: RX only", info)
            sums = (image.parent / "SHA256SUMS").read_text()
            for name in ("BricoHams-DM32UV-radiofoundry.bin", "LICENSE-radiofoundry-LICENSE", "LICENSE-LGPL-2.1-only.txt"):
                self.assertIn(name, sums)


if __name__ == "__main__":
    unittest.main()
