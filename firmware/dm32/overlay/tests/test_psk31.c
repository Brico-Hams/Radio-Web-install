// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// Host tests for brico_psk31 (RAD-11 Task 4): cc -std=c11 test_psk31.c ../radiofoundry/brico_psk31.c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../radiofoundry/brico_psk31.h"

static int failures;
#define CHECK(cond, ...) do { if (!(cond)) { failures++; printf("FAIL %s:%d: ", __FILE__, __LINE__); \
	printf(__VA_ARGS__); printf("\n"); } } while (0)

static uint32_t seed = 12345u;
static int32_t noise(int32_t rms)
{
	// Sum of four uniforms, roughly Gaussian; each uniform in [-32768, 32767] has rms 18918
	int32_t sum = 0;
	for (int i = 0; i < 4; i++) {
		seed = seed * 1664525u + 1013904223u;
		sum += (int32_t)(seed >> 16) - 32768;
	}
	return (int32_t)((int64_t)sum * rms / (2 * 18918));
}

static int16_t clip(int32_t v)
{
	return (int16_t)(v > 32767 ? 32767 : v < -32768 ? -32768 : v);
}

static void bits_of(char c, char *out)
{
	uint8_t bits[16];
	char text[2] = { c, 0 };
	size_t n = psk31_varicode_encode(text, bits, sizeof bits);
	size_t i;
	for (i = 0; i + 2 < n; i++)	// drop the "00" separator
		out[i] = (char)('0' + bits[i]);
	out[i] = 0;
}

static void test_varicode(void)
{
	char code[16];
	bits_of('e', code); CHECK(strcmp(code, "11") == 0, "e -> %s", code);
	bits_of(' ', code); CHECK(strcmp(code, "1") == 0, "space -> %s", code);
	bits_of('E', code); CHECK(strcmp(code, "1110111") == 0, "E -> %s", code);
	bits_of('t', code); CHECK(strcmp(code, "101") == 0, "t -> %s", code);
	bits_of('a', code); CHECK(strcmp(code, "1011") == 0, "a -> %s", code);
	bits_of('\n', code); CHECK(strcmp(code, "11101") == 0, "LF -> %s", code);

	// Every code starts and ends with 1, has no "00" and is unique
	char seen[128][16];
	for (int c = 0; c < 128; c++) {
		bits_of((char)c, seen[c]);
		size_t len = strlen(seen[c]);
		if (c == 0) {	// NUL ends the C string: check through the table instead
			CHECK(len == 0, "NUL not encodable from a string");
			continue;
		}
		CHECK(len >= 1 && seen[c][0] == '1' && seen[c][len - 1] == '1', "code %d edges: %s", c, seen[c]);
		CHECK(strstr(seen[c], "00") == NULL, "code %d has 00: %s", c, seen[c]);
		for (int d = 1; d < c; d++)
			CHECK(strcmp(seen[c], seen[d]) != 0, "codes %d and %d equal", c, d);
	}

	uint8_t small[4];
	CHECK(psk31_varicode_encode("e e", small, sizeof small) == 4, "whole characters only");
}

static size_t loop(const char *text, uint16_t tx_hz, uint16_t rx_hz, int32_t noise_rms, char *out, size_t max)
{
	static uint8_t bits[4096];
	static int16_t pcm[256];
	psk31_tx_t tx;
	psk31_rx_t rx;
	size_t nbits = psk31_varicode_encode(text, bits, sizeof bits);
	psk31_tx_init(&tx, tx_hz, bits, nbits);
	psk31_rx_init(&rx, rx_hz);
	size_t got = 0, n;
	while ((n = psk31_tx_render(&tx, pcm, 256)) > 0) {
		for (size_t i = 0; i < n; i++)
			pcm[i] = clip(pcm[i] + noise(noise_rms));
		got += psk31_rx_feed(&rx, pcm, n, out + got, max - 1 - got);
	}
	out[got] = 0;
	return got;
}

static void test_round_trip(void)
{
	char out[256];
	const char *msg = "CQ CQ DE EA5KAO K";
	loop(msg, 1000, 1000, 0, out, sizeof out);
	CHECK(strcmp(out, msg) == 0, "clean: '%s'", out);

	// Signal rms is about 0.7 * 32767 / sqrt(2) = 16219; 10 dB below that over the whole 4 kHz band
	loop(msg, 1000, 1000, 5129, out, sizeof out);
	CHECK(strcmp(out, msg) == 0, "SNR 10 dB: '%s'", out);

	loop(msg, 1500, 1500, 0, out, sizeof out);
	CHECK(strcmp(out, msg) == 0, "1500 Hz: '%s'", out);

	loop("abc xyz 0123 !?", PSK31_DEFAULT_CARRIER_HZ, PSK31_DEFAULT_CARRIER_HZ, 0, out, sizeof out);
	CHECK(strcmp(out, "abc xyz 0123 !?") == 0, "mixed: '%s'", out);
}

static void test_quiet(void)
{
	static int16_t pcm[256];
	char out[64];
	psk31_rx_t rx;
	size_t got = 0;

	psk31_rx_init(&rx, 1000);
	memset(pcm, 0, sizeof pcm);
	for (int i = 0; i < 2 * PSK31_RATE_HZ / 256; i++)
		got += psk31_rx_feed(&rx, pcm, 256, out, sizeof out);
	CHECK(got == 0, "silence decoded %zu characters", got);

	psk31_rx_init(&rx, 1000);
	got = 0;
	for (int i = 0; i < 2 * PSK31_RATE_HZ / 256; i++) {
		for (int k = 0; k < 256; k++)
			pcm[k] = clip(noise(8000));
		got += psk31_rx_feed(&rx, pcm, 256, out, sizeof out);
	}
	CHECK(got == 0, "noise decoded %zu characters", got);
}

int main(void)
{
	test_varicode();
	test_round_trip();
	test_quiet();
	if (failures) {
		printf("%d failure(s)\n", failures);
		return 1;
	}
	printf("psk31: all tests passed\n");
	return 0;
}
