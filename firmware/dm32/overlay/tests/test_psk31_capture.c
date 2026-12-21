// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BricoHams
// Host tests for brico_psk31_capture (RAD-11 Task 5): FM audio in from the radio task, text out to the UI
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "../radiofoundry/brico_psk31.h"
#include "../radiofoundry/brico_psk31_capture.h"

static int failures;
#define CHECK(cond, ...) do { if (!(cond)) { failures++; printf("FAIL %s:%d: ", __FILE__, __LINE__); \
	printf(__VA_ARGS__); printf("\n"); } } while (0)

// Sends text at tx_hz through the radio task's entry in the odd-sized pieces the FM tap gives
static void air(const char *text, uint16_t tx_hz)
{
	static uint8_t bits[8192];	// 699 Varicode characters need about 5000 bits
	static int16_t pcm[100];
	psk31_tx_t tx;
	size_t n;
	psk31_tx_init(&tx, tx_hz, bits, psk31_varicode_encode(text, bits, sizeof bits));
	while ((n = psk31_tx_render(&tx, pcm, 100)) > 0)
		brico_psk31_pcm(pcm, (uint16_t)n);
}

static size_t read_all(char *out, size_t max)
{
	size_t got = 0, n;
	while ((n = brico_psk31_read(out + got, max - 1 - got)) > 0)
		got += n;
	out[got] = 0;
	return got;
}

int main(void)
{
	char out[512];

	CHECK(!brico_psk31_listening(), "idle before a request");
	air("IGNORED", 1000);
	CHECK(read_all(out, sizeof out) == 0, "no request, no text: '%s'", out);

	brico_psk31_request(1, 1000);
	CHECK(brico_psk31_listening(), "listening after a request");
	air("CQ DE EA5KAO K", 1000);
	read_all(out, sizeof out);
	CHECK(strcmp(out, "CQ DE EA5KAO K") == 0, "heard: '%s'", out);

	// A new request on another carrier restarts the decoder there
	brico_psk31_request(2, 1500);
	air("1500 HZ", 1500);
	read_all(out, sizeof out);
	CHECK(strcmp(out, "1500 HZ") == 0, "1500 Hz: '%s'", out);

	// A UI that never reads keeps the newest 256 characters, never more
	char longer[700];
	for (size_t i = 0; i < sizeof longer - 1; i++)
		longer[i] = (char)('a' + i % 26);
	longer[sizeof longer - 1] = 0;
	air(longer, 1500);
	size_t got = read_all(out, sizeof out);
	CHECK(got == 256 && memcmp(out, longer + sizeof longer - 1 - 256, 256) == 0, "overrun kept %zu: %.20s", got, out);

	brico_psk31_gap();
	brico_psk31_request(0, 1500);
	CHECK(!brico_psk31_listening(), "stopped");
	air("AFTER", 1500);
	CHECK(read_all(out, sizeof out) == 0, "stopped, no text: '%s'", out);

	printf("test_psk31_capture: %s\n", failures ? "FAILED" : "all passed");
	return failures ? 1 : 0;
}
