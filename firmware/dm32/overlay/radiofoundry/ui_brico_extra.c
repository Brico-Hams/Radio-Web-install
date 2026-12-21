// SPDX-License-Identifier: MIT
// Copyright (c) 2026 BricoHams
#include "config.h"
#if CONFIG_BRICO_SNAKE
#include "ui_nav.h"
#include "gfx.h"
#include "fmt.h"

static uint32_t last;
static uint8_t phase, band, colors[3];

static const color_t palette[10] = {
	RGB565(24,24,24), RGB565(125,75,35), RGB565(220,40,40), RGB565(245,125,30),
	RGB565(235,205,20), RGB565(35,180,60), RGB565(50,90,225), RGB565(160,60,185),
	RGB565(135,135,135), RGB565(245,245,245)
};
static const char *const names[10] = {
	"Black", "Brown", "Red", "Orange", "Yellow", "Green", "Blue", "Violet", "Gray", "White"
};

void ui_brico_extra_reset(void)
{
	last = ui_st.now_ms;
	phase = band = 0;
	colors[0] = 4;
	colors[1] = 7;
	colors[2] = 2;
}

void ui_brico_extra_tick(uint32_t now)
{
	if (ui_frame()->arg < 2 || now - last < 180u)
		return;
	last = now;
	phase = (uint8_t)((phase + 1u) & 15u);
	ui_dirty();
}

bool ui_brico_extra_key(const input_event_t *ev)
{
	if (ui_frame()->arg != 1 || ev->gesture != GESTURE_PRESS)
		return false;
	if (ev->action == ACT_SELECT) {
		band = (uint8_t)((band + 1u) % 3u);
	} else if (ev->action >= ACT_DIGIT_0 && ev->action <= ACT_DIGIT_9) {
		const uint8_t value = (uint8_t)(ev->action - ACT_DIGIT_0);
		if (band != 0 || value != 0)
			colors[band] = value;
	} else {
		return false;
	}
	ui_dirty();
	return true;
}

static void resistor(int x, int y, int w)
{
	char text[28];
	sbuf_t b;
	sb_init(&b, text, sizeof text);
	sb_u32(&b, 10u * colors[0] + colors[1], 1);
	for (uint8_t i = 0; i < colors[2]; i++)
		sb_chr(&b, '0');
	sb_str(&b, " ohm");
	gfx_text(ui_layout.tiny, x, y, text, ui_col.fg);
	const int dy = ui_layout.tiny->h + 3;
	for (unsigned i = 0; i < 3; i++) {
		const int row = y + (int)(i + 1u) * dy;
		gfx_fill(x, row + 2, 10, dy - 4, palette[colors[i]]);
		gfx_text(ui_layout.tiny, x + 14, row, names[colors[i]], i == band ? ui_col.focus : ui_col.fg);
	}
	gfx_text(ui_layout.tiny, x, y + 4 * dy, w > 140 ? "0-9 Color  OK Next" : "0-9  OK Next", ui_col.fg);
}

static const int8_t sine[16] = {0, 24, 45, 59, 64, 59, 45, 24, 0, -24, -45, -59, -64, -59, -45, -24};

static void plasma(int x, int y, int w, int h)
{
	const int dx = w / 16, dy = h / 12;
	for (unsigned row = 0; row < 12; row++)
		for (unsigned col = 0; col < 16; col++) {
			const int level = 128 + sine[(col + phase) & 15u] + sine[(row + col * 2u - phase) & 15u];
			gfx_fill(x + (int)col * dx, y + (int)row * dy, dx, dy,
				 palette[(unsigned)level * 9u / 256u]);
		}
}

static void edge(int x, int y, int end_x, int end_y)
{
	const int dx = end_x > x ? end_x - x : x - end_x;
	const int dy = end_y > y ? y - end_y : end_y - y;
	const int sx = x < end_x ? 1 : -1;
	const int sy = y < end_y ? 1 : -1;
	int error = dx + dy;
	for (;;) {
		gfx_pixel(x, y, ui_col.fg);
		if (x == end_x && y == end_y)
			return;
		const int doubled = 2 * error;
		if (doubled >= dy) {
			error += dy;
			x += sx;
		}
		if (doubled <= dx) {
			error += dx;
			y += sy;
		}
	}
}

static void cube(int x, int y, int w, int h)
{
	int px[8], py[8];
	const int s = sine[phase], c = sine[(phase + 4u) & 15u];
	const int scale = (w < h ? w : h) / 5;
	for (unsigned i = 0; i < 8; i++) {
		const int a = (i & 1u) ? scale : -scale;
		const int b = (i & 2u) ? scale : -scale;
		const int z = (i & 4u) ? scale : -scale;
		const int depth = (z * c - a * s) / 64;
		px[i] = x + w / 2 + (a * c + z * s) / 64;
		py[i] = y + h / 2 + b + depth / 2;
	}
	for (unsigned corner = 0; corner < 8; corner++)
		for (unsigned axis = 1; axis <= 4; axis <<= 1)
			if ((corner & axis) == 0) {
				const unsigned adjacent = corner | axis;
				edge(px[corner], py[corner], px[adjacent], py[adjacent]);
			}
}

void ui_brico_extra_draw(void)
{
	const unsigned app = ui_frame()->arg;
	const int x = 14, y = ui_layout.strip_h + 5;
	const int w = gfx_width() - 2 * x;
	const int dy = ui_layout.tiny->h + 3;
	const int h = ui_layout.hint_y - y - 2 * dy;
	if (w < 32 || h < 24)
		return;
	static const char *const titles[] = { "", "Resistor", "Plasma", "Cube3D" };
	if (app > 3)
		return;
	gfx_text(ui_layout.tiny, x, y, titles[app], ui_col.fg);
	if (app == 1) {
		resistor(x, y + dy, w);
	} else if (app == 2) {
		plasma(x, y + dy, w, h);
	} else {
		cube(x, y + dy, w, h);
	}
}
#endif
