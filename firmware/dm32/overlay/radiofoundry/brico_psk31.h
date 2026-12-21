// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// PSK31 (BPSK, 31.25 baud, Varicode) on 8 kHz PCM, integer only: no heap, no libm, no RTOS calls.
#ifndef BRICO_PSK31_H
#define BRICO_PSK31_H

#include <stddef.h>
#include <stdint.h>

#define PSK31_RATE_HZ		8000
#define PSK31_BAUD_X100		3125
#define PSK31_SYMBOL_SAMPLES	256	// 8000 / 31.25
#define PSK31_DEFAULT_CARRIER_HZ 1000
#define PSK31_PREAMBLE_SYMBOLS	32	// phase reversals before the text
#define PSK31_POSTAMBLE_SYMBOLS	32	// steady carrier after it (about one second)

// Text to Varicode, one bit per byte (0 or 1), each character followed by its "00" separator. Writes whole
// characters only; bytes above 127 are skipped. Returns the number of bits written.
size_t psk31_varicode_encode(const char *text, uint8_t *bits, size_t max_bits);

typedef struct {
	uint32_t phase, step;
	const uint8_t *bits;
	size_t nbits, symbol;		// symbol counts preamble, bits and postamble
	uint16_t sample;		// within the symbol
	int8_t sign;
	uint8_t cur;			// the current symbol's bit
} psk31_tx_t;

void psk31_tx_init(psk31_tx_t *tx, uint16_t carrier_hz, const uint8_t *bits, size_t nbits);
// Up to max samples of the transmission; 0 once it has all been rendered
size_t psk31_tx_render(psk31_tx_t *tx, int16_t *pcm, size_t max);

#define PSK31_RX_AVG	128
typedef struct {
	uint32_t phase, step;
	int32_t ring_i[PSK31_RX_AVG], ring_q[PSK31_RX_AVG];
	int32_t sum_i, sum_q;
	uint16_t ring_at, sample;
	uint32_t energy[16];		// per 16-sample slice of the symbol: where the reversals dip
	int32_t last_i, last_q;
	uint16_t quality;		// Q8 running share of clean symbol decisions, the squelch
	uint16_t code, code_len;	// Varicode bits since the last separator
	uint8_t zeros;
} psk31_rx_t;

void psk31_rx_init(psk31_rx_t *rx, uint16_t carrier_hz);
// Feeds n samples; writes decoded printable characters (and CR, LF) to out, at most max. Returns how many.
size_t psk31_rx_feed(psk31_rx_t *rx, const int16_t *pcm, size_t n, char *out, size_t max);

#endif
