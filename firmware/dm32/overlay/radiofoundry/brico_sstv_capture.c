// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
#include "config.h"
#if CONFIG_BRICO_SSTV
#include "brico_sstv.h"

// UI owns requests; the radio task owns decoding. The image is immutable
// from publication until the UI submits its next request.
static brico_sstv_t decoder;
static uint32_t request, published;
static uint32_t current;

void brico_sstv_request(uint32_t generation)
{
	__atomic_store_n(&request, generation, __ATOMIC_RELEASE);
}

const brico_sstv_t *brico_sstv_image(uint32_t generation)
{
	return generation != 0 && __atomic_load_n(&published, __ATOMIC_ACQUIRE) == generation ?
	       &decoder : 0;
}

bool brico_sstv_listening(void)
{
	const uint32_t generation = __atomic_load_n(&request, __ATOMIC_ACQUIRE);
	return generation != 0 && __atomic_load_n(&published, __ATOMIC_ACQUIRE) != generation;
}

void brico_sstv_gap(void)
{
	if (current != 0 && !decoder.ready)
		brico_sstv_reset(&decoder);
}

void brico_sstv_pcm(const int16_t *samples, uint16_t count)
{
	const uint32_t generation = __atomic_load_n(&request, __ATOMIC_ACQUIRE);
	if (generation == 0)
		return;
	if (generation != current) {
		brico_sstv_reset(&decoder);
		current = generation;
	}
	if (decoder.ready)
		return;
	for (uint16_t i = 0; i < count && !decoder.ready; i++)
		brico_sstv_sample(&decoder, samples[i]);
	if (decoder.ready)
		__atomic_store_n(&published, generation, __ATOMIC_RELEASE);
}
#endif
