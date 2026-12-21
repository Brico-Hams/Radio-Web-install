#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 BricoHams
"""Add PSK31 RX (Tools > PSK31) to a RadioFoundry-based tree that already has the BricoHams apps and SSTV.

PSK31 takes the FM receive audio the way SSTV does on bases without CW: APRS's receive service keeps the audio on
while either app listens. Receive only: transmitting would need an audio path into the FM modulator, not checked
on a radio yet."""
from pathlib import Path


def install(root):
    root = Path(root)
    changes = {}

    def add(path, old, new):
        target = root / path
        source = changes.get(target)
        if source is None:
            source = target.read_text(encoding="utf-8")
        if new in source:
            return
        if source.count(old) != 1:
            raise SystemExit(f"PSK31 integration point changed: {path}: {old!r}")
        changes[target] = source.replace(old, new)

    if "brico_sstv_pcm" not in (root / "core/aprs/aprs_ax25.c").read_text(encoding="utf-8"):
        raise SystemExit("PSK31 needs SSTV on the APRS receive path installed first (install_radiofoundry_sstv)")

    add("config/features.mk", "CONFIG_BRICO_SSTV ?= n", "CONFIG_BRICO_SSTV ?= n\nCONFIG_BRICO_PSK31 ?= n")
    add("config/features.mk", "BRICO_SSTV BRICO_SNAKE", "BRICO_SSTV BRICO_PSK31 BRICO_SNAKE")
    add("core/config.h", "#ifndef CONFIG_BRICO_SSTV",
        "#ifndef CONFIG_BRICO_PSK31\n#define CONFIG_BRICO_PSK31 0\n#endif\n\n"
        "#if CONFIG_BRICO_PSK31 && (!CONFIG_APRS_RX || !CONFIG_APRS_AFSK || !CONFIG_BRICO_SNAKE)\n"
        "#error PSK31 requires FM receive audio and BricoHams apps\n#endif\n\n#ifndef CONFIG_BRICO_SSTV")
    add("core/ui/ui_nav.h", "void ui_brico_extra_draw(void);",
        "void ui_brico_extra_draw(void);\n#if CONFIG_BRICO_PSK31\n"
        "bool ui_brico_psk31_key(const input_event_t *ev);\n"
        "void ui_brico_psk31_tick(bool visible);\nvoid ui_brico_psk31_draw(void);\n#endif")
    add("core/ui/ui_menus.c", "T_BRICO_SSTV, T_COUNT", "T_BRICO_SSTV, T_BRICO_PSK31, T_COUNT")
    add("core/ui/ui_menus.c", "if (i == T_BRICO_SSTV)\n\t\treturn CONFIG_BRICO_SSTV;",
        "if (i == T_BRICO_SSTV)\n\t\treturn CONFIG_BRICO_SSTV;\n"
        "\tif (i == T_BRICO_PSK31)\n\t\treturn CONFIG_BRICO_PSK31;")
    add("core/ui/ui_menus.c", '"Cube3D", "SSTV" };', '"Cube3D", "SSTV", "PSK31" };')
    add("core/ui/ui_menus.c", "\tcase T_BRICO_SSTV: ui_push(SCR_BRICO_SNAKE, 4); return;",
        "\tcase T_BRICO_SSTV: ui_push(SCR_BRICO_SNAKE, 4); return;\n"
        "\tcase T_BRICO_PSK31: ui_push(SCR_BRICO_SNAKE, 5); return;")
    add("core/ui/ui_app.c", "\tui_brico_sstv_tick(stack[sp].scr == SCR_BRICO_SNAKE && stack[sp].arg == 4);\n#endif",
        "\tui_brico_sstv_tick(stack[sp].scr == SCR_BRICO_SNAKE && stack[sp].arg == 4);\n#endif\n"
        "#if CONFIG_BRICO_PSK31\n"
        "\tui_brico_psk31_tick(stack[sp].scr == SCR_BRICO_SNAKE && stack[sp].arg == 5);\n#endif")
    add("core/ui/ui_brico_extra.c", "\tif (ui_frame()->arg == 4)\n\t\treturn ui_brico_sstv_key(ev);\n#endif",
        "\tif (ui_frame()->arg == 4)\n\t\treturn ui_brico_sstv_key(ev);\n#endif\n#if CONFIG_BRICO_PSK31\n"
        "\tif (ui_frame()->arg == 5)\n\t\treturn ui_brico_psk31_key(ev);\n#endif")
    add("core/ui/ui_brico_extra.c", "\tif (app == 4) {\n\t\tui_brico_sstv_draw();\n\t\treturn;\n\t}\n#endif",
        "\tif (app == 4) {\n\t\tui_brico_sstv_draw();\n\t\treturn;\n\t}\n#endif\n#if CONFIG_BRICO_PSK31\n"
        "\tif (app == 5) {\n\t\tui_brico_psk31_draw();\n\t\treturn;\n\t}\n#endif")

    ax25 = "core/aprs/aprs_ax25.c"
    add(ax25, '#include "radio/brico_sstv.h"\n#endif',
        '#include "radio/brico_sstv.h"\n#endif\n#if CONFIG_BRICO_PSK31\n#include "radio/brico_psk31_capture.h"\n#endif')
    add(ax25, "\tbool want = aprs_want || brico_want;",
        "#if CONFIG_BRICO_PSK31\n"
        "\tbool psk31_want = brico_psk31_listening() && r->fm_rx && r->rx_hz != 0 && (own || rx_by_stream());\n"
        "#else\n\tconst bool psk31_want = false;\n#endif\n"
        "\tbool want = aprs_want || brico_want || psk31_want;")
    add(ax25, "\t\tif (ok)\n\t\t\tbrico_sstv_gap();\n#endif\n",
        "\t\tif (ok)\n\t\t\tbrico_sstv_gap();\n#endif\n#if CONFIG_BRICO_PSK31\n\t\tif (ok)\n\t\t\tbrico_psk31_gap();\n#endif\n")
    for source in ("buf", "pcm"):
        old = f"#if CONFIG_BRICO_SSTV\n\t\t\tbrico_sstv_pcm({source}, (uint16_t)k);\n#endif\n"
        add(ax25, old, old + f"#if CONFIG_BRICO_PSK31\n\t\t\tbrico_psk31_pcm({source}, (uint16_t)k);\n#endif\n")

    files = Path(__file__).resolve().parents[1] / "radiofoundry"
    for name in ("brico_psk31.h", "brico_psk31.c", "brico_psk31_capture.h", "brico_psk31_capture.c",
                 "ui_brico_psk31.c"):
        directory = "ui" if name.startswith("ui_") else "radio"
        changes[root / "core" / directory / name] = (files / name).read_text(encoding="utf-8")
    for path, data in changes.items():
        path.write_text(data, encoding="utf-8", newline="\n")
