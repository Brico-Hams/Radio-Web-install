// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// PSK31 modem (brico_psk31.h). Varicode after G3PLX's published table; codes are stored as their bit pattern,
// most significant 1 first.
#include "brico_psk31.h"

static const uint16_t VARICODE[128] = {
	0x2AB, 0x2DB, 0x2ED, 0x377, 0x2EB, 0x35F, 0x2EF, 0x2FD,
	0x2FF, 0x0EF, 0x01D, 0x36F, 0x2DD, 0x01F, 0x375, 0x3AB,
	0x2F7, 0x2F5, 0x3AD, 0x3AF, 0x35B, 0x36B, 0x36D, 0x357,
	0x37B, 0x37D, 0x3B7, 0x355, 0x35D, 0x3BB, 0x2FB, 0x37F,
	0x001, 0x1FF, 0x15F, 0x1F5, 0x1DB, 0x2D5, 0x2BB, 0x17F,
	0x0FB, 0x0F7, 0x16F, 0x1DF, 0x075, 0x035, 0x057, 0x1AF,
	0x0B7, 0x0BD, 0x0ED, 0x0FF, 0x177, 0x15B, 0x16B, 0x1AD,
	0x1AB, 0x1B7, 0x0F5, 0x1BD, 0x1ED, 0x055, 0x1D7, 0x2AF,
	0x2BD, 0x07D, 0x0EB, 0x0AD, 0x0B5, 0x077, 0x0DB, 0x0FD,
	0x155, 0x07F, 0x1FD, 0x17D, 0x0D7, 0x0BB, 0x0DD, 0x0AB,
	0x0D5, 0x1DD, 0x0AF, 0x06F, 0x06D, 0x157, 0x1B5, 0x15D,
	0x175, 0x17B, 0x2AD, 0x1F7, 0x1EF, 0x1FB, 0x2BF, 0x16D,
	0x2DF, 0x00B, 0x05F, 0x02F, 0x02D, 0x003, 0x03D, 0x05B,
	0x02B, 0x00D, 0x1EB, 0x0BF, 0x01B, 0x03B, 0x00F, 0x007,
	0x03F, 0x1BF, 0x015, 0x017, 0x005, 0x037, 0x07B, 0x06B,
	0x0DF, 0x05D, 0x1D5, 0x2B7, 0x1BB, 0x2B5, 0x2D7, 0x3B5
};

// sin(2 pi i / 256), Q15: the carrier
static const int16_t SIN256[256] = {
	0, 804, 1608, 2410, 3212, 4011, 4808, 5602, 6393, 7179, 7962, 8739, 9512, 10278, 11039, 11793,
	12539, 13279, 14010, 14732, 15446, 16151, 16846, 17530, 18204, 18868, 19519, 20159, 20787, 21403, 22005, 22594,
	23170, 23731, 24279, 24811, 25329, 25832, 26319, 26790, 27245, 27683, 28105, 28510, 28898, 29268, 29621, 29956,
	30273, 30571, 30852, 31113, 31356, 31580, 31785, 31971, 32137, 32285, 32412, 32521, 32609, 32678, 32728, 32757,
	32767, 32757, 32728, 32678, 32609, 32521, 32412, 32285, 32137, 31971, 31785, 31580, 31356, 31113, 30852, 30571,
	30273, 29956, 29621, 29268, 28898, 28510, 28105, 27683, 27245, 26790, 26319, 25832, 25329, 24811, 24279, 23731,
	23170, 22594, 22005, 21403, 20787, 20159, 19519, 18868, 18204, 17530, 16846, 16151, 15446, 14732, 14010, 13279,
	12539, 11793, 11039, 10278, 9512, 8739, 7962, 7179, 6393, 5602, 4808, 4011, 3212, 2410, 1608, 804,
	0, -804, -1608, -2410, -3212, -4011, -4808, -5602, -6393, -7179, -7962, -8739, -9512, -10278, -11039, -11793,
	-12539, -13279, -14010, -14732, -15446, -16151, -16846, -17530, -18204, -18868, -19519, -20159, -20787, -21403, -22005, -22594,
	-23170, -23731, -24279, -24811, -25329, -25832, -26319, -26790, -27245, -27683, -28105, -28510, -28898, -29268, -29621, -29956,
	-30273, -30571, -30852, -31113, -31356, -31580, -31785, -31971, -32137, -32285, -32412, -32521, -32609, -32678, -32728, -32757,
	-32767, -32757, -32728, -32678, -32609, -32521, -32412, -32285, -32137, -31971, -31785, -31580, -31356, -31113, -30852, -30571,
	-30273, -29956, -29621, -29268, -28898, -28510, -28105, -27683, -27245, -26790, -26319, -25832, -25329, -24811, -24279, -23731,
	-23170, -22594, -22005, -21403, -20787, -20159, -19519, -18868, -18204, -17530, -16846, -16151, -15446, -14732, -14010, -13279,
	-12539, -11793, -11039, -10278, -9512, -8739, -7962, -7179, -6393, -5602, -4808, -4011, -3212, -2410, -1608, -804
};

// cos(pi i / 256), Q15: the envelope through a phase reversal
static const int16_t ENV256[256] = {
	32767, 32765, 32757, 32745, 32728, 32705, 32678, 32646, 32609, 32567, 32521, 32469, 32412, 32351, 32285, 32213,
	32137, 32057, 31971, 31880, 31785, 31685, 31580, 31470, 31356, 31237, 31113, 30985, 30852, 30714, 30571, 30424,
	30273, 30117, 29956, 29791, 29621, 29447, 29268, 29085, 28898, 28706, 28510, 28310, 28105, 27896, 27683, 27466,
	27245, 27019, 26790, 26556, 26319, 26077, 25832, 25582, 25329, 25072, 24811, 24547, 24279, 24007, 23731, 23452,
	23170, 22884, 22594, 22301, 22005, 21705, 21403, 21096, 20787, 20475, 20159, 19841, 19519, 19195, 18868, 18537,
	18204, 17869, 17530, 17189, 16846, 16499, 16151, 15800, 15446, 15090, 14732, 14372, 14010, 13645, 13279, 12910,
	12539, 12167, 11793, 11417, 11039, 10659, 10278, 9896, 9512, 9126, 8739, 8351, 7962, 7571, 7179, 6786,
	6393, 5998, 5602, 5205, 4808, 4410, 4011, 3612, 3212, 2811, 2410, 2009, 1608, 1206, 804, 402,
	0, -402, -804, -1206, -1608, -2009, -2410, -2811, -3212, -3612, -4011, -4410, -4808, -5205, -5602, -5998,
	-6393, -6786, -7179, -7571, -7962, -8351, -8739, -9126, -9512, -9896, -10278, -10659, -11039, -11417, -11793, -12167,
	-12539, -12910, -13279, -13645, -14010, -14372, -14732, -15090, -15446, -15800, -16151, -16499, -16846, -17189, -17530, -17869,
	-18204, -18537, -18868, -19195, -19519, -19841, -20159, -20475, -20787, -21096, -21403, -21705, -22005, -22301, -22594, -22884,
	-23170, -23452, -23731, -24007, -24279, -24547, -24811, -25072, -25329, -25582, -25832, -26077, -26319, -26556, -26790, -27019,
	-27245, -27466, -27683, -27896, -28105, -28310, -28510, -28706, -28898, -29085, -29268, -29447, -29621, -29791, -29956, -30117,
	-30273, -30424, -30571, -30714, -30852, -30985, -31113, -31237, -31356, -31470, -31580, -31685, -31785, -31880, -31971, -32057,
	-32137, -32213, -32285, -32351, -32412, -32469, -32521, -32567, -32609, -32646, -32678, -32705, -32728, -32745, -32757, -32765
};

#define TX_LEVEL	22938	// 0.7 full scale, Q15

static uint8_t code_len(uint16_t code)
{
	uint8_t n = 0;
	while (code >> n)
		n++;
	return n;
}

size_t psk31_varicode_encode(const char *text, uint8_t *bits, size_t max_bits)
{
	size_t n = 0;
	for (; *text; text++) {
		uint8_t c = (uint8_t)*text;
		if (c > 127)
			continue;
		uint16_t code = VARICODE[c];
		uint8_t len = code_len(code);
		if (n + len + 2u > max_bits)
			break;
		for (int b = len - 1; b >= 0; b--)
			bits[n++] = (uint8_t)((code >> b) & 1u);
		bits[n++] = 0;
		bits[n++] = 0;
	}
	return n;
}

static uint32_t carrier_step(uint16_t hz)
{
	return (uint32_t)(((uint64_t)hz << 32) / PSK31_RATE_HZ);
}

void psk31_tx_init(psk31_tx_t *tx, uint16_t carrier_hz, const uint8_t *bits, size_t nbits)
{
	tx->phase = 0;
	tx->step = carrier_step(carrier_hz);
	tx->bits = bits;
	tx->nbits = nbits;
	tx->symbol = 0;
	tx->sample = 0;
	tx->sign = 1;
	tx->cur = 0;
}

static uint8_t tx_bit(const psk31_tx_t *tx, size_t symbol)
{
	if (symbol < PSK31_PREAMBLE_SYMBOLS)
		return 0;
	symbol -= PSK31_PREAMBLE_SYMBOLS;
	return symbol < tx->nbits ? tx->bits[symbol] : 1;
}

size_t psk31_tx_render(psk31_tx_t *tx, int16_t *pcm, size_t max)
{
	const size_t total = PSK31_PREAMBLE_SYMBOLS + tx->nbits + PSK31_POSTAMBLE_SYMBOLS;
	size_t n = 0;
	while (n < max && tx->symbol < total) {
		if (tx->sample == 0)
			tx->cur = tx_bit(tx, tx->symbol);
		// A 0 is a phase reversal: the envelope swings through zero over the symbol; a 1 keeps the phase
		int32_t env = tx->cur ? 32767 : ENV256[tx->sample];
		int32_t s = (int32_t)SIN256[tx->phase >> 24] * env >> 15;
		pcm[n++] = (int16_t)((tx->sign * s * TX_LEVEL) >> 15);
		tx->phase += tx->step;
		if (++tx->sample == PSK31_SYMBOL_SAMPLES) {
			tx->sample = 0;
			if (!tx->cur)
				tx->sign = (int8_t)-tx->sign;
			tx->symbol++;
		}
	}
	return n;
}

void psk31_rx_init(psk31_rx_t *rx, uint16_t carrier_hz)
{
	*rx = (psk31_rx_t){ 0 };
	rx->step = carrier_step(carrier_hz);
}

static char varicode_char(uint16_t code)
{
	for (int c = 0; c < 128; c++)
		if (VARICODE[c] == code)
			return (char)c;
	return 0;
}

#define QUALITY_OPEN	200	// about 78 % clean decisions (Q8)

// One symbol decision: 1 = no reversal; updates the squelch from how close the two vectors are to (anti)parallel
static int symbol_bit(psk31_rx_t *rx, int32_t i, int32_t q)
{
	int64_t dot = (int64_t)i * rx->last_i + (int64_t)q * rx->last_q;
	int64_t e1 = (int64_t)i * i + (int64_t)q * q;
	int64_t e2 = (int64_t)rx->last_i * rx->last_i + (int64_t)rx->last_q * rx->last_q;
	rx->last_i = i;
	rx->last_q = q;
	// Clean when cos^2 of the angle between them is above 0.72, compared without division in 2^-16 steps
	int clean = 0;
	if (e1 > (1 << 12) && e2 > (1 << 12)) {
		int64_t a = e1 >> 16, b = e2 >> 16, d = dot >> 16;
		clean = d * d * 100 > a * b * 72;
	}
	rx->quality = (uint16_t)(rx->quality + (((clean ? 256 : 0) - (int32_t)rx->quality) >> 3));
	return dot >= 0;
}

static size_t varicode_bit(psk31_rx_t *rx, int bit, char *out, size_t max)
{
	if (bit) {
		rx->zeros = 0;
		if (rx->code_len < 12) {
			rx->code = (uint16_t)((rx->code << 1) | 1u);
			rx->code_len++;
		} else {
			rx->code = 0;	// a long run of 1s: the steady carrier, not a character
			rx->code_len = 0;
		}
		return 0;
	}
	if (++rx->zeros == 1) {
		rx->code = (uint16_t)(rx->code << 1);
		rx->code_len++;
		return 0;
	}
	// "00": the character is the bits before the first of the two zeros
	uint16_t code = (uint16_t)(rx->code >> 1);
	rx->code = 0;
	rx->code_len = 0;
	rx->zeros = 0;
	if (code == 0 || max == 0 || rx->quality < QUALITY_OPEN)
		return 0;
	char c = varicode_char(code);
	if ((c >= 32 && c < 127) || c == '\n' || c == '\r') {
		*out = c;
		return 1;
	}
	return 0;
}

size_t psk31_rx_feed(psk31_rx_t *rx, const int16_t *pcm, size_t n, char *out, size_t max)
{
	size_t got = 0;
	for (size_t k = 0; k < n; k++) {
		uint8_t idx = (uint8_t)(rx->phase >> 24);
		int32_t i = (int32_t)pcm[k] * SIN256[idx] >> 15;
		int32_t q = (int32_t)pcm[k] * SIN256[(uint8_t)(idx + 64u)] >> 15;
		rx->phase += rx->step;
		// Half a symbol of moving average: rejects the 2f mixing product and most of the band
		rx->sum_i += i - rx->ring_i[rx->ring_at];
		rx->sum_q += q - rx->ring_q[rx->ring_at];
		rx->ring_i[rx->ring_at] = i;
		rx->ring_q[rx->ring_at] = q;
		rx->ring_at = (uint16_t)((rx->ring_at + 1u) % PSK31_RX_AVG);
		int32_t bi = rx->sum_i >> 7, bq = rx->sum_q >> 7;

		uint8_t slice = (uint8_t)(rx->sample >> 4);
		rx->energy[slice] += (uint32_t)(((int64_t)bi * bi + (int64_t)bq * bq) >> 12);
		// Sample half a symbol after the deepest dip (a reversal's zero crossing)
		uint8_t dip = 0;
		for (uint8_t s = 1; s < 16; s++)
			if (rx->energy[s] < rx->energy[dip])
				dip = s;
		uint16_t when = (uint16_t)(((dip * 16u + 8u) + PSK31_SYMBOL_SAMPLES / 2u) % PSK31_SYMBOL_SAMPLES);
		if (rx->sample == when)
			got += varicode_bit(rx, symbol_bit(rx, bi, bq), out + got, max - got);
		if (++rx->sample == PSK31_SYMBOL_SAMPLES) {
			rx->sample = 0;
			for (uint8_t s = 0; s < 16; s++)
				rx->energy[s] -= rx->energy[s] >> 3;
		}
	}
	return got;
}
