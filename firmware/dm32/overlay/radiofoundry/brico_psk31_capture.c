// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
#include "config.h"
#if CONFIG_BRICO_PSK31
#include "brico_psk31.h"
#include "brico_psk31_capture.h"

// The UI owns the request; the radio task owns the decoder and writes the ring, the UI reads it
#define RING 256u
static psk31_rx_t decoder;
static uint32_t request, current;
static uint16_t carrier = PSK31_DEFAULT_CARRIER_HZ;
static char ring[RING];
static uint32_t head, tail;	// free-running: head written by the radio task, tail by the UI

void brico_psk31_request(uint32_t generation, uint16_t carrier_hz)
{
	__atomic_store_n(&carrier, carrier_hz, __ATOMIC_RELAXED);
	__atomic_store_n(&request, generation, __ATOMIC_RELEASE);
}

size_t brico_psk31_read(char *out, size_t max)
{
	const uint32_t h = __atomic_load_n(&head, __ATOMIC_ACQUIRE);
	size_t n = 0;
	if (h - tail > RING)
		tail = h - RING;	// overrun: keep the newest
	while (tail != h && n < max)
		out[n++] = ring[tail++ % RING];
	return n;
}

bool brico_psk31_listening(void)
{
	return __atomic_load_n(&request, __ATOMIC_ACQUIRE) != 0;
}

void brico_psk31_gap(void)
{
	if (current != 0)
		psk31_rx_init(&decoder, __atomic_load_n(&carrier, __ATOMIC_RELAXED));
}

void brico_psk31_pcm(const int16_t *samples, uint16_t count)
{
	const uint32_t generation = __atomic_load_n(&request, __ATOMIC_ACQUIRE);
	char text[16];
	if (generation == 0) {
		current = 0;
		return;
	}
	if (generation != current) {
		psk31_rx_init(&decoder, __atomic_load_n(&carrier, __ATOMIC_RELAXED));
		current = generation;
	}
	while (count) {
		const uint16_t n = count < 64u ? count : 64u;	// 64 samples give at most one character
		size_t got = psk31_rx_feed(&decoder, samples, n, text, sizeof text);
		uint32_t h = head;
		for (size_t i = 0; i < got; i++)
			ring[h++ % RING] = text[i];
		__atomic_store_n(&head, h, __ATOMIC_RELEASE);
		samples += n;
		count = (uint16_t)(count - n);
	}
}
#endif
