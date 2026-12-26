#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 BricoHams
"""Extend the tested Snake overlay with three local Tools applications."""
from pathlib import Path
import sys

from install_radiofoundry_snake import install as install_snake


def install(root):
    menus = root / "core/ui/ui_menus.c"
    if "case T_BRICO_SNAKE: ui_push" not in menus.read_text(encoding="utf-8"):
        install_snake(root)

    updates = {}

    def replace(name, old, new):
        path = root / "core/ui" / name
        source = updates.get(path)
        if source is None:
            source = path.read_text(encoding="utf-8")
        if new in source:
            return
        if source.count(old) != 1:
            raise SystemExit(f"Unexpected RadioFoundry file: {path.name}: {old!r}")
        updates[path] = source.replace(old, new)

    replace("ui_nav.h", "void ui_snake_tick(uint32_t now);",
            "void ui_snake_tick(uint32_t now);\n"
            "void ui_brico_extra_reset(void);\nvoid ui_brico_extra_tick(uint32_t now);\n"
            "bool ui_brico_extra_key(const input_event_t *ev);\nvoid ui_brico_extra_draw(void);")
    replace("ui_menus.c", "T_BRICO_SNAKE, T_COUNT",
            "T_BRICO_SNAKE, T_BRICO_RESISTOR, T_BRICO_PLASMA, T_BRICO_CUBE, T_COUNT")
    replace("ui_menus.c", "if (i == T_BRICO_SNAKE)\n\t\treturn CONFIG_BRICO_SNAKE;",
            "if (i >= T_BRICO_SNAKE && i < T_COUNT)\n\t\treturn CONFIG_BRICO_SNAKE;")
    if "last = (uint16_t)(i + 1u);" in menus.read_text(encoding="utf-8"):
        replace("ui_menus.c", "if (i != T_BRICO_SNAKE)", "if (i < T_BRICO_SNAKE)")
    prefix = 'if (i == T_BRICO_SNAKE) {\n\t\t'
    if prefix + "it->num = 0;" in menus.read_text(encoding="utf-8"):
        prefix += 'it->num = 0;\n\t\t'
    replace("ui_menus.c", prefix + 'str_copy(it->label, sizeof it->label, "Snake");',
            'if (i >= T_BRICO_SNAKE) {\n\t\tit->num = 0;\n'
            '\t\tstatic const char *const apps[] = { "Snake", "Resistor", "Plasma", "Cube3D" };\n'
            '\t\tstr_copy(it->label, sizeof it->label, apps[i - T_BRICO_SNAKE]);')
    handler = "case T_BRICO_SNAKE: ui_push(SCR_BRICO_SNAKE, 0); "
    end = "return;" if (handler + "return;") in menus.read_text(encoding="utf-8") else "break;"
    replace("ui_menus.c", handler + end,
            handler + end + "\n" +
            "\n".join(f"\tcase T_BRICO_{name}: ui_push(SCR_BRICO_SNAKE, {index}); {end}"
                      for index, name in enumerate(("RESISTOR", "PLASMA", "CUBE"), 1)))
    replace("ui_snake.c", "static void reset(void)\n{", "static void reset(void)\n{\n\tui_brico_extra_reset();")
    replace("ui_snake.c", "void ui_snake_tick(uint32_t now)\n{",
            "void ui_snake_tick(uint32_t now)\n{\n\tif (ui_frame()->arg != 0) {\n"
            "\t\tui_brico_extra_tick(now);\n\t\treturn;\n\t}")
    replace("ui_snake.c", "static bool key(const input_event_t *ev)\n{",
            "static bool key(const input_event_t *ev)\n{\n"
            "\tif (ui_frame()->arg != 0)\n\t\treturn ui_brico_extra_key(ev);")
    replace("ui_snake.c", "static void board(void)\n{", "static void board(void)\n{\n"
            "\tif (ui_frame()->arg != 0) {\n\t\tui_brico_extra_draw();\n\t\treturn;\n\t}")
    replace("ui_snake.c", 'static const char *hint(void) { return "OK Play   Back Exit"; }',
            'static const char *hint(void) { return ui_frame()->arg == 0 ? "OK Play   Back Exit" : "Back Exit"; }')
    replace("ui_snake.c", 'static const char *title(void) { return "Snake"; }',
            'static const char *title(void)\n{\n'
            '\tstatic const char *const titles[] = { "Snake", "Resistor", "Plasma", "Cube3D", "SSTV", "PSK31" };\n'
            '\treturn titles[ui_frame()->arg < 6 ? ui_frame()->arg : 0];\n}')
    module = Path(__file__).resolve().parents[1] / "radiofoundry/ui_brico_extra.c"
    updates[root / "core/ui/ui_brico_extra.c"] = module.read_text(encoding="utf-8")
    for path, source in updates.items():
        path.write_text(source, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    install(Path(sys.argv[1]))
