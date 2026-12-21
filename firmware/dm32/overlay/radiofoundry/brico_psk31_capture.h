// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// PSK31 receive between the radio task (FM audio in) and the UI (text out). One writer, one reader each side.
#ifndef BRICO_PSK31_CAPTURE_H
#define BRICO_PSK31_CAPTURE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// UI side. A new generation (not 0) starts listening on the carrier; 0 stops it
void brico_psk31_request(uint32_t generation, uint16_t carrier_hz);
// Decoded characters since the last read, oldest first; a reader too slow loses the oldest
size_t brico_psk31_read(char *out, size_t max);

// Radio task side, from the FM receive audio (8 kHz)
bool brico_psk31_listening(void);
void brico_psk31_gap(void);	// the audio restarted: the next sample is not the last one's neighbour
void brico_psk31_pcm(const int16_t *samples, uint16_t count);

#endif
