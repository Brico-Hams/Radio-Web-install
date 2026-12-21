// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
#ifndef BRICO_SSTV_H
#define BRICO_SSTV_H

#include <stdbool.h>
#include <stdint.h>

enum { SSTV_WIDTH = 80, SSTV_HEIGHT = 60 };

typedef struct {
	uint8_t pixels[SSTV_HEIGHT][SSTV_WIDTH / 2];
	uint32_t clock, crossing, run_start, leader_end, vis_start, expected_sync, line_start;
	uint16_t hz, vis_sum, vis_count;
	int16_t previous;
	uint8_t tone, armed, vis_bits, vis_index, row, column;
	uint16_t line;
	bool crossed, reading_vis, receiving, scanning, ready;
} brico_sstv_t;

void brico_sstv_reset(brico_sstv_t *d);
void brico_sstv_sample(brico_sstv_t *d, int16_t pcm);

void brico_sstv_request(uint32_t generation);
const brico_sstv_t *brico_sstv_image(uint32_t generation);
void brico_sstv_gap(void);
// A request still waiting for its picture (radio task: keeps the FM receive audio on)
bool brico_sstv_listening(void);
void brico_sstv_pcm(const int16_t *samples, uint16_t count);

#endif
