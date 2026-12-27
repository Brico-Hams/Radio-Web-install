// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
#include "config.h"
#if CONFIG_BRICO_SSTV
#include "ui_nav.h"
#include "gfx.h"
#include "radio/brico_sstv.h"

#if defined(CONFIG_CW) && CONFIG_CW
#define SSTV_BY_CW 1
#define SSTV_REFUSED() (ui_view()->cw.refused)
#else
#define SSTV_BY_CW 0
#define SSTV_REFUSED() false
#endif

static uint32_t generation;
static bool listening, received;

static void stop(void)
{
	if (!listening)
		return;
	brico_sstv_request(0);
#if SSTV_BY_CW
	radio_req_cw(CW_RX_STOP, 20, 650);
#endif
	listening = false;
}

bool ui_brico_sstv_key(const input_event_t *ev)
{
	if (ev->action != ACT_SELECT || ev->gesture != GESTURE_PRESS)
		return false;
	if (listening) {
		stop();
	} else {
		if (++generation == 0)
			generation++;
		received = false;
		brico_sstv_request(generation);
#if SSTV_BY_CW
		radio_req_cw(CW_RX_START, 20, 650);
#endif
		listening = true;
	}
	ui_dirty();
	return true;
}

void ui_brico_sstv_tick(bool visible)
{
	if (!visible) {
		stop();
		received = false;
		return;
	}
	if (listening && (brico_sstv_image(generation) || SSTV_REFUSED())) {
		received = brico_sstv_image(generation) != 0;
		stop();
		ui_dirty();
	}
}

void ui_brico_sstv_draw(void)
{
	const int y = ui_brico_top;
	const brico_sstv_t *frame = received ? brico_sstv_image(generation) : 0;
	gfx_text(ui_layout.tiny, 14, y, "SSTV Robot 36", ui_col.fg);
	if (!frame) {
		const char *status = !SSTV_BY_CW && ui_view()->ch.mode != RADIO_MODE_FM ? "Needs an FM channel" :
				     listening ? (SSTV_BY_CW ? "Waiting for VIS" : "Waiting for VIS (FM)") :
				     SSTV_REFUSED() ? "FM audio unavailable" : "OK Listen";
		gfx_text(ui_layout.tiny, 14, y + ui_layout.tiny->h + 3, status, ui_col.fg);
		return;
	}
	const int zoom = gfx_width() >= 184 ? 2 : 1;
	const int x = (gfx_width() - SSTV_WIDTH * zoom) / 2;
	const int top = y + ui_layout.tiny->h + 5;
	for (unsigned row = 0; row < SSTV_HEIGHT; row++)
		for (unsigned col = 0; col < SSTV_WIDTH; col++) {
			const unsigned pair = frame->pixels[row][col / 2u];
			const unsigned gray = ((col & 1u) ? pair & 15u : pair >> 4) * 17u;
			gfx_fill(x + (int)col * zoom, top + (int)row * zoom, zoom, zoom, RGB565(gray, gray, gray));
		}
}
#endif
