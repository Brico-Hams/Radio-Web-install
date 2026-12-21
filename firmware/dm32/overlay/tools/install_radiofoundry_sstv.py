#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
"""Add SSTV RX to an Open25 tree with the BricoHams applications installed."""
from pathlib import Path


def install_aprs_path(add):
    """SSTV on M17Forge: APRS's receive service keeps the FM audio on for it on any FM frequency; APRS still decodes
    only on its own frequency"""
    ax25 = "core/aprs/aprs_ax25.c"
    add(ax25, '#include "config.h"', '#include "config.h"\n#if CONFIG_BRICO_SSTV\n#include "radio/brico_sstv.h"\n#endif')
    add(ax25, "\tbool want = aprs_s.cfg.rx_on && r->fm_rx && r->rx_hz != 0 && r->rx_hz == aprs_cfg_freq(&aprs_s.cfg) &&\n"
        "\t\t    (own || rx_by_stream());",
        "\tbool aprs_want = aprs_s.cfg.rx_on && r->fm_rx && r->rx_hz != 0 && r->rx_hz == aprs_cfg_freq(&aprs_s.cfg) &&\n"
        "\t\t    (own || rx_by_stream());\n"
        "#if CONFIG_BRICO_SSTV\n"
        "\tbool brico_want = brico_sstv_listening() && r->fm_rx && r->rx_hz != 0 && (own || rx_by_stream());\n"
        "#else\n\tconst bool brico_want = false;\n#endif\n"
        "\tbool want = aprs_want || brico_want;")
    add(ax25, "\t\taprs_s.rx_running = ok;\n",
        "\t\taprs_s.rx_running = ok;\n#if CONFIG_BRICO_SSTV\n\t\tif (ok)\n\t\t\tbrico_sstv_gap();\n#endif\n")
    for source in ("buf", "pcm"):
        add(ax25, f"\t\t\taprs_rx_audio({source}, k, now_ms);\n",
            f"\t\t\tif (aprs_want)\n\t\t\t\taprs_rx_audio({source}, k, now_ms);\n"
            f"#if CONFIG_BRICO_SSTV\n\t\t\tbrico_sstv_pcm({source}, (uint16_t)k);\n#endif\n")


def install(root):
    changes = {}

    def add(path, old, new):
        target = root / path
        source = changes.get(target)
        if source is None:
            source = target.read_text(encoding="utf-8")
        if new in source:
            return
        if source.count(old) != 1:
            raise SystemExit(f"SSTV integration point changed: {path}: {old!r}")
        changes[target] = source.replace(old, new)

    add("config/features.mk", "CONFIG_BRICO_SNAKE ?= n",
        "CONFIG_BRICO_SSTV ?= n\nCONFIG_BRICO_SNAKE ?= n")
    listed = "DIAG BRICO_SNAKE BACKLIGHT_TEST"
    if listed not in (root / "config/features.mk").read_text(encoding="utf-8"):
        listed = "DIAG BRICO_SNAKE BENCH_DIAG"
    add("config/features.mk", listed, listed.replace("BRICO_SNAKE", "BRICO_SSTV BRICO_SNAKE"))
    # Open25 has CW's audio capture in the radio task; M17Forge has none, so SSTV shares APRS's FM receive path there
    by_cw = "static void cw_receive_reset(radio_sm_t *sm)\n{" in (root / "core/radio/radio_sm.c").read_text(encoding="utf-8")
    need = "!CONFIG_CW" if by_cw else "!CONFIG_APRS_RX || !CONFIG_APRS_AFSK"
    add("core/config.h", "#ifndef CONFIG_BRICO_SNAKE",
        "#ifndef CONFIG_BRICO_SSTV\n#define CONFIG_BRICO_SSTV 0\n#endif\n\n"
        f"#if CONFIG_BRICO_SSTV && ({need} || !CONFIG_BRICO_SNAKE)\n"
        "#error SSTV requires FM receive audio and BricoHams apps\n#endif\n\n#ifndef CONFIG_BRICO_SNAKE")
    add("core/ui/ui_nav.h", "void ui_brico_extra_draw(void);",
        "void ui_brico_extra_draw(void);\n#if CONFIG_BRICO_SSTV\n"
        "bool ui_brico_sstv_key(const input_event_t *ev);\n"
        "void ui_brico_sstv_tick(bool visible);\nvoid ui_brico_sstv_draw(void);\n#endif")
    add("core/ui/ui_menus.c", "T_BRICO_CUBE, T_COUNT", "T_BRICO_CUBE, T_BRICO_SSTV, T_COUNT")
    add("core/ui/ui_menus.c", "if (i >= T_BRICO_SNAKE && i < T_COUNT)\n\t\treturn CONFIG_BRICO_SNAKE;",
        "if (i == T_BRICO_SSTV)\n\t\treturn CONFIG_BRICO_SSTV;\n"
        "\tif (i >= T_BRICO_SNAKE && i < T_COUNT)\n\t\treturn CONFIG_BRICO_SNAKE;")
    add("core/ui/ui_menus.c", '"Plasma", "Cube3D" };', '"Plasma", "Cube3D", "SSTV" };')
    add("core/ui/ui_menus.c", "case T_BRICO_CUBE: ui_push(SCR_BRICO_SNAKE, 3); return;",
        "case T_BRICO_CUBE: ui_push(SCR_BRICO_SNAKE, 3); return;\n"
        "\tcase T_BRICO_SSTV: ui_push(SCR_BRICO_SNAKE, 4); return;")
    add("core/ui/ui_app.c", "\tui_st.now_ms = now_ms;",
        "\tui_st.now_ms = now_ms;\n#if CONFIG_BRICO_SSTV\n"
        "\tui_brico_sstv_tick(stack[sp].scr == SCR_BRICO_SNAKE && stack[sp].arg == 4);\n#endif")
    add("core/ui/ui_brico_extra.c", "bool ui_brico_extra_key(const input_event_t *ev)\n{",
        "bool ui_brico_extra_key(const input_event_t *ev)\n{\n#if CONFIG_BRICO_SSTV\n"
        "\tif (ui_frame()->arg == 4)\n\t\treturn ui_brico_sstv_key(ev);\n#endif")
    add("core/ui/ui_brico_extra.c", "\tconst unsigned app = ui_frame()->arg;",
        "\tconst unsigned app = ui_frame()->arg;\n#if CONFIG_BRICO_SSTV\n"
        "\tif (app == 4) {\n\t\tui_brico_sstv_draw();\n\t\treturn;\n\t}\n#endif")
    if not by_cw:
        install_aprs_path(add)
    else:
        add("core/radio/radio_sm.c", '#include "config.h"',
        '#include "config.h"\n#if CONFIG_BRICO_SSTV\n#include "brico_sstv.h"\n#endif')
        add("core/radio/radio_sm.c", "static void cw_receive_reset(radio_sm_t *sm)\n{",
        "static void cw_receive_reset(radio_sm_t *sm)\n{\n#if CONFIG_BRICO_SSTV\n\tbrico_sstv_gap();\n#endif")
        add("core/radio/radio_sm.c", "\t\tbudget -= n;\n\t\tsm->cw_sample_last_ms = now_ms;",
        "\t\tbudget -= n;\n\t\tsm->cw_sample_last_ms = now_ms;\n"
        "#if CONFIG_BRICO_SSTV\n\t\tbrico_sstv_pcm(samples, n);\n#endif")

    files = Path(__file__).resolve().parents[1] / "radiofoundry"
    for name in ("brico_sstv.h", "brico_sstv.c", "brico_sstv_capture.c", "ui_brico_sstv.c"):
        directory = "ui" if name.startswith("ui_") else "radio"
        changes[root / "core" / directory / name] = (files / name).read_text(encoding="utf-8")
    for path, data in changes.items():
        path.write_text(data, encoding="utf-8", newline="\n")
