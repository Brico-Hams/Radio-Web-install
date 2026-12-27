# SPDX-License-Identifier: MIT
# Copyright (c) 2026 BricoHams
"""Every BricoHams app draws a whole frame: the frame buffer keeps the last one, so an app that does not clear it
draws over the Tools list (seen on a DM-32UV, 2026-12-23). Runs the installed screen against a fake gfx."""
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

OVERLAY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(OVERLAY / "tools"))
import install_radiofoundry_apps as apps  # noqa: E402

HEADERS = r"""
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
typedef uint16_t color_t;
#define RGB565(r,g,b) ((color_t)((((r)&0xF8)<<8)|(((g)&0xFC)<<3)|((b)>>3)))
typedef struct { int h; } font_t;
typedef struct { int action, gesture; } input_event_t;
enum { ACT_SELECT = 1, ACT_DIGIT_0, ACT_DIGIT_1, ACT_DIGIT_2, ACT_DIGIT_3, ACT_DIGIT_4, ACT_DIGIT_5, ACT_DIGIT_6,
       ACT_DIGIT_7, ACT_DIGIT_8, ACT_DIGIT_9, GESTURE_PRESS, GESTURE_LONG };
typedef struct { uint16_t arg; } ui_frame_t;
typedef struct { const char *name; unsigned flags; const char *(*hint_fn)(void), *(*title)(void);
	void (*enter)(void); bool (*key)(const input_event_t *); void (*draw)(void); } ui_scr_def_t;
#define SF_HINT_FN 0x40u
typedef struct { int v; } radio_view_t;
extern struct layout { int strip_h, hint_y; const font_t *tiny; } ui_layout;
extern struct colors { color_t bg, fg, line, focus; } ui_col;
typedef struct { uint32_t now_ms; } ui_state_t;
extern ui_state_t ui_st;
extern int ui_brico_top;
void ui_dirty(void); ui_frame_t *ui_frame(void); const radio_view_t *ui_view(void);
void gfx_clear(color_t); int gfx_width(void);
void gfx_fill(int,int,int,int,color_t); void gfx_rect(int,int,int,int,color_t); void gfx_pixel(int,int,color_t);
int gfx_text(const font_t *,int,int,const char *,color_t);
int ui_draw_top(const radio_view_t *, const ui_state_t *, const char *, const char *);
void ui_draw_bottom(const ui_state_t *, const char *); void ui_draw_banner(const ui_state_t *);
typedef struct { char *p, *e; } sbuf_t;
static inline void sb_init(sbuf_t *b, char *p, size_t n) { b->p = p; b->e = p + n; *p = 0; }
static inline void sb_str(sbuf_t *b, const char *s) { b->p += snprintf(b->p, (size_t)(b->e - b->p), "%s", s); }
static inline void sb_chr(sbuf_t *b, char c) { char s[2] = { c, 0 }; sb_str(b, s); }
static inline void sb_u32(sbuf_t *b, uint32_t v, int d) { (void)d; b->p += snprintf(b->p, (size_t)(b->e - b->p), "%u", (unsigned)v); }
extern const ui_scr_def_t ui_snake_screen;
void ui_snake_tick(uint32_t); void ui_brico_extra_reset(void); void ui_brico_extra_tick(uint32_t);
bool ui_brico_extra_key(const input_event_t *); void ui_brico_extra_draw(void);
"""

MAIN = r"""
#include "fake.h"
#include <assert.h>
static const font_t font = { 12 };
struct layout ui_layout = { 18, 298, &font }; struct colors ui_col = { 1, 2, 3, 4 }; ui_state_t ui_st;
static ui_frame_t frame; static radio_view_t v;
static int step, body; static const char *title;
enum { NONE, CLEARED, TOP, BODY, BOTTOM, BANNER };
void ui_dirty(void) {} ui_frame_t *ui_frame(void) { return &frame; } const radio_view_t *ui_view(void) { return &v; }
int gfx_width(void) { return 220; }
void gfx_clear(color_t c) { assert(step == NONE && c == ui_col.bg); step = CLEARED; }
int ui_draw_top(const radio_view_t *r, const ui_state_t *s, const char *t, const char *n)
{ (void)r; (void)s; (void)n; assert(step == CLEARED); step = TOP; title = t; return 34; }
static void seen(int x, int y, int w);
static void draws(int y0, int y1)
{ assert(step == TOP || step == BODY); assert(y0 >= 34 && y1 <= ui_layout.hint_y); step = BODY; body++; }
void gfx_fill(int x, int y, int w, int h, color_t c)
{
	(void)c; assert(x >= 0 && x + w <= 220); draws(y, y + h);
	seen(x, y, w);
}
void gfx_rect(int x, int y, int w, int h, color_t c) { gfx_fill(x, y, w, h, c); }
void gfx_pixel(int x, int y, color_t c) { gfx_fill(x, y, 1, 1, c); }
int gfx_text(const font_t *f, int x, int y, const char *t, color_t c) { (void)t; (void)c; draws(y, y + f->h); return x; }
void ui_draw_bottom(const ui_state_t *s, const char *h) { (void)s; assert(step == BODY && h && *h); step = BOTTOM; }
void ui_draw_banner(const ui_state_t *s) { (void)s; assert(step == BOTTOM); step = BANNER; }
static void press(int action, int gesture)
{ const input_event_t ev = { action, gesture }; ui_snake_screen.key(&ev); }
static void step_on(void) { ui_st.now_ms += 230; ui_snake_tick(ui_st.now_ms); }
static int head_x, head_y;	// the last body cell drawn is the head; the food comes after it
static int fills[2][2];
static bool watch;
static void at(int x, int y)
{
	watch = true; step = NONE; body = 0; ui_snake_screen.draw(); watch = false;
	assert(head_x == fills[0][0] + x && head_y == fills[0][1] + y);
}
static void seen(int x, int y, int w)
{
	static int size, px, py;
	if (!watch || w < 4 || w > 40)
		return;
	if (size == 0)
		size = w + 1;	// the first cell drawn
	if (w == size - 1) { px = x; py = y; }
	else if (w == size - 2) { head_x = px / size; head_y = (py - 34) / size; }
}
static void steering(void)
{
	frame.arg = 0;
	ui_snake_screen.enter();
	press(ACT_SELECT, GESTURE_PRESS);
	watch = true; step = NONE; ui_snake_screen.draw(); watch = false;
	fills[0][0] = head_x; fills[0][1] = head_y;	// where it starts, heading right
	press(ACT_DIGIT_2, GESTURE_LONG);	// a key held 0.6 s arrives as a long one, with no press
	step_on(); at(0, -1);
	press(ACT_DIGIT_6, GESTURE_PRESS); press(ACT_DIGIT_8, GESTURE_PRESS);	// right, then down, in one step
	step_on(); at(1, -1);
	step_on(); at(1, 0);
	step_on(); at(1, 1);
	press(ACT_DIGIT_2, GESTURE_PRESS);	// back on itself: ignored
	step_on(); at(1, 2);
}
int main(void)
{
	steering();
	ui_st.now_ms = 0;
	static const char *const want[] = { "Snake", "Resistor", "Plasma", "Cube3D" };
	for (frame.arg = 0; frame.arg < 4; frame.arg++) {
		ui_snake_screen.enter();
		for (int i = 0; i < 20; i++) {	// a whole turn of the animations
			step = NONE; body = 0;
			ui_snake_screen.draw();
			assert(step == BANNER && body > 0 && strcmp(title, want[frame.arg]) == 0);
			ui_st.now_ms += 200;
			ui_snake_tick(ui_st.now_ms);
		}
	}
	return 0;
}
"""


class AppFrameTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which("cc") or shutil.which("gcc"), "no C compiler")
    def test_each_app_clears_and_draws_title_body_hint(self):
        # the installer's edits of ui_snake.c, taken from its own source so the test follows them
        source = (OVERLAY / "radiofoundry/ui_snake.c").read_text(encoding="utf-8")
        calls = []
        code = Path(apps.__file__).read_text(encoding="utf-8")
        for m in re.finditer(r'replace\("ui_snake\.c", (?P<args>.*?)\)\n(?=    \w)', code, re.S):
            calls.append(eval(f"({m['args']})", {"__builtins__": {}}))
        self.assertGreaterEqual(len(calls), 6)
        for old, new in calls:
            self.assertEqual(source.count(old), 1, old)
            source = source.replace(old, new)
        with tempfile.TemporaryDirectory() as work:
            work = Path(work)
            (work / "fake.h").write_text("#pragma once\n#define CONFIG_BRICO_SNAKE 1\n" + HEADERS)
            for name in ("config.h", "ui_nav.h", "gfx.h", "fmt.h", "ui_screens.h"):
                (work / name).write_text('#include "fake.h"\n')
            (work / "ui_snake.c").write_text(source, encoding="utf-8")
            (work / "main.c").write_text(MAIN)
            shutil.copy(OVERLAY / "radiofoundry/ui_brico_extra.c", work)
            exe = work / "app_frame.exe"
            cc = shutil.which("cc") or shutil.which("gcc")
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-o", str(exe), "main.c", "ui_snake.c",
                            "ui_brico_extra.c"], cwd=work, check=True)
            run = subprocess.run([str(exe)], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stderr)


if __name__ == "__main__":
    unittest.main()
