/*
 * ============================================================
 *  ANALOG SENSOR MODULE — TEMT6000 Light Sensor
 *  I2C Slave Address: 0x10
 * ============================================================
 *  MCU: Arduino ATmega328P
 *  Sensor: TEMT6000 ambient light sensor on pin A0
 *
 *  This sketch reads the analog sensor continuously and serves
 *  the latest data to the I2C master (ESP32) on request.
 *
 *  Data payload (6 bytes, big-endian):
 *    Byte 0-1: rawValue        (uint16)  0–1023
 *    Byte 2-3: voltage × 100   (uint16)  e.g. 325 = 3.25 V
 *    Byte 4-5: brightness × 10 (uint16)  e.g. 725 = 72.5 %
 * ============================================================
 */

#include <Wire.h>

#define I2C_SLAVE_ADDR  0x10
#define LIGHT_SENSOR_PIN  A0

// --- Cached sensor values (updated in loop, sent in ISR) ---
volatile uint16_t g_rawValue   = 0;
volatile uint16_t g_voltagex100 = 0;
volatile uint16_t g_brightx10  = 0;

// ---- I2C onRequest callback (called by master) ----
void onRequestEvent() {
  uint8_t buf[6];

  // Pack big-endian
  buf[0] = (g_rawValue >> 8) & 0xFF;
  buf[1] =  g_rawValue       & 0xFF;
  buf[2] = (g_voltagex100 >> 8) & 0xFF;
  buf[3] =  g_voltagex100       & 0xFF;
  buf[4] = (g_brightx10 >> 8) & 0xFF;
  buf[5] =  g_brightx10       & 0xFF;

  Wire.write(buf, 6);
}

void setup() {
  Serial.begin(115200);
  Serial.println(F("--- TEMT6000 I2C Slave [0x10] ---"));

  // Join I2C bus as slave
  Wire.begin(I2C_SLAVE_ADDR);
  Wire.onRequest(onRequestEvent);

  pinMode(LIGHT_SENSOR_PIN, INPUT);
}

void loop() {
  // Read the raw analog value (0–1023)
  int rawValue = analogRead(LIGHT_SENSOR_PIN);

  // Convert to voltage (5 V reference on ATmega328P)
  float voltage = rawValue * (5.0 / 1023.0);

  // Brightness as percentage 0–100 %
  float brightness = (rawValue / 1023.0) * 100.0;

  // Cache for the ISR (interrupts briefly disabled for atomicity)
  noInterrupts();
  g_rawValue    = (uint16_t)rawValue;
  g_voltagex100 = (uint16_t)(voltage * 100.0);
  g_brightx10   = (uint16_t)(brightness * 10.0);
  interrupts();

  // Optional debug output on the Arduino's own Serial
  Serial.print(F("Raw: "));  Serial.print(rawValue);
  Serial.print(F("  V: "));  Serial.print(voltage, 2);
  Serial.print(F("  %: "));  Serial.println(brightness, 1);

  delay(50);
}