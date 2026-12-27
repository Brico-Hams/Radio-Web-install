// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// Tools > PSK31: receive only, from the FM audio of the current frequency. OK listens or stops, Up/Down move the
// audio carrier the decoder looks for in 50 Hz steps.
#include "config.h"
#if CONFIG_BRICO_PSK31
#include <string.h>
#include "ui_nav.h"
#include "gfx.h"
#include "radio/brico_psk31.h"
#include "radio/brico_psk31_capture.h"

#define LINES	8
#define COLS	40
#define HZ_MIN	500u
#define HZ_MAX	2500u
#define HZ_STEP	50u

static char lines[LINES][COLS + 1];
static uint8_t last;		// the line being written
static uint32_t generation;
static uint16_t carrier = PSK31_DEFAULT_CARRIER_HZ;
static bool listening;

static void start(void)
{
	if (++generation == 0)
		generation++;
	brico_psk31_request(generation, carrier);
	listening = true;
}

static void stop(void)
{
	if (!listening)
		return;
	brico_psk31_request(0, carrier);
	listening = false;
}

static unsigned columns(void)
{
	const int w = gfx_text_width(ui_layout.tiny, "M");
	const int n = w > 0 ? (gfx_width() - 28) / w : COLS;
	return n < 8 ? 8u : n > COLS ? COLS : (unsigned)n;
}

static void new_line(void)
{
	if (last + 1u < LINES) {
		last++;
	} else {
		memmove(lines[0], lines[1], sizeof lines - sizeof lines[0]);
	}
	lines[last][0] = '\0';
}

static void put(char c, unsigned cols)
{
	if (c == '\r')
		return;
	size_t len = strlen(lines[last]);
	if (c == '\n' || len >= cols) {
		new_line();
		len = 0;
		if (c == '\n')
			return;
	}
	lines[last][len] = c;
	lines[last][len + 1] = '\0';
}

bool ui_brico_psk31_key(const input_event_t *ev)
{
	if (ev->gesture != GESTURE_PRESS)
		return false;
	if (ev->action == ACT_SELECT) {
		if (listening)
			stop();
		else
			start();
	} else if (ev->action == ACT_NAV_UP || ev->action == ACT_NAV_DOWN) {
		if (ev->action == ACT_NAV_UP && carrier + HZ_STEP <= HZ_MAX)
			carrier = (uint16_t)(carrier + HZ_STEP);
		else if (ev->action == ACT_NAV_DOWN && carrier >= HZ_MIN + HZ_STEP)
			carrier = (uint16_t)(carrier - HZ_STEP);
		if (listening)
			start();	// the decoder starts over on the new carrier
	} else {
		return false;
	}
	ui_dirty();
	return true;
}

void ui_brico_psk31_tick(bool visible)
{
	char text[32];
	size_t n;
	if (!visible) {
		stop();
		return;
	}
	if (!listening)
		return;
	const unsigned cols = columns();
	bool got = false;
	while ((n = brico_psk31_read(text, sizeof text)) > 0) {
		for (size_t i = 0; i < n; i++)
			put(text[i], cols);
		got = true;
	}
	if (got)
		ui_dirty();
}

void ui_brico_psk31_draw(void)
{
	const int x = 14, y = ui_brico_top;
	const int dy = ui_layout.tiny->h + 3;
	char title[24] = "PSK31 RX ";
	char *p = title + strlen(title);
	unsigned hz = carrier;
	char digits[6];
	int nd = 0;
	do {
		digits[nd++] = (char)('0' + hz % 10u);
		hz /= 10u;
	} while (hz);
	while (nd)
		*p++ = digits[--nd];
	strcpy(p, " Hz");
	gfx_text(ui_layout.tiny, x, y, title, ui_col.fg);
	gfx_text(ui_layout.tiny, x, y + dy, ui_view()->ch.mode != RADIO_MODE_FM ? "Needs an FM channel" :
		 listening ? "Listening (FM)  OK Stop" : "OK Listen  Up/Down Hz", ui_col.fg);
	int rows = (ui_layout.hint_y - (y + 2 * dy)) / dy;
	if (rows > LINES)
		rows = LINES;
	if (rows <= 0)
		return;
	const int first = (int)last + 1 - rows;
	for (int i = first < 0 ? 0 : first, row = 0; i <= (int)last; i++, row++)
		gfx_text(ui_layout.tiny, x, y + (2 + row) * dy, lines[i], ui_col.focus);
}
#endif
