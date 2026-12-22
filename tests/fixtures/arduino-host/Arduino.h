// Minimal Arduino core for running a sketch on the PC (tests/rotor-button-bridge.test.cjs).
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string>
#define LOW 0
#define HIGH 1
#define OUTPUT 1
#define INPUT_PULLUP 2
#define F(text) text
uint32_t millis();
int digitalRead(uint8_t pin);
void digitalWrite(uint8_t pin, uint8_t value);
void pinMode(uint8_t pin, uint8_t mode);
struct HostSerial {
  void begin(uint32_t) {}
  int available();
  int read();
  void write(const std::string &text);
  void print(const char *text) { write(text); }
  void print(char value) { write(std::string(1, value)); }
  void print(unsigned long value) { write(std::to_string(value)); }
  void print(unsigned int value) { write(std::to_string(value)); }
  void print(int value) { write(std::to_string(value)); }
  template <typename T> void println(T value) { print(value); write("\r\n"); }
};
extern HostSerial Serial;
