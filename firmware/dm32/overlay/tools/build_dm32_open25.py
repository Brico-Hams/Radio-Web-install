#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
"""Build a separate BricoHams image using the pinned Open25-DM32 integration."""
import argparse
import hashlib
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from brand_radiofoundry import brand
from install_radiofoundry_apps import install
from install_radiofoundry_sstv import install as install_sstv

PROJECT = Path(__file__).resolve().parents[1]
FORK = "https://github.com/donttellmeimcute/DM32-nxdn-p25.git"
FORK_REV = "d571b2344ee7bc42a7fa3ab65135a276ebde53d5"
BASE_REV = "e89121e97a314f0ddd0475f848713ba10710d7db"


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def head(path):
    return subprocess.check_output(("git", "rev-parse", "HEAD"), cwd=path, text=True).strip()


def build(fork, tree, cross, jobs, profile):
    spec = importlib.util.spec_from_file_location("open25_current", fork / "tools/build_current.py")
    upstream = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(upstream)
    if upstream.PIN != BASE_REV:
        raise SystemExit("Unexpected RadioFoundry base revision")

    prepare, upstream_run = upstream.prepare, upstream.run

    def prepare_brico(path, dstar=False):
        if path != tree or path.exists():
            raise SystemExit("The build tree must be fresh")
        prepare(path, dstar)
        brand(path)
        install(path)
        install_sstv(path)

    def build_brico(*args, **kwargs):
        if args[0] == "make":
            args += ("CONFIG_BRICO_SNAKE=y", "CONFIG_BRICO_SSTV=y", "CONFIG_DMR=y", "CONFIG_DMR_TRUNK=y",
                     "CONFIG_DMR_TRUNK_TX=y", "CONFIG_YSF=y",
                     "CONFIG_FM=y", "CONFIG_AM_RX=y", "CONFIG_BCAST_FM=y")
        return upstream_run(*args, **kwargs)

    upstream.prepare = prepare_brico
    upstream.run = build_brico
    options = [] if profile == "complete" else ["--without", "m17"]
    if profile == "satellite":
        options += ["--with", "satellite"]
    sys.argv = [str(spec.origin), "--tree", str(tree), "--cross", cross,
                "--jobs", str(jobs), "--variant", "full", *options]
    upstream.main()


def package(fork, tree, profile, stock):
    base = tree / "build/dm32/rfoundry_dm32.bin"
    if not base.is_file() or base.stat().st_size == 0:
        raise SystemExit(f"Build did not produce {base}")
    dest = tree.parent / "package"
    dest.mkdir()
    image = dest / f"BricoHams-DM32UV-{profile}.bin"
    shutil.copyfile(base, image)
    for name in ("BricoHams-DM32-Espana.yaml", "BricoHams-DM32-Espana.json"):
        shutil.copyfile(PROJECT / "codeplugs" / name, dest / name)
    shutil.copyfile(fork / "LICENSE", dest / "LICENSE-Open25-DM32")
    shutil.copyfile(tree / "LICENSE", dest / "LICENSE-RadioFoundry")
    if stock is not None:
        merged = dest / f"BricoHams-DM32UV-{profile}-codec.bin"
        run(sys.executable, tree / "tools/hrc7000_codec.py", "--board", "dm32",
            "--stock", stock, "--image", base, "--output", merged, cwd=tree)
        if not merged.is_file() or merged.stat().st_size <= base.stat().st_size:
            raise SystemExit("No merged codec image was produced")
    metadata = (
        f"Open25-DM32: {FORK_REV}\nRadioFoundry: {BASE_REV}\n"
        f"Brand: BricoHams DM-32UV\nProfile: {profile}\nD-STAR: {'yes' if profile != 'satellite' else 'no'}\n"
        f"Satellite TLE: {'yes' if profile == 'satellite' else 'no'}\n"
        "FM: RX/TX\nAirband AM: RX\nBroadcast WFM: RX\n"
        f"M17: {'yes' if profile == 'complete' else 'no'}\n"
        "YSF: yes\nDMR Tier II/III: yes\nSSTV: Robot 36 RX, grayscale\nPSK: no\n"
        f"Local AMBE image: {'yes' if stock is not None else 'no'}\n"
    )
    (dest / "build-info.txt").write_text(metadata, encoding="utf-8")
    (dest / "SHA256SUMS").write_text(
        "".join(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
                for path in sorted(dest.iterdir())), encoding="ascii")
    print(f"Candidate package: {dest}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=("digital", "complete", "satellite"), default="digital")
    parser.add_argument("--workspace", type=Path, default=Path.home() / "bricohams-open25")
    parser.add_argument("--fork-dir", type=Path, help="existing clean checkout at the pinned Open25 commit")
    parser.add_argument("--stock", type=Path, help="own compatible Baofeng firmware for local codec extraction")
    parser.add_argument("--cross", default=str(Path.home() / "toolchains/csky-elf/bin/csky-elf-"))
    parser.add_argument("--jobs", type=int, default=2)
    args = parser.parse_args()
    stock = args.stock.resolve(strict=True) if args.stock else None
    if args.jobs < 1:
        parser.error("--jobs must be positive")
    if not shutil.which(args.cross + "gcc"):
        parser.error(f"C-SKY compiler not found: {args.cross}gcc")
    args.workspace.mkdir(parents=True, exist_ok=True)
    job = Path(tempfile.mkdtemp(prefix=f"{args.profile}-", dir=args.workspace.resolve()))
    fork = args.fork_dir.resolve(strict=True) if args.fork_dir else job / "open25"
    if args.fork_dir is None:
        run("git", "init", "-q", fork)
        run("git", "fetch", "--depth=1", FORK, FORK_REV, cwd=fork)
        run("git", "checkout", "--detach", "FETCH_HEAD", cwd=fork)
    if head(fork) != FORK_REV or subprocess.check_output(
        ("git", "status", "--porcelain"), cwd=fork, text=True
    ).strip():
        raise SystemExit("Open25 checkout must be clean and at the pinned commit")
    print(f"Build workspace: {job}", flush=True)
    tree = job / "radiofoundry"
    build(fork, tree, args.cross, args.jobs, args.profile)
    package(fork, tree, args.profile, stock)


if __name__ == "__main__":
    main()
