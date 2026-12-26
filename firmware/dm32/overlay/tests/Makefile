# SPDX-License-Identifier: GPL-3.0-or-later
# Native host tests for the BricoHams DM-32UV overlay (never the C-SKY compiler)
CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Werror
OUT ?= /tmp/bricohams-overlay-tests

.PHONY: test
test:
	mkdir -p $(OUT)
	$(CC) $(CFLAGS) -o $(OUT)/test_psk31 test_psk31.c ../radiofoundry/brico_psk31.c
	$(OUT)/test_psk31
	$(CC) $(CFLAGS) -Ihost_include -o $(OUT)/test_psk31_capture test_psk31_capture.c ../radiofoundry/brico_psk31.c ../radiofoundry/brico_psk31_capture.c
	$(OUT)/test_psk31_capture
