/*
 * BricoHams Rotor Button Bridge — firmware v0.1
 * Arduino Nano / ATmega328P, 5 V, USB CDC/serial.
 *
 * Outputs drive isolated relay-driver inputs. Relay contacts are dry contacts
 * wired in parallel with verified original-controller direction switches.
 * This firmware does not drive rotor motor/brake wiring or report position.
 */
#include <Arduino.h>
#include <avr/wdt.h>
#include <stdlib.h>
#include <string.h>

static const uint8_t RELAY_PINS[4] = {2, 3, 4, 5};
static const uint8_t ENABLE_PIN = 6;   // local key/jumper to GND = enabled
static const uint8_t STOP_N_PIN = 7;   // NC stop loop to GND = healthy
static const uint8_t STATUS_LED_PIN = 8;

static const uint32_t SERIAL_BAUD = 115200;
static const uint16_t MAX_LEASE_MS = 300;
static const uint16_t MAX_JOG_SESSION_MS = 1500;
static const uint16_t REVERSAL_DEADTIME_MS = 50;
static const uint8_t LINE_CAPACITY = 64;

enum Relay : int8_t {
  RELAY_NONE = -1,
  AZ_CW = 0,
  AZ_CCW = 1,
  EL_UP = 2,
  EL_DOWN = 3
};

static char lineBuffer[LINE_CAPACITY];
static uint8_t lineLength = 0;
static bool droppingLongLine = false;
static Relay activeRelay = RELAY_NONE;
static uint32_t leaseDeadline = 0;
static uint32_t jogSessionStarted = 0;
static uint32_t lastRelayOff = 0;
static bool maxJogLockout = false;

static const char *relayName(Relay relay) {
  switch (relay) {
    case AZ_CW: return "AZ_CW";
    case AZ_CCW: return "AZ_CCW";
    case EL_UP: return "EL_UP";
    case EL_DOWN: return "EL_DOWN";
    default: return "NONE";
  }
}

static bool stopLoopHealthy() {
  return digitalRead(STOP_N_PIN) == LOW;
}

static bool locallyEnabled() {
  return digitalRead(ENABLE_PIN) == LOW;
}

static bool armed() {
  return locallyEnabled() && stopLoopHealthy();
}

static void allRelaysOff() {
  for (uint8_t i = 0; i < 4; ++i) {
    digitalWrite(RELAY_PINS[i], LOW);
  }
  if (activeRelay != RELAY_NONE) {
    lastRelayOff = millis();
  }
  activeRelay = RELAY_NONE;
  leaseDeadline = 0;
  jogSessionStarted = 0;
  digitalWrite(STATUS_LED_PIN, LOW);
}

static void printError(const char *code) {
  Serial.print(F("ERR,"));
  Serial.println(code);
}

static void reportStatus() {
  const uint32_t now = millis();
  const uint32_t leaseLeft =
      (activeRelay != RELAY_NONE && (int32_t)(leaseDeadline - now) > 0)
          ? leaseDeadline - now : 0;
  Serial.print(F("STATUS,"));
  Serial.print(armed() ? F("1") : F("0"));
  Serial.print(',');
  Serial.print(relayName(activeRelay));
  Serial.print(',');
  Serial.print(leaseLeft);
  Serial.print(',');
  Serial.print(jogSessionStarted == 0 ? 0 : now - jogSessionStarted);
  Serial.print(',');
  Serial.println(maxJogLockout ? F("LOCKED") : F("READY"));
}

static void handleJog(char *axis, char *direction, char *leaseText,
                      char *extra) {
  if (extra != NULL || axis == NULL || direction == NULL || leaseText == NULL) {
    printError("COMMAND");
    return;
  }

  Relay requested = RELAY_NONE;
  if (strcmp(axis, "AZ") == 0 && strcmp(direction, "CW") == 0) requested = AZ_CW;
  if (strcmp(axis, "AZ") == 0 && strcmp(direction, "CCW") == 0) requested = AZ_CCW;
  if (strcmp(axis, "EL") == 0 && strcmp(direction, "UP") == 0) requested = EL_UP;
  if (strcmp(axis, "EL") == 0 && strcmp(direction, "DOWN") == 0) requested = EL_DOWN;
  if (requested == RELAY_NONE) {
    printError("COMMAND");
    return;
  }

  char *end = NULL;
  const unsigned long requestedLease = strtoul(leaseText, &end, 10);
  if (leaseText[0] == '\0' || end == leaseText || *end != '\0' ||
      requestedLease == 0 || requestedLease > MAX_LEASE_MS) {
    printError("LEASE_RANGE");
    return;
  }
  if (!locallyEnabled()) {
    allRelaysOff();
    printError("DISARMED");
    return;
  }
  if (!stopLoopHealthy()) {
    allRelaysOff();
    printError("STOP_LOOP");
    return;
  }
  if (maxJogLockout) {
    printError("MAX_JOG");
    return;
  }

  const uint32_t now = millis();
  if (activeRelay != RELAY_NONE && activeRelay != requested) {
    allRelaysOff();
    printError("OPPOSITE");
    return;
  }
  if (activeRelay == RELAY_NONE &&
      (uint32_t)(now - lastRelayOff) < REVERSAL_DEADTIME_MS) {
    printError("DEADTIME");
    return;
  }

  if (activeRelay == RELAY_NONE) {
    jogSessionStarted = now;
    activeRelay = requested;
    for (uint8_t i = 0; i < 4; ++i) {
      digitalWrite(RELAY_PINS[i], (i == (uint8_t)requested) ? HIGH : LOW);
    }
    digitalWrite(STATUS_LED_PIN, HIGH);
  } else if ((uint32_t)(now - jogSessionStarted) >= MAX_JOG_SESSION_MS) {
    allRelaysOff();
    maxJogLockout = true;
    printError("MAX_JOG");
    return;
  }

  leaseDeadline = now + (uint32_t)requestedLease;
  Serial.print(F("OK,JOG,"));
  Serial.print(relayName(requested));
  Serial.print(',');
  Serial.println(requestedLease);
}

static void handleLine(char *line) {
  while (*line == ' ' || *line == '\t') ++line;
  size_t len = strlen(line);
  while (len > 0 && (line[len - 1] == ' ' || line[len - 1] == '\t')) {
    line[--len] = '\0';
  }
  if (len == 0) return;

  char *save = NULL;
  char *command = strtok_r(line, " \t", &save);
  if (command == NULL) return;

  if (strcmp(command, "PING") == 0 && strtok_r(NULL, " \t", &save) == NULL) {
    Serial.println(F("PONG,1"));
    return;
  }
  if (strcmp(command, "STATUS") == 0 && strtok_r(NULL, " \t", &save) == NULL) {
    reportStatus();
    return;
  }
  if (strcmp(command, "STOP") == 0 && strtok_r(NULL, " \t", &save) == NULL) {
    allRelaysOff();
    maxJogLockout = false;
    Serial.println(F("OK,STOPPED"));
    return;
  }
  if (strcmp(command, "JOG") == 0) {
    char *axis = strtok_r(NULL, " \t", &save);
    char *direction = strtok_r(NULL, " \t", &save);
    char *leaseText = strtok_r(NULL, " \t", &save);
    char *extra = strtok_r(NULL, " \t", &save);
    handleJog(axis, direction, leaseText, extra);
    return;
  }
  printError("COMMAND");
}

void setup() {
  // Drive outputs low before enabling their output drivers.
  for (uint8_t i = 0; i < 4; ++i) {
    digitalWrite(RELAY_PINS[i], LOW);
    pinMode(RELAY_PINS[i], OUTPUT);
  }
  digitalWrite(STATUS_LED_PIN, LOW);
  pinMode(STATUS_LED_PIN, OUTPUT);
  pinMode(ENABLE_PIN, INPUT_PULLUP);
  pinMode(STOP_N_PIN, INPUT_PULLUP);

  Serial.begin(SERIAL_BAUD);
  lastRelayOff = millis();
  wdt_enable(WDTO_1S);
  Serial.println(F("BRICO_ROTOR_BRIDGE,1,NO_POSITION"));
}

void loop() {
  wdt_reset();

  if (!armed()) {
    allRelaysOff();
  } else if (activeRelay != RELAY_NONE &&
             (int32_t)(millis() - leaseDeadline) >= 0) {
    allRelaysOff();
  } else if (activeRelay != RELAY_NONE &&
             (uint32_t)(millis() - jogSessionStarted) >= MAX_JOG_SESSION_MS) {
    allRelaysOff();
    maxJogLockout = true;
  }

  // One byte per pass: a flooded port must not delay the STOP and lease checks.
  if (Serial.available() <= 0) return;
  const char c = (char)Serial.read();
  if (c == '\r') return;
  if (c == '\n') {
    if (droppingLongLine) {
      allRelaysOff();
      printError("LINE_TOO_LONG");
    } else {
      lineBuffer[lineLength] = '\0';
      handleLine(lineBuffer);
    }
    lineLength = 0;
    droppingLongLine = false;
    return;
  }
  if (droppingLongLine) return;
  if (lineLength >= LINE_CAPACITY - 1) {
    droppingLongLine = true;
    lineLength = 0;
    return;
  }
  lineBuffer[lineLength++] = c;
}
