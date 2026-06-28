/*
 * ============================================================
 *  I2C TEST — Scan bus + read analog slave (0x10)
 * ============================================================
 *  Minimal sketch — NO WiFi, NO Firebase, NO libraries.
 *  Just Wire.h to verify hardware connectivity.
 *
 *  Upload to ESP32, open Serial Monitor at 115200 baud.
 *  Connect the analog Arduino slave (TEMT6000) and check
 *  if it appears in the scan.
 *
 *  SDA = GPIO 21  |  SCL = GPIO 22
 * ============================================================
 */

#include <Wire.h>

#define ANALOG_ADDR  0x10

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println();
  Serial.println(F("================================"));
  Serial.println(F("  I2C BUS TEST — Analog Sensor"));
  Serial.println(F("  SDA=GPIO21  SCL=GPIO22"));
  Serial.println(F("================================"));
  Serial.println();

  Wire.begin(21, 22);
  Wire.setClock(100000);

  Serial.println(F("I2C bus started. Scanning every 2 seconds..."));
  Serial.println();
}

void loop() {
  Serial.println(F("──── I2C SCAN ────"));

  int found = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    uint8_t err = Wire.endTransmission();

    if (err == 0) {
      found++;
      Serial.print(F("  ✅ Found device at 0x"));
      if (addr < 16) Serial.print("0");
      Serial.print(addr, HEX);

      if (addr == 0x10) Serial.print(F("  ← Analog slave (TEMT6000)"));
      if (addr == 0x11) Serial.print(F("  ← Digital slave (DHT22)"));
      if (addr == 0x38) Serial.print(F("  ← AHT20"));
      if (addr == 0x77) Serial.print(F("  ← BMP280"));
      Serial.println();
    }
  }

  if (found == 0) {
    Serial.println(F("  ❌ NO DEVICES FOUND!"));
    Serial.println(F("     Check: SDA→GPIO21, SCL→GPIO22, GND shared"));
    Serial.println(F("     Check: Level shifter LV=3.3V, HV=5V"));
    Serial.println(F("     Check: Arduino slave powered & running?"));
  } else {
    Serial.print(F("  Total: "));
    Serial.print(found);
    Serial.println(F(" device(s)"));
  }

  // ── Try reading analog slave if present ──
  Wire.beginTransmission(ANALOG_ADDR);
  if (Wire.endTransmission() == 0) {
    Serial.println();
    Serial.println(F("  Reading analog slave (0x10)..."));

    uint8_t count = Wire.requestFrom((uint8_t)ANALOG_ADDR, (uint8_t)6);
    if (count == 6) {
      uint8_t buf[6];
      for (int i = 0; i < 6; i++) buf[i] = Wire.read();

      uint16_t raw       = ((uint16_t)buf[0] << 8) | buf[1];
      float    voltage   = (((uint16_t)buf[2] << 8) | buf[3]) / 100.0;
      float    brightness = (((uint16_t)buf[4] << 8) | buf[5]) / 10.0;

      Serial.print(F("  📊 Raw: "));      Serial.println(raw);
      Serial.print(F("  ⚡ Voltage: "));   Serial.print(voltage, 2);  Serial.println(F(" V"));
      Serial.print(F("  💡 Brightness: ")); Serial.print(brightness, 1); Serial.println(F(" %"));
    } else {
      Serial.print(F("  ⚠ Got "));
      Serial.print(count);
      Serial.println(F(" bytes (expected 6)"));
    }
  }

  Serial.println();
  delay(2000);
}
