#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
"""Build the BricoHams DM-32UV image on RadioFoundry (the base), on RadioFoundry with M17Forge's M17 and dPMR ported by
hand (radiofoundry-m17: m17forge-port/), or on M17Forge itself, with the BricoHams layer: startup banner, apps and SSTV. Satellites stay on. D-STAR only in local builds with M17Forge code (--local-dstar),
never in a published image. The AMBE codec is never built in: the installers keep the one already in the radio."""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile

from brand_radiofoundry import brand
from install_radiofoundry_apps import install
from install_radiofoundry_sstv import install as install_sstv
from install_radiofoundry_psk31 import install as install_psk31

# RadioFoundry's Doppler tracking: the audio stays open while it retunes, and another satellite brings its own tone
DOPPLER = "radiofoundry/doppler-tracking.patch"
BASES = {
    "radiofoundry": {"url": "https://github.com/radiofoundry/radiofoundry.git", "tag": "main 2026-12-27",
                     "rev": "63b0fd90e5dcc59b2541ca343aed04a27f808a2a", "licences": ("LICENSE",),
                     "patches": (DOPPLER,), "modes": ("P25", "NXDN", "YSF", "APRS_RX", "SATELLITE_TLE")},
    "m17forge": {"url": "https://github.com/pyopower/M17Forge.git", "tag": "v26.12.19",
                 "rev": "b4ebc3228ea414c1a87215f668e35ab8240c4029", "licences": ("COPYING", "LICENSE"),
                 "modes": ("M17", "P25", "NXDN", "DPMR", "YSF", "APRS_RX", "SATELLITE_TLE")},
    # RadioFoundry's tree, YSF and menus, plus M17 (Codec 2) and dPMR from M17Forge v26.12.19; the network services
    # are off to fit the flash. GPL-3.0-or-later as a whole (M17Forge), Codec 2 LGPL-2.1
    "radiofoundry-m17": {"url": "https://github.com/radiofoundry/radiofoundry.git", "tag": "main 2026-12-27 + M17Forge v26.12.19 (voice leveling v26.12.23)",
                         "rev": "63b0fd90e5dcc59b2541ca343aed04a27f808a2a", "licences": ("COPYING", "LICENSE"),
                         "patches": ("m17forge-port/m17-dpmr-on-radiofoundry.patch", DOPPLER),
                         "codec2": ("https://github.com/pyopower/codec2-rforge.git",
                                    "84337943241cd8fa42808a2179d53017128a0d8c"),
                         "modes": ("M17", "P25", "NXDN", "DPMR", "YSF", "APRS_RX", "SATELLITE_TLE")},
}
OVERLAY = Path(__file__).resolve().parents[1]
# Off whatever the base says: OOK is a 433 MHz remote transmitter, outside the amateur bands
FIXED = ("CONFIG_OOK=n", "CONFIG_BRICO_SNAKE=y", "CONFIG_BRICO_SSTV=y", "CONFIG_BRICO_PSK31=y")


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def make_vars(base, local_dstar):
    if local_dstar and base == "radiofoundry":
        raise SystemExit("D-STAR needs a base with M17Forge's code")
    if local_dstar:
        return ("CONFIG_DSTAR=y", *FIXED)
    return (*(("CONFIG_DSTAR=n",) if base == "m17forge" else ()), *FIXED)


def apply_port(tree, info):
    """The base's patches, and the hand port's Codec 2 at the pinned commit (RadioFoundry's submodule script does not
    know it)"""
    for patch in info.get("patches", ()):
        run("git", "apply", "--index", str(OVERLAY / patch), cwd=tree)
    if "codec2" not in info:
        return
    url, rev = info["codec2"]
    codec2 = tree / "third_party/codec2"
    codec2.mkdir(parents=True, exist_ok=True)
    run("git", "init", "-q", cwd=codec2)
    run("git", "fetch", "-q", "--depth=1", url, rev, cwd=codec2)
    run("git", "checkout", "-q", "--detach", "FETCH_HEAD", cwd=codec2)
    if subprocess.check_output(("git", "rev-parse", "HEAD"), cwd=codec2, text=True).strip() != rev:
        raise SystemExit("codec2 checkout is not at the pinned commit")


def flags_of(tree):
    flags = (tree / "build/dm32/flags").read_text(encoding="utf-8").split()
    return {f[2:].split("=")[0]: f.split("=", 1)[1] for f in flags if f.startswith("-DCONFIG_") and "=" in f}


def check_modes(flags, base, local_dstar):
    want = {f"CONFIG_{mode}": "1" for mode in (*BASES[base]["modes"], "BRICO_SNAKE", "BRICO_SSTV", "BRICO_PSK31")}
    if base != "radiofoundry":
        want.update({"CONFIG_OOK": "0", "CONFIG_DSTAR": "1" if local_dstar else "0"})
    wrong = {k: flags.get(k) for k, v in want.items() if flags.get(k) != v}
    if wrong:
        raise SystemExit(f"Build flags differ from the BricoHams profile: {wrong}")


def build(tree, cross, jobs, base, local_dstar):
    brand(tree)
    install(tree)
    install_sstv(tree)
    install_psk31(tree)
    # The overlay leaves the tree dirty, and RadioFoundry then stamps the build's own time: the base commit's keeps
    # two builds of the same sources byte for byte equal
    stamp = subprocess.run(("git", "log", "-1", "--format=%ct", "HEAD"), cwd=tree, check=True, capture_output=True,
                           text=True).stdout.strip()
    common = ("make", "BOARD=dm32", f"CROSS={cross}", f"RFOUNDRY_GIT_TIME={stamp}", *make_vars(base, local_dstar))
    run(*common, f"-j{jobs}", cwd=tree)
    run(*common, "stack-check", cwd=tree)
    check_modes(flags_of(tree), base, local_dstar)


def package(tree, dest, base, local_dstar):
    built = tree / "build/dm32/rfoundry_dm32.bin"
    if not built.is_file() or built.stat().st_size == 0:
        raise SystemExit(f"Build did not produce {built}")
    name = base + ("-local-dstar" if local_dstar else "")
    info = BASES[base]
    modes = set(info["modes"])
    yes = lambda mode: "yes" if mode in modes else "no"
    dest.mkdir(parents=True)
    image = dest / f"BricoHams-DM32UV-{name}.bin"
    shutil.copyfile(built, image)
    (dest / "build-info.txt").write_text(
        f"Base: {base} {info['tag']} {info['rev']}\nBrand: BricoHams DM-32UV\nProfile: {name}\n"
        f"Publishable: {'no' if local_dstar else 'yes'}\nStatus: beta, not tested on a radio\n"
        f"FM: RX/TX\nDMR Tier II/III: yes\nP25: yes\nNXDN: yes\ndPMR: {yes('DPMR')}\nYSF: yes\nM17: {yes('M17')}\n"
        f"D-STAR: {'yes (local build only)' if local_dstar else 'no'}\nAPRS: yes\nSatellite TLE: yes\n"
        "SSTV: Robot 36 RX, grayscale\nPSK31: RX only, FM audio, carrier 500-2500 Hz\nTools extra (Snake, Resistor, Plasma, Cube3D): yes\nOOK remote: no\n"
        "Startup banner: BricoHams\n"
        "AMBE codec: not included (the installer keeps the radio's own)\n",
        encoding="utf-8", newline="\n")
    for licence in info["licences"]:
        shutil.copyfile(tree / licence, dest / f"LICENSE-{base}-{licence}")
    for licence in sorted((tree / "LICENSES").glob("*")):
        shutil.copyfile(licence, dest / f"LICENSE-{licence.name}")
    sums = "".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n"
                   for p in sorted(dest.iterdir()) if p.name != "SHA256SUMS")
    (dest / "SHA256SUMS").write_text(sums, encoding="utf-8", newline="\n")
    return image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, default=Path.home() / "bricohams-open25")
    parser.add_argument("--cross", default=str(Path.home() / "toolchains/csky-elf/bin/csky-elf-"))
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--base", choices=tuple(BASES), default="radiofoundry")
    parser.add_argument("--local-dstar", action="store_true", help="D-STAR voice: local builds only, never publish")
    args = parser.parse_args()
    if args.jobs < 1:
        parser.error("--jobs must be positive")
    try:
        make_vars(args.base, args.local_dstar)
    except SystemExit as error:
        parser.error(str(error))
    if not shutil.which(args.cross + "gcc"):
        parser.error(f"C-SKY compiler not found: {args.cross}gcc")
    args.workspace.mkdir(parents=True, exist_ok=True)
    info = BASES[args.base]
    job = Path(tempfile.mkdtemp(prefix=f"{args.base}-", dir=args.workspace.resolve()))
    tree = job / args.base
    run("git", "init", "-q", tree)
    run("git", "fetch", "-q", "--depth=1", info["url"], info["rev"], cwd=tree)
    run("git", "checkout", "-q", "--detach", "FETCH_HEAD", cwd=tree)
    if subprocess.check_output(("git", "rev-parse", "HEAD"), cwd=tree, text=True).strip() != info["rev"]:
        raise SystemExit(f"{args.base} checkout is not at the pinned commit")
    run("sh", "tools/checkout-submodules.sh", cwd=tree)
    apply_port(tree, info)
    print(f"Build workspace: {job}", flush=True)
    build(tree, args.cross, args.jobs, args.base, args.local_dstar)
    print(package(tree, job / "package", args.base, args.local_dstar))


if __name__ == "__main__":
    main()
