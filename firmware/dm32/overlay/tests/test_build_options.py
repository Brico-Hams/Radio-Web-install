# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from build_options import PROFILES, resolve  # noqa: E402


class ResolveTest(unittest.TestCase):
    def test_profiles(self):
        self.assertEqual(PROFILES, ("completo", "satelite", "minimo"))

    def test_completo(self):
        plan = resolve("completo", [], [], False)
        self.assertEqual(plan.name, "completo")
        self.assertTrue(plan.publishable)
        self.assertIn("--variant", plan.open25_args)
        self.assertEqual(plan.open25_args[plan.open25_args.index("--variant") + 1], "full")
        self.assertIn("--no-dstar", plan.open25_args)
        for mode in ("dmr", "p25", "nxdn", "ysf", "m17", "aprs"):
            self.assertTrue(plan.modes[mode], mode)
        self.assertFalse(plan.modes["dstar"])
        self.assertTrue(plan.apps["sstv"])
        self.assertTrue(plan.apps["psk31"])
        self.assertFalse(plan.apps["tools_extra"])
        for var in ("CONFIG_BRICO_SSTV=y", "CONFIG_BRICO_PSK31=y", "CONFIG_BRICO_SNAKE=n"):
            self.assertIn(var, plan.make_vars)

    def test_satelite(self):
        plan = resolve("satelite", [], [], False)
        args = " ".join(plan.open25_args)
        self.assertIn("--with satellite", args)
        self.assertIn("--no-dstar", plan.open25_args)
        self.assertFalse(plan.modes["m17"])
        self.assertTrue(plan.modes["satellite"])
        with self.assertRaises(ValueError):
            resolve("satelite", ["m17"], [], False)

    def test_minimo(self):
        plan = resolve("minimo", [], [], False)
        args = " ".join(plan.open25_args)
        for module in ("nxdn", "p25", "ysf"):
            self.assertIn("--without " + module, args)
        self.assertIn("--no-m17", plan.open25_args)
        self.assertTrue(plan.modes["aprs"])
        self.assertFalse(plan.modes["m17"])

    def test_local_dstar(self):
        plan = resolve("completo", [], [], True)
        self.assertNotIn("--no-dstar", plan.open25_args)
        self.assertTrue(plan.modes["dstar"])
        self.assertFalse(plan.publishable)
        self.assertEqual(plan.name, "completo-local-dstar")
        with self.assertRaises(ValueError):
            resolve("satelite", [], [], True)
        with self.assertRaises(ValueError):
            resolve("completo", [], ["p25"], True)

    def test_dstar_only_local(self):
        with self.assertRaises(ValueError):
            resolve("completo", ["dstar"], [], False)

    def test_tools_extra(self):
        plan = resolve("completo", ["tools_extra"], [], False)
        self.assertIn("CONFIG_BRICO_SNAKE=y", plan.make_vars)
        with self.assertRaises(ValueError):
            resolve("completo", ["nope"], [], False)
        with self.assertRaises(ValueError):
            resolve("nope", [], [], False)

    def test_without_app_and_coupling(self):
        plan = resolve("completo", [], ["psk31"], False)
        self.assertIn("CONFIG_BRICO_PSK31=n", plan.make_vars)
        with self.assertRaises(ValueError):
            resolve("completo", ["m17"], ["m17"], False)
        with self.assertRaises(ValueError):
            resolve("completo", [], ["p25", "nxdn", "ysf"], False)  # M17 would vanish silently

    def test_unsafe_tx_options_refused(self):
        for option in ("extended-tx", "extended-fm", "bench-tx-1p25m"):
            with self.assertRaises(ValueError):
                resolve("completo", [option], [], False)


if __name__ == "__main__":
    unittest.main()
