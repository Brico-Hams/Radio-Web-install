// Runs the unmodified sketch against a simulated Nano: virtual clock, pins and a 115200 baud serial port.
#include "Arduino.h"
#include <deque>
#include <stdlib.h>
#include <string.h>

static uint64_t micros64 = 0;
static uint8_t pins[20];
static bool inputs[20];
static std::deque<char> rx;
static std::string tx;
static uint64_t lastWatchdog = 0;
static bool flood = false;
static uint64_t floodAt = 0;
static int failures = 0;
static const uint64_t BYTE_US = 87;

static void stopIfStuck();
static void tick(uint64_t us) {
  micros64 += us;
  while (flood && floodAt <= micros64) {
    if (rx.size() < 64) rx.push_back((floodAt / BYTE_US) % 2 ? 'X' : '\n');
    floodAt += BYTE_US;
  }
  stopIfStuck();
}
uint32_t millis() { tick(1); return (uint32_t)(micros64 / 1000); }
int digitalRead(uint8_t pin) { return inputs[pin] ? HIGH : LOW; }
void digitalWrite(uint8_t pin, uint8_t value) { pins[pin] = value; }
void pinMode(uint8_t, uint8_t) {}
void wdt_enable(int) { lastWatchdog = micros64; }
void wdt_reset() { lastWatchdog = micros64; }
int HostSerial::available() { tick(1); return (int)rx.size(); }
int HostSerial::read() { tick(2); char c = rx.front(); rx.pop_front(); return c; }
void HostSerial::write(const std::string &text) { tx += text; tick(text.size() * BYTE_US); }
HostSerial Serial;

#include SKETCH

static bool anyRelay() { return pins[2] || pins[3] || pins[4] || pins[5]; }
static void check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok" : "FAIL", what); if (!ok) ++failures; }
static void stopIfStuck() {
  if (micros64 - lastWatchdog <= 1000000) return;
  printf("FAIL loop() blocked for 1 s: the watchdog would reset the board\n");
  exit(1);
}
static void run(uint32_t ms) { for (uint64_t end = micros64 + ms * 1000ull; micros64 < end;) { loop(); tick(5); } }
static std::string send(const char *line, uint32_t ms = 5) {
  tx.clear();
  for (const char *c = line; *c; ++c) rx.push_back(*c);
  rx.push_back('\n');
  run(ms);
  return tx;
}

int main() {
  micros64 = 5000000; lastWatchdog = micros64;
  inputs[6] = inputs[7] = true;  // pulled up: key off, STOP loop open
  setup();
  check(!anyRelay(), "relays stay off at power-up");
  run(100);
  check(send("JOG AZ CW 250") == "ERR,DISARMED\r\n" && !anyRelay(), "no movement without the local key");
  inputs[6] = false;
  check(send("JOG AZ CW 250") == "ERR,STOP_LOOP\r\n" && !anyRelay(), "no movement with the STOP loop open");
  inputs[7] = false;
  check(send("PING") == "PONG,1\r\n", "PING");
  check(send("STATUS") == "STATUS,1,NONE,0,0,READY\r\n", "STATUS");
  check(send("JOG AZ CW 250") == "OK,JOG,AZ_CW,250\r\n" && pins[2] && !pins[3] && !pins[4] && !pins[5], "JOG closes only its relay");
  run(300);
  check(!anyRelay(), "the relay opens when the lease ends");
  run(100);
  for (const char *bad : {"JOG AZ CW 301", "JOG AZ CW 0", "JOG AZ CW -1", "JOG AZ CW 99999999999", "JOG AZ UP 100", "JOG AZ CW", "JOG AZ CW 100 1", "JOG", "FOO"})
    check(send(bad).rfind("ERR,", 0) == 0 && !anyRelay(), bad);
  send("JOG AZ CW 300");
  check(send("JOG AZ CCW 300") == "ERR,OPPOSITE\r\n" && !anyRelay(), "the opposite direction stops the movement");
  check(send("JOG AZ CCW 300") == "ERR,DEADTIME\r\n" && !anyRelay(), "dead time before reversing");
  run(100);
  send("JOG EL UP 300"); inputs[7] = true; run(2);
  check(!anyRelay(), "opening the STOP loop opens the relay");
  inputs[7] = false; run(100);
  send("JOG EL UP 300"); inputs[6] = true; run(2);
  check(!anyRelay(), "removing the key opens the relay");
  inputs[6] = false; run(100);
  uint64_t start = micros64;
  while (send("JOG EL DOWN 300", 100).rfind("OK,", 0) == 0) {}
  check(!anyRelay() && micros64 - start <= 1700000, "a renewed jog ends at 1.5 s");
  check(send("JOG EL DOWN 300") == "ERR,MAX_JOG\r\n", "and stays locked");
  check(send("STOP") == "OK,STOPPED\r\n", "until STOP");
  run(100);
  std::string longLine(200, 'A');
  check(send(longLine.c_str(), 30) == "ERR,LINE_TOO_LONG\r\n", "long lines are rejected");
  run(100);
  send("JOG AZ CW 300"); flood = true; floodAt = micros64; run(50); inputs[7] = true; run(20);
  check(!anyRelay(), "STOP works while the serial port is flooded");
  flood = false; rx.clear(); inputs[7] = false; run(100);
  send("STOP"); run(100); send("JOG AZ CW 300"); flood = true; floodAt = micros64; run(330);
  check(!anyRelay(), "the lease ends while the serial port is flooded");
  return failures ? 1 : 0;
}
