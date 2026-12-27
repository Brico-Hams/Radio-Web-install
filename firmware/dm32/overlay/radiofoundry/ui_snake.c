// SPDX-License-Identifier: MIT
// Copyright (c) 2026 BricoHams
#include "config.h"
#if CONFIG_BRICO_SNAKE
#include "ui_nav.h"
#include "gfx.h"
#include "ui_screens.h"
#include "fmt.h"

enum { COLS = 12, ROWS = 8, CELLS = COLS * ROWS, STEP_MS = 230 };
enum { READY, PLAYING, LOST, WON };
static struct {
	uint8_t cells[CELLS], tail, len, food, direction, next, after, state;
	uint32_t last;
} snake;

static void reset(void)
{
	snake.tail = 0;
	snake.len = 3;
	snake.cells[0] = 50;
	snake.cells[1] = 51;
	snake.cells[2] = 52;
	snake.food = 56;
	snake.direction = snake.next = 1;
	snake.after = 4;	// no second turn waiting
	snake.state = READY;
}

static uint8_t part(unsigned offset)
{
	return snake.cells[(snake.tail + offset) % CELLS];
}

static bool contains(uint8_t cell, unsigned skip)
{
	for (unsigned i = skip; i < snake.len; i++)
		if (part(i) == cell)
			return true;
	return false;
}

void ui_snake_tick(uint32_t now)
{
	if (snake.state != PLAYING || now - snake.last < STEP_MS)
		return;
	snake.last = now;
	snake.direction = snake.next;
	if (snake.after < 4) {
		snake.next = snake.after;
		snake.after = 4;
	}
	const int head = part(snake.len - 1);
	static const int8_t dx[] = { 0, 1, 0, -1 }, dy[] = { -1, 0, 1, 0 };
	const int x = head % COLS + dx[snake.direction];
	const int y = head / COLS + dy[snake.direction];
	ui_dirty();
	if (x < 0 || x >= COLS || y < 0 || y >= ROWS) {
		snake.state = LOST;
		return;
	}
	const uint8_t cell = (uint8_t)(y * COLS + x);
	const bool grows = cell == snake.food;
	if (contains(cell, grows ? 0u : 1u)) {
		snake.state = LOST;
		return;
	}
	snake.cells[(snake.tail + snake.len) % CELLS] = cell;
	if (!grows) {
		snake.tail = (uint8_t)((snake.tail + 1) % CELLS);
		return;
	}
	if (++snake.len == CELLS) {
		snake.state = WON;
		return;
	}
	uint8_t food = (uint8_t)(now % CELLS);
	while (contains(food, 0))
		food = (uint8_t)((food + 1) % CELLS);
	snake.food = food;
}

static bool key(const input_event_t *ev)
{
	// A digit held past the long-press time comes as GESTURE_LONG, with no press before it
	const bool digit = ev->action >= ACT_DIGIT_0 && ev->action <= ACT_DIGIT_9;
	if (ev->gesture != GESTURE_PRESS && !(digit && ev->gesture == GESTURE_LONG))
		return false;
	uint8_t direction;
	switch (ev->action) {
	case ACT_SELECT:
		if (snake.state != PLAYING) {
			reset();
			snake.state = PLAYING;
			snake.last = ui_st.now_ms;
			ui_dirty();
		}
		return true;
	case ACT_DIGIT_2: direction = 0; break;
	case ACT_DIGIT_6: direction = 1; break;
	case ACT_DIGIT_8: direction = 2; break;
	case ACT_DIGIT_4: direction = 3; break;
	default: return false;
	}
	if (snake.state != PLAYING)
		return true;
	if (snake.next != snake.direction && ((snake.next ^ direction) & 1u)) {
		snake.after = direction;	// a second turn within the same step
	} else if ((snake.direction ^ direction) & 1u) {
		snake.next = direction;
		snake.after = 4;
	}
	return true;
}

static void board(void)
{
	const int top = ui_brico_top;
	const int available = ui_layout.hint_y - top - 2 * ui_layout.tiny->h - 8;
	int size = (gfx_width() - 24) / COLS;
	if (size > available / ROWS)
		size = available / ROWS;
	if (size < 3)
		return;
	const int x = (gfx_width() - COLS * size) / 2;
	const int y = top + ui_layout.tiny->h + 4;
	char label[24];
	sbuf_t b;
	sb_init(&b, label, sizeof label);
	sb_str(&b, snake.state == READY ? "OK to play" :
		   snake.state == LOST ? "Game over: " :
		   snake.state == WON ? "Board filled: " : "Score: ");
	if (snake.state != READY)
		sb_u32(&b, snake.len - 3, 1);
	gfx_text(ui_layout.tiny, x, top, label, ui_col.fg);
	gfx_rect(x - 1, y - 1, COLS * size + 2, ROWS * size + 2, ui_col.line);
	for (unsigned i = 0; i < snake.len; i++) {
		const int cell = part(i);
		gfx_fill(x + (cell % COLS) * size, y + (cell / COLS) * size, size - 1, size - 1, ui_col.fg);
	}
	if (snake.state != WON)
		gfx_fill(x + (snake.food % COLS) * size + 1, y + (snake.food / COLS) * size + 1,
			 size - 2, size - 2, ui_col.fg);
	gfx_text(ui_layout.tiny, x, y + ROWS * size + 3, "2/4/6/8  Back", ui_col.fg);
}

static const char *hint(void) { return "OK Play   Back Exit"; }
static const char *title(void) { return "Snake"; }

int ui_brico_top;

// Every frame starts from an empty screen: the frame buffer still holds the last one (the Tools list, or the cube's
// previous turn), and its 16 colors are only given back by the clear
static void draw(void)
{
	gfx_clear(ui_col.bg);
	ui_brico_top = ui_draw_top(ui_view(), &ui_st, title(), NULL) + 3;
	board();
	ui_draw_bottom(&ui_st, hint());
	ui_draw_banner(&ui_st);
}

const ui_scr_def_t ui_snake_screen = {
	.name = "snake", .flags = SF_HINT_FN, .hint_fn = hint, .title = title,
	.enter = reset, .key = key, .draw = draw,
};
#endif
