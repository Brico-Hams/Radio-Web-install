// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
#include "brico_sstv.h"
#include <string.h>

enum { RATE = 8000, SYMBOL = 240, LINE = 1200, PORCH = 24, Y_SCAN = 704 };

void brico_sstv_reset(brico_sstv_t *d)
{
	memset(d, 0, sizeof *d);
}

static uint16_t frequency(brico_sstv_t *d, int16_t sample)
{
	if (d->previous < 0 && sample >= 0) {
		const int rise = (int)sample - d->previous;
		const uint32_t crossing = d->clock * 256u - (unsigned)sample * 256u / (unsigned)rise;
		const uint32_t period = crossing - d->crossing;
		d->crossing = crossing;
		if (d->crossed)
			d->hz = period >= 700u && period <= 2500u ? (uint16_t)(RATE * 256u / period) : 0;
		d->crossed = true;
	} else if (d->clock * 256u - d->crossing > 2500u) {
		d->hz = 0;
	}
	d->previous = sample;
	return d->hz;
}

static void vis(brico_sstv_t *d, uint16_t hz)
{
	const uint32_t elapsed = d->clock - d->vis_start;
	const uint32_t within = elapsed % SYMBOL;
	if (within >= 60u && within < 180u && hz != 0) {
		d->vis_sum += hz < 1150u ? 1u : (hz > 1250u ? 2u : 0u);
		d->vis_count++;
	}
	if (within != SYMBOL - 1u)
		return;
	const unsigned average = d->vis_count ? d->vis_sum * 100u / d->vis_count : 300u;
	const unsigned bit = average >= 60u && average <= 140u;
	const bool valid = d->vis_count >= 90u;
	if (!valid || ((d->vis_index == 0 || d->vis_index == 9) && average > 35u) ||
	    (d->vis_index > 0 && d->vis_index < 9 && (average < 60u || average > 225u))) {
		d->reading_vis = false;
		d->armed = 0;
		return;
	}
	if (d->vis_index > 0 && d->vis_index < 9 && bit)
		d->vis_bits |= (uint8_t)(1u << (d->vis_index - 1u));
	d->vis_count = d->vis_sum = 0;
	// Robot 36: mode 8 (LSB first), followed by an even-parity bit.
	if (d->vis_index++ == 9) {
		d->reading_vis = false;
		d->receiving = d->vis_bits == 0x88u;
		d->expected_sync = d->clock + 1u;
		d->line = d->row = 0;
		d->scanning = false;
		d->armed = 0;
	}
}

static void pixel(brico_sstv_t *d, uint16_t hz)
{
	const unsigned offset = PORCH + ((2u * d->column + 1u) * Y_SCAN) / (2u * SSTV_WIDTH);
	if (d->clock - d->line_start < offset)
		return;
	const unsigned gray = hz <= 1500 ? 0u : (hz >= 2300 ? 15u : ((hz - 1500u) * 15u + 400u) / 800u);
	uint8_t *p = &d->pixels[d->row][d->column / 2u];
	if ((d->column & 1u) == 0)
		*p = (uint8_t)(gray << 4);
	else
		*p |= (uint8_t)gray;
	if (++d->column == SSTV_WIDTH) {
		d->scanning = false;
		if (++d->row == SSTV_HEIGHT)
			d->ready = true;
	}
}

void brico_sstv_sample(brico_sstv_t *d, int16_t pcm)
{
	if (d->ready)
		return;
	d->clock++;
	const uint16_t hz = frequency(d, pcm);
	const uint8_t tone = hz >= 1150 && hz <= 1250 ? 1 : (hz >= 1840 && hz <= 1960 ? 2 : 0);
	if (tone != d->tone) {
		const uint32_t length = d->clock - d->run_start;
		if (d->tone == 2 && length >= 1600u)
			d->leader_end = d->clock;
		if (!d->receiving && !d->reading_vis && d->leader_end != 0 && tone == 1 &&
		    d->clock - d->leader_end <= 18u)
			d->armed = 1;
		if (d->receiving && d->tone == 1) {
			const int32_t skew = (int32_t)(d->run_start - d->expected_sync);
			// VIS stop and the first sync can share the same 1200 Hz run.
			const bool first = d->line == 0 && length >= 60u && skew >= -270 && skew <= 18;
			const bool next = d->line != 0 && length >= 56u && length <= 86u && skew >= -18 && skew <= 18;
			if (first || next) {
				const uint32_t start = first ? d->clock - 72u : d->run_start;
				d->expected_sync = start + LINE;
				d->line_start = d->clock;
				d->column = 0;
				d->scanning = (d->line++ % 4u) == 0;
			}
		}
		if (d->armed && tone != 1)
			d->armed = 0;
		d->tone = tone;
		d->run_start = d->clock;
	}
	if (d->armed && d->clock - d->run_start >= 160u) {
		d->reading_vis = true;
		d->vis_start = d->run_start;
		d->vis_bits = d->vis_index = 0;
		d->vis_count = d->vis_sum = 0;
		// The first symbol was already identified as a continuous 1200 Hz run.
		d->vis_count = 100;
		d->armed = 0;
	}
	if (d->reading_vis)
		vis(d, hz);
	if (d->receiving && (int32_t)(d->clock - d->expected_sync) > 105) {
		d->receiving = d->scanning = false;
	}
	if (d->scanning)
		pixel(d, hz);
}
