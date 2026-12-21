# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
"""Map a BricoHams DM-32UV profile and its options to the Open25-DM32 build arguments.

Combinations Open25 would change silently (satellite drops M17 and D-STAR, no P25 drops D-STAR, no P25/NXDN/YSF drops
M17) are refused here instead, so build-info.txt always says what the image holds. D-STAR is only for local builds.
"""
from dataclasses import dataclass, field

PROFILES = ("completo", "satelite", "minimo")
MODES = ("dmr", "p25", "nxdn", "ysf", "m17", "aprs", "dstar", "satellite")
APPS = {"sstv": "CONFIG_BRICO_SSTV", "psk31": "CONFIG_BRICO_PSK31", "tools_extra": "CONFIG_BRICO_SNAKE"}
UNSAFE = ("extended-tx", "extended-fm", "bench-tx-1p25m")

_ON = {"dmr": True, "aprs": True, "dstar": False}
_BASE = {
    "completo": ({**_ON, "p25": True, "nxdn": True, "ysf": True, "m17": True, "satellite": False},
                 {"sstv": True, "psk31": True, "tools_extra": False}),
    "satelite": ({**_ON, "p25": True, "nxdn": True, "ysf": True, "m17": False, "satellite": True},
                 {"sstv": True, "psk31": True, "tools_extra": False}),
    "minimo": ({**_ON, "p25": False, "nxdn": False, "ysf": False, "m17": False, "satellite": False},
               {"sstv": False, "psk31": False, "tools_extra": False}),
}


@dataclass
class BuildPlan:
    name: str
    open25_args: list = field(default_factory=list)
    make_vars: list = field(default_factory=list)
    publishable: bool = True
    modes: dict = field(default_factory=dict)
    apps: dict = field(default_factory=dict)


def resolve(profile, with_, without, local_dstar):
    if profile not in _BASE:
        raise ValueError(f"Perfil desconocido: {profile}")
    for option in (*with_, *without):
        if option in UNSAFE:
            raise ValueError(f"Opción de transmisión ampliada no permitida: {option}")
        if option not in MODES and option not in APPS:
            raise ValueError(f"Opción desconocida: {option}")
        if option in ("dmr", "dstar"):
            raise ValueError(f"{option} no se elige así (DMR siempre va; D-STAR solo con --local-dstar)")
    both = set(with_) & set(without)
    if both:
        raise ValueError(f"Activada y desactivada a la vez: {', '.join(sorted(both))}")

    base_modes, base_apps = _BASE[profile]
    modes, apps = dict(base_modes), dict(base_apps)
    for option, value in [(o, True) for o in with_] + [(o, False) for o in without]:
        (modes if option in MODES else apps)[option] = value
    modes["dstar"] = bool(local_dstar)

    if modes["satellite"] and (modes["m17"] or modes["dstar"]):
        raise ValueError("El módulo de satélites no cabe en RAM con M17 ni con D-STAR")
    if modes["dstar"] and not modes["p25"]:
        raise ValueError("D-STAR necesita P25 en Open25")
    if modes["m17"] and not (modes["p25"] or modes["nxdn"] or modes["ysf"]):
        raise ValueError("M17 necesita P25, NXDN o YSF en Open25")

    args = ["--variant", "full"]
    for module in ("p25", "nxdn", "ysf", "aprs"):
        if not modes[module]:
            args += ["--without", module]
    if not modes["m17"]:
        args.append("--no-m17")
    if modes["satellite"]:
        args += ["--with", "satellite"]
    if not modes["dstar"]:
        args.append("--no-dstar")
    make_vars = [f"{var}={'y' if apps[app] else 'n'}" for app, var in APPS.items()]
    name = profile + ("-local-dstar" if local_dstar else "")
    return BuildPlan(name, args, make_vars, not local_dstar, modes, apps)
