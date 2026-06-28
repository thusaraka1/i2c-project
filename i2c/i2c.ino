/*
 * ============================================================
 *  STANDALONE TEST SKETCH — AHT20 + BMP280
 * ============================================================
 *  ⚠ This sketch is for STANDALONE TESTING ONLY.
 *
 *  In the final hot-swap system the AHT20 (0x38) and BMP280
 *  (0x77) sit directly on the I2C bus and are read by the
 *  ESP32 master (master/master.ino).  No intermediary MCU
 *  is needed.
 *
 *  Use this sketch if you want to verify these sensors work
 *  independently on a spare Arduino / ESP board.
 * ============================================================
 */

#include <Wire.h>
#include <Adafruit_AHTX0.h>
#include <Adafruit_BMP280.h>

// Create sensor objects
Adafruit_AHTX0 aht;
Adafruit_BMP280 bmp; // Uses I2C by default

void setup() {
  // Initialize Serial Monitor
  Serial.begin(115200);
  while (!Serial) delay(10); // Wait for Serial Monitor to open

  Serial.println(F("--- AHT20 + BMP280 Sensor Test ---"));

  // 1. Initialize AHT20 (Default address is 0x38)
  if (!aht.begin()) {
    Serial.println(F("Could not find a valid AHT20 sensor, check wiring!"));
    while (1) delay(10);
  }
  Serial.println(F("AHT20 initialized successfully."));

  // 2. Initialize BMP280 (Updated to your scanned address: 0x77)
  if (!bmp.begin(0x77)) { 
    Serial.println(F("Could not find a valid BMP280 sensor, check wiring!"));
    while (1) delay(10);
  }
  Serial.println(F("BMP280 initialized successfully."));
  Serial.println(F("------------------------------------"));
}

void loop() {
  // --- Read AHT20 Data (Humidity & Temperature) ---
  sensors_event_t humidity, temp;
  aht.getEvent(&humidity, &temp); // Populate data structures

  // --- Read BMP280 Data (Pressure & Temperature) ---
  float bmp_temp = bmp.readTemperature();
  float bmp_pressure = bmp.readPressure() / 100.0F; // Convert Pascal (Pa) to Hectopascal (hPa)
  float bmp_altitude = bmp.readAltitude(1013.25);  // Estimated altitude based on standard sea-level pressure

  // --- Print Results to Serial Monitor ---
  Serial.println(">> [AHT20 Readings]");
  Serial.print("Humidity: "); Serial.print(humidity.relative_humidity); Serial.println(" %RH");
  Serial.print("Temperature: "); Serial.print(temp.temperature); Serial.println(" °C");
  
  Serial.println(">> [BMP280 Readings]");
  Serial.print("Pressure: "); Serial.print(bmp_pressure); Serial.println(" hPa");
  Serial.print("Temperature: "); Serial.print(bmp_temp); Serial.println(" °C");
  Serial.print("Approx Altitude: "); Serial.print(bmp_altitude); Serial.println(" m");

  Serial.println("------------------------------------");
  
  // Wait 2 seconds before taking the next reading
  delay(2000); 
}