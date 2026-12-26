#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 BricoHams
"""Install the optional BricoHams Snake screen into a RadioFoundry checkout."""
from pathlib import Path
import re
import sys


def install(root: Path) -> None:
    updates = {}

    def replace(name: str, old: str, new: str) -> None:
        path = root / name
        source = updates.get(path)
        if source is None:
            source = path.read_text(encoding="utf-8")
        if new in source:
            return
        if source.count(old) != 1:
            raise SystemExit(f"Unexpected RadioFoundry source: {name}: {old!r}")
        updates[path] = source.replace(old, new)

    features = (root / "config/features.mk").read_text(encoding="utf-8")
    if "CONFIG_BACKLIGHT_TEST ?= n" in features or "CONFIG_BRICO_SNAKE ?= n" in features:
        replace("config/features.mk", "CONFIG_BACKLIGHT_TEST ?= n",
                "CONFIG_BRICO_SNAKE ?= n\nCONFIG_BACKLIGHT_TEST ?= n")
        replace("config/features.mk", "VFO_DMR DIAG BACKLIGHT_TEST",
                "VFO_DMR DIAG BRICO_SNAKE BACKLIGHT_TEST")
    else:
        # RadioFoundry after #1882 folds the backlight test into BENCH_DIAG
        replace("config/features.mk", "CONFIG_BENCH_DIAG ?= n",
                "CONFIG_BRICO_SNAKE ?= n\nCONFIG_BENCH_DIAG ?= n")
        replace("config/features.mk", " VFO DIAG BENCH_DIAG ", " VFO DIAG BRICO_SNAKE BENCH_DIAG ")
    replace("core/config.h", "#ifndef CONFIG_BACKLIGHT_TEST",
            "#ifndef CONFIG_BRICO_SNAKE\n#define CONFIG_BRICO_SNAKE 0\n#endif\n\n#ifndef CONFIG_BACKLIGHT_TEST")
    replace("core/ui/ui_nav.h", "\tSCR_COUNT",
            "#if CONFIG_BRICO_SNAKE\n\tSCR_BRICO_SNAKE,\n#endif\n\tSCR_COUNT")
    replace("core/ui/ui_nav.h", "extern const ui_scr_def_t *const ui_scr[SCR_COUNT];",
            "#if CONFIG_BRICO_SNAKE\nextern const ui_scr_def_t ui_snake_screen;\n"
            "void ui_snake_tick(uint32_t now);\nextern int ui_brico_top;\t// where an app's own drawing starts\n#endif\n\nextern const ui_scr_def_t *const ui_scr[SCR_COUNT];")
    app = "core/ui/ui_app.c"
    replace(app, "// Lock or unlock the keys;",
            "static void update_ptt_block(void)\n{\n\tbool blocked = ui_st.locked && !ui_st.ptt_locked;\n"
            "#if CONFIG_BRICO_SNAKE\n\tblocked = blocked || stack[sp].scr == SCR_BRICO_SNAKE;\n#endif\n"
            "\tui_svc_ptt_block(blocked);\n}\n\n// Lock or unlock the keys;")
    replace(app, "ui_svc_ptt_block(locked && !ui_st.ptt_locked);", "update_ptt_block();")
    replace(app, "\t\tui_svc_ptt_block(ui_st.locked && !ui_st.ptt_locked);", "\t\tupdate_ptt_block();")
    replace(app, "static void update_focus_target(void)\n{",
            "static void update_focus_target(void)\n{\n#if CONFIG_BRICO_SNAKE\n\tupdate_ptt_block();\n#endif")
    replace(app, "void ui_push(uint8_t scr, uint16_t arg)\n{",
            "void ui_push(uint8_t scr, uint16_t arg)\n{\n#if CONFIG_BRICO_SNAKE\n"
            "\tif (scr == SCR_BRICO_SNAKE && (ptt_held || view == NULL || view->state == RS_TX))\n\t\treturn;\n"
            "\tif (scr == SCR_BRICO_SNAKE)\n\t\tui_svc_ptt_block(true);\n#endif")
    replace(app, "\tui_st.now_ms = now_ms;",
            "\tui_st.now_ms = now_ms;\n#if CONFIG_BRICO_SNAKE\n"
            "\tif (stack[sp].scr == SCR_BRICO_SNAKE)\n\t\tui_snake_tick(now_ms);\n#endif")
    menus = "core/ui/ui_menus.c"
    menu_source = (root / menus).read_text(encoding="utf-8")
    if "T_BRICO_SNAKE, T_COUNT" not in menu_source:
        end = re.search(r",\s*T_COUNT\s*\};", menu_source)
        if end is None:
            raise SystemExit("Tools enum terminator not found")
        replace(menus, end[0], ", T_BRICO_SNAKE, T_COUNT };")
    replace(menus, "static bool tool_shown(uint16_t i)\n{",
            "static bool tool_shown(uint16_t i)\n{\n\tif (i == T_BRICO_SNAKE)\n\t\treturn CONFIG_BRICO_SNAKE;")
    if "last = (uint16_t)(i + 1u);" in menu_source:
        replace(menus, "last = (uint16_t)(i + 1u);",
                "if (i != T_BRICO_SNAKE)\n\t\t\t\tlast = (uint16_t)(i + 1u);")
    item = "uint16_t i = tools_row(row);\n\tif (i >= T_COUNT)\n\t\treturn;"
    replace(menus, item, item +
            '\n\tif (i == T_BRICO_SNAKE) {\n\t\tit->num = 0;\n'
            '\t\tstr_copy(it->label, sizeof it->label, "Snake");\n\t\treturn;\n\t}')
    if "case T_BRICO_SNAKE: ui_push" not in menu_source:
        select = re.search(
            r"\bstatic\s+void\s+tools_select\s*\(\s*uint16_t\s+row\s*,\s*bool\s+hold\s*\)\s*\{",
            menu_source,
        )
        if select is None:
            raise SystemExit("Tools select handler not found")
        replace(menus, select[0], select[0] +
                "\n#if CONFIG_BRICO_SNAKE\n\tswitch (tools_row(row)) {\n"
                "\tcase T_BRICO_SNAKE: ui_push(SCR_BRICO_SNAKE, 0); return;\n"
                "\tdefault: break;\n\t}\n#endif")
    replace(menus, "\t[SCR_TOOLS] = &tools_screen,",
            "#if CONFIG_BRICO_SNAKE\n\t[SCR_BRICO_SNAKE] = &ui_snake_screen,\n#endif\n\t[SCR_TOOLS] = &tools_screen,")
    module = Path(__file__).resolve().parents[1] / "radiofoundry/ui_snake.c"
    updates[root / "core/ui/ui_snake.c"] = module.read_text(encoding="utf-8")
    notice = "// Copyright (c) 2026 The RadioFoundry Authors\n"
    credit = "// Copyright (c) 2026 BricoHams\n"
    for path, source in updates.items():
        if notice in source and credit not in source:
            source = source.replace(notice, notice + credit, 1)
        path.write_text(source, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    install(Path(sys.argv[1]))
