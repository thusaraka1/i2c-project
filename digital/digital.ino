/*
 * ============================================================
 *  DIGITAL SENSOR MODULE — DHT22 Temperature & Humidity
 *  I2C Slave Address: 0x11
 * ============================================================
 *  MCU: Arduino ATmega328P
 *  Sensor: DHT22 on digital pin 9
 *
 *  This sketch reads the DHT22 every ~2 s and serves the
 *  latest data to the I2C master (ESP32) on request.
 *
 *  Data payload (4 bytes, big-endian):
 *    Byte 0-1: temperature × 100  (int16, signed)  e.g. 2375 = 23.75 °C
 *    Byte 2-3: humidity    × 100  (uint16)          e.g. 6520 = 65.20 %RH
 *
 *  Error marker: if sensor read fails, temp = 0x7FFF (32767)
 * ============================================================
 */

#include <Wire.h>
#include "DHT.h"

#define I2C_SLAVE_ADDR  0x11
#define DHTPIN  9
#define DHTTYPE DHT22

DHT dht(DHTPIN, DHTTYPE);

// --- Cached sensor values (updated in loop, sent in ISR) ---
volatile int16_t  g_tempx100 = 0x7FFF;   // error marker initially
volatile uint16_t g_humx100  = 0;

// ---- I2C onRequest callback (called by master) ----
void onRequestEvent() {
  uint8_t buf[4];

  buf[0] = (g_tempx100 >> 8) & 0xFF;
  buf[1] =  g_tempx100       & 0xFF;
  buf[2] = (g_humx100 >> 8)  & 0xFF;
  buf[3] =  g_humx100        & 0xFF;

  Wire.write(buf, 4);
}

void setup() {
  Serial.begin(115200);
  Serial.println(F("--- DHT22 I2C Slave [0x11] ---"));

  // Start DHT sensor
  dht.begin();

  // Join I2C bus as slave
  Wire.begin(I2C_SLAVE_ADDR);
  Wire.onRequest(onRequestEvent);
}

void loop() {
  // DHT22 needs ~2 s between reads
  delay(2000);

  float humidity    = dht.readHumidity();
  float temperature = dht.readTemperature();  // Celsius

  if (isnan(humidity) || isnan(temperature)) {
    Serial.println(F("DHT22 read failed!"));
    noInterrupts();
    g_tempx100 = 0x7FFF;  // error marker
    g_humx100  = 0;
    interrupts();
    return;
  }

  // Cache for the ISR
  noInterrupts();
  g_tempx100 = (int16_t)(temperature * 100.0);
  g_humx100  = (uint16_t)(humidity * 100.0);
  interrupts();

  // Optional debug output
  Serial.print(F("Temp: "));  Serial.print(temperature, 1);  Serial.print(F(" °C  "));
  Serial.print(F("Hum: "));   Serial.print(humidity, 1);      Serial.println(F(" %RH"));
}