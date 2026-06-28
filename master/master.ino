/*
 * ============================================================
 *  ESP32 — I2C MASTER + WiFi + Firebase Realtime Database
 * ============================================================
 *  Reads up to 4 sensor modules via I2C (hot-swappable):
 *    0x10  Arduino #1  — TEMT6000 analog light sensor
 *    0x11  Arduino #2  — DHT22 digital temp / humidity
 *    0x38  AHT20       — native I2C temp / humidity
 *    0x77  BMP280      — native I2C pressure / altitude
 *
 *  Safety Feature — I2C Bus Enable/Disable:
 *    Push button toggles the I2C bus on/off to prevent
 *    voltage spikes when hot-plugging modules.
 *    Green LED = bus ON  |  Red LED = bus OFF
 *
 *  WiFi Configuration:
 *    Uses WiFiManager — on first boot (or if saved network is
 *    unavailable) the ESP32 creates an AP called "SensorHub-Setup".
 *    Connect to it from any device and a captive portal lets you
 *    pick a WiFi network and enter the password.
 *    Credentials are saved to flash and reused automatically.
 *
 *  Publishes sensor data to Firebase RTDB via HTTPS REST API
 *  every 3 seconds.  No Firebase SDK needed — plain HTTP PATCH.
 *
 *  Firebase:  https://sensors-fc76e-default-rtdb.firebaseio.com
 * ============================================================
 */

#include <Wire.h>
#include <Adafruit_AHTX0.h>
#include <Adafruit_BMP280.h>
#include <WiFi.h>
#include <WiFiManager.h>        // WiFiManager by tzapu — install via Library Manager
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <time.h>

// ───────────── WiFi Manager ─────────────
#define AP_NAME       "SensorHub-Setup"   // AP name for config portal
#define AP_TIMEOUT    90                  // seconds before portal times out

// ───────────── Firebase RTDB ─────────────
#define FIREBASE_DB_URL "https://sensors-fc76e-default-rtdb.firebaseio.com"

// ───────────── I2C Addresses ─────────────
#define ADDR_ANALOG   0x10
#define ADDR_DIGITAL  0x11
#define ADDR_AHT20    0x38
#define ADDR_BMP280   0x77

// ───────────── Scan Interval ─────────────
#define SCAN_INTERVAL_MS  500

// ───────────── Bus Safety: Push Button + LEDs ─────────────
#define BUS_BUTTON_PIN    14    // Push button (active LOW, internal pull-up)
#define BUS_LED_GREEN     27    // Green LED — bus ON
#define BUS_LED_RED       26    // Red LED   — bus OFF
#define DEBOUNCE_MS       250   // Button debounce time

// ───────────── Sensor Library Objects ─────────────
Adafruit_AHTX0  aht;
Adafruit_BMP280 bmp;

// ───────────── Connection State ─────────────
bool analogConnected   = false;
bool digitalConnected  = false;
bool aht20Connected    = false;
bool bmp280Connected   = false;
bool aht20Initialized  = false;
bool bmp280Initialized = false;

// ───────────── Bus Enable State ─────────────
bool busEnabled = true;                  // Bus starts ON by default
volatile bool buttonPressed = false;     // ISR flag
unsigned long lastButtonPress = 0;       // Debounce timestamp

// ───────────── Timing ─────────────
unsigned long lastScan = 0;

// ───────────── Cached Sensor Data ─────────────
struct AnalogData {
  uint16_t raw;
  float voltage;
  float brightness;
} analogData;

struct DigitalData {
  float temperature;
  float humidity;
  bool  valid;
} digitalData;

struct AHT20Data {
  float temperature;
  float humidity;
} aht20Data;

struct BMP280Data {
  float temperature;
  float pressure;
  float altitude;
} bmp280Data;

// ═══════════════════════════════════════════════
//  WiFi — managed by WiFiManager
// ═══════════════════════════════════════════════
WiFiManager wm;

void setupWiFi() {
  // WiFiManager handles scanning, portal, and credential storage.
  // On first boot it opens a captive portal AP; after that it
  // auto-connects using credentials saved in flash.

  wm.setConfigPortalTimeout(AP_TIMEOUT);
  wm.setConnectTimeout(20);              // per-network connect timeout

  Serial.println(F("WiFi: attempting auto-connect (saved credentials)..."));
  Serial.println(F("  If no saved network found, connect to AP:"));
  Serial.print(F("    SSID: ")); Serial.println(F(AP_NAME));
  Serial.println(F("    Then open 192.168.4.1 in a browser"));
  Serial.println();

  // autoConnect tries saved creds first; if that fails it starts
  // the config portal as an AP with the given name.
  if (!wm.autoConnect(AP_NAME)) {
    Serial.println(F("WiFi: portal timed out — restarting..."));
    delay(1000);
    ESP.restart();
  }

  Serial.println(F("WiFi: Connected!"));
  Serial.print(F("  SSID: ")); Serial.println(WiFi.SSID());
  Serial.print(F("  IP:   ")); Serial.println(WiFi.localIP());

  // Sync NTP time (UTC)
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  Serial.print(F("  NTP sync"));
  while (time(nullptr) < 100000) { delay(300); Serial.print("."); }
  Serial.println(F(" done"));
}

void reconnectWiFi() {
  // If WiFi drops mid-operation, try the saved credentials.
  // If that also fails, reboot to re-enter the portal.
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.println(F("WiFi: connection lost — reconnecting..."));
  WiFi.begin();                          // uses last saved creds

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println(F(" Reconnected!"));
    Serial.print(F("  IP: ")); Serial.println(WiFi.localIP());
  } else {
    Serial.println(F(" Failed — restarting for portal..."));
    delay(1000);
    ESP.restart();
  }
}

// ═══════════════════════════════════════════════
//  Bus Button — ISR + Handler
// ═══════════════════════════════════════════════
void IRAM_ATTR busButtonISR() {
  buttonPressed = true;
}

void handleBusButton() {
  if (!buttonPressed) return;
  buttonPressed = false;

  // Software debounce
  if (millis() - lastButtonPress < DEBOUNCE_MS) return;
  lastButtonPress = millis();

  // Toggle bus state
  busEnabled = !busEnabled;

  // Update LEDs
  digitalWrite(BUS_LED_GREEN, busEnabled ? HIGH : LOW);
  digitalWrite(BUS_LED_RED,   busEnabled ? LOW  : HIGH);

  Serial.print(F("⚡ I2C Bus "));
  Serial.println(busEnabled ? F("ENABLED (safe to connect modules)") : F("DISABLED (modules isolated)"));

  // If bus was just disabled, mark all sensors as disconnected
  if (!busEnabled) {
    if (analogConnected)  Serial.println(F("🔴 TEMT6000 removed (bus off)"));
    if (digitalConnected) Serial.println(F("🔴 DHT22 removed (bus off)"));
    if (aht20Connected)   Serial.println(F("🔴 AHT20 removed (bus off)"));
    if (bmp280Connected)  Serial.println(F("🔴 BMP280 removed (bus off)"));
    analogConnected  = false;
    digitalConnected = false;
    aht20Connected   = false;
    bmp280Connected  = false;
    aht20Initialized = false;
    bmp280Initialized = false;
  }
}

// ═══════════════════════════════════════════════
//  I2C Helpers
// ═══════════════════════════════════════════════
bool probeAddress(uint8_t addr) {
  Wire.beginTransmission(addr);
  return (Wire.endTransmission() == 0);
}

void readAnalogModule() {
  uint8_t count = Wire.requestFrom((uint8_t)ADDR_ANALOG, (uint8_t)6);
  if (count < 6) return;

  uint8_t buf[6];
  for (int i = 0; i < 6; i++) buf[i] = Wire.read();

  analogData.raw        = ((uint16_t)buf[0] << 8) | buf[1];
  analogData.voltage    = (((uint16_t)buf[2] << 8) | buf[3]) / 100.0;
  analogData.brightness = (((uint16_t)buf[4] << 8) | buf[5]) / 10.0;
}

void readDigitalModule() {
  uint8_t count = Wire.requestFrom((uint8_t)ADDR_DIGITAL, (uint8_t)4);
  if (count < 4) { digitalData.valid = false; return; }

  uint8_t buf[4];
  for (int i = 0; i < 4; i++) buf[i] = Wire.read();

  int16_t  tempx100 = ((int16_t)buf[0]  << 8) | buf[1];
  uint16_t humx100  = ((uint16_t)buf[2] << 8) | buf[3];

  if (tempx100 == 0x7FFF) { digitalData.valid = false; return; }

  digitalData.temperature = tempx100 / 100.0;
  digitalData.humidity    = humx100  / 100.0;
  digitalData.valid       = true;
}

void readAHT20Sensor() {
  sensors_event_t hum, tmp;
  aht.getEvent(&hum, &tmp);
  aht20Data.temperature = tmp.temperature;
  aht20Data.humidity    = hum.relative_humidity;
}

void readBMP280Sensor() {
  bmp280Data.temperature = bmp.readTemperature();
  bmp280Data.pressure    = bmp.readPressure() / 100.0F;
  bmp280Data.altitude    = bmp.readAltitude(1013.25);
}

// ═══════════════════════════════════════════════
//  Firebase RTDB — HTTPS PATCH
// ═══════════════════════════════════════════════
void publishToFirebase() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println(F("  ⚠ WiFi down — skipping Firebase"));
    return;
  }

  // Get current Unix timestamp
  time_t now = time(nullptr);

  // Build JSON payload  (ArduinoJson v7)
  JsonDocument doc;

  // --- status ---
  JsonObject status = doc["status"].to<JsonObject>();
  status["analog"]     = analogConnected;
  status["digital"]    = digitalConnected;
  status["aht20"]      = aht20Connected && aht20Initialized;
  status["bmp280"]     = bmp280Connected && bmp280Initialized;
  status["busEnabled"] = busEnabled;
  status["lastUpdate"] = (unsigned long)now;

  // --- analog ---
  if (analogConnected) {
    JsonObject a = doc["analog"].to<JsonObject>();
    a["raw"]        = analogData.raw;
    a["voltage"]    = round(analogData.voltage * 100.0) / 100.0;
    a["brightness"] = round(analogData.brightness * 10.0) / 10.0;
    a["timestamp"]  = (unsigned long)now;
  } else {
    doc["analog"] = nullptr;
  }

  // --- digital ---
  if (digitalConnected && digitalData.valid) {
    JsonObject d = doc["digital"].to<JsonObject>();
    d["temperature"] = round(digitalData.temperature * 100.0) / 100.0;
    d["humidity"]    = round(digitalData.humidity * 100.0) / 100.0;
    d["timestamp"]   = (unsigned long)now;
  } else {
    doc["digital"] = nullptr;
  }

  // --- aht20 ---
  if (aht20Connected && aht20Initialized) {
    JsonObject h = doc["aht20"].to<JsonObject>();
    h["temperature"] = round(aht20Data.temperature * 100.0) / 100.0;
    h["humidity"]    = round(aht20Data.humidity * 100.0) / 100.0;
    h["timestamp"]   = (unsigned long)now;
  } else {
    doc["aht20"] = nullptr;
  }

  // --- bmp280 ---
  if (bmp280Connected && bmp280Initialized) {
    JsonObject b = doc["bmp280"].to<JsonObject>();
    b["temperature"] = round(bmp280Data.temperature * 100.0) / 100.0;
    b["pressure"]    = round(bmp280Data.pressure * 100.0) / 100.0;
    b["altitude"]    = round(bmp280Data.altitude * 100.0) / 100.0;
    b["timestamp"]   = (unsigned long)now;
  } else {
    doc["bmp280"] = nullptr;
  }

  String payload;
  serializeJson(doc, payload);

  // HTTPS PATCH to Firebase
  WiFiClientSecure client;
  client.setInsecure();           // skip cert verification (dev)

  HTTPClient http;
  String url = String(FIREBASE_DB_URL) + "/sensors.json";
  http.begin(client, url);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(5000);

  int code = http.sendRequest("PATCH", payload);

  if (code == 200) {
    Serial.println(F("  ✅ Firebase updated"));
  } else {
    Serial.print(F("  ❌ Firebase error: "));
    Serial.println(code);
  }

  http.end();
}

// ═══════════════════════════════════════════════
//  Serial Dashboard (compact)
// ═══════════════════════════════════════════════
void printDashboard() {
  int n = (int)analogConnected + (int)digitalConnected
        + (int)(aht20Connected && aht20Initialized)
        + (int)(bmp280Connected && bmp280Initialized);

  Serial.println();
  Serial.println(F("══════════════════════════════════════"));
  Serial.print(F("  DASHBOARD  |  Bus: "));
  Serial.print(busEnabled ? "ON" : "OFF");
  Serial.print(F("  |  Modules: ")); Serial.print(n);
  Serial.print(F("  |  WiFi: "));
  Serial.println(WiFi.status() == WL_CONNECTED ? "OK" : "DOWN");
  Serial.println(F("══════════════════════════════════════"));

  if (n == 0) {
    Serial.println(F("  (no modules detected)"));
  }
  if (analogConnected) {
    Serial.print(F("  TEMT6000 | ")); Serial.print(analogData.brightness, 1);
    Serial.print(F("% | ")); Serial.print(analogData.voltage, 2);
    Serial.println(F("V"));
  }
  if (digitalConnected && digitalData.valid) {
    Serial.print(F("  DHT22   | ")); Serial.print(digitalData.temperature, 1);
    Serial.print(F("°C | ")); Serial.print(digitalData.humidity, 1);
    Serial.println(F("%RH"));
  }
  if (aht20Connected && aht20Initialized) {
    Serial.print(F("  AHT20   | ")); Serial.print(aht20Data.temperature, 1);
    Serial.print(F("°C | ")); Serial.print(aht20Data.humidity, 1);
    Serial.println(F("%RH"));
  }
  if (bmp280Connected && bmp280Initialized) {
    Serial.print(F("  BMP280  | ")); Serial.print(bmp280Data.pressure, 1);
    Serial.print(F("hPa | ")); Serial.print(bmp280Data.altitude, 1);
    Serial.println(F("m"));
  }
  Serial.println(F("══════════════════════════════════════"));
}

// ═══════════════════════════════════════════════
//  SETUP
// ═══════════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println();
  Serial.println(F("╔══════════════════════════════════════╗"));
  Serial.println(F("║  ESP32 I2C Master — Sensor Hub       ║"));
  Serial.println(F("║  WiFiManager + Firebase + Hot-Swap    ║"));
  Serial.println(F("╚══════════════════════════════════════╝"));
  Serial.println();

  // ── 1. I2C master FIRST — must be ready before anything else ──
  Wire.begin(21, 22);          // SDA=21, SCL=22 (explicit is safer)
  Wire.setClock(100000);
  Serial.println(F("  I2C bus started (SDA=21, SCL=22, 100 kHz)"));

  // ── 2. Bus safety: LEDs ──
  pinMode(BUS_LED_GREEN, OUTPUT);
  pinMode(BUS_LED_RED,   OUTPUT);
  digitalWrite(BUS_LED_GREEN, HIGH);   // Bus starts ON → green
  digitalWrite(BUS_LED_RED,   LOW);

  // ── 3. Configure button pin (but do NOT attach interrupt yet) ──
  //    Attaching the ISR before WiFi/NTP causes spurious triggers
  //    during the blocking connection loops, which can toggle
  //    busEnabled to false before the first loop() even runs.
  pinMode(BUS_BUTTON_PIN, INPUT_PULLUP);

  Serial.println(F("🛡️  Bus safety: Button=GPIO14  Green=GPIO27  Red=GPIO26"));
  Serial.println(F("    Press button to toggle I2C bus ON/OFF"));
  Serial.println();

  // ── 4. WiFi via WiFiManager (captive portal if needed) ──
  setupWiFi();

  // ── 5. NOW attach button interrupt — after all blocking init ──
  buttonPressed = false;       // Clear any phantom press
  attachInterrupt(digitalPinToInterrupt(BUS_BUTTON_PIN), busButtonISR, FALLING);
  Serial.println(F("  Button interrupt armed"));
  Serial.println();
}

// ═══════════════════════════════════════════════
//  MAIN LOOP
// ═══════════════════════════════════════════════
void loop() {
  // ── 0. Handle bus button press ──
  handleBusButton();

  // Reconnect WiFi if dropped
  reconnectWiFi();

  if (millis() - lastScan < SCAN_INTERVAL_MS) return;
  lastScan = millis();

  // ── 1. Only scan I2C if bus is enabled ──
  if (busEnabled) {
    // Probe each address
    bool nowAnalog  = probeAddress(ADDR_ANALOG);
    bool nowDigital = probeAddress(ADDR_DIGITAL);
    bool nowAHT20   = probeAddress(ADDR_AHT20);
    bool nowBMP280  = probeAddress(ADDR_BMP280);

    // ── 2. Detect connect / disconnect ──
    if (nowAnalog  && !analogConnected)  Serial.println(F("🟢 TEMT6000 connected"));
    if (!nowAnalog &&  analogConnected)  Serial.println(F("🔴 TEMT6000 removed"));
    analogConnected = nowAnalog;

    if (nowDigital  && !digitalConnected) Serial.println(F("🟢 DHT22 connected"));
    if (!nowDigital &&  digitalConnected) Serial.println(F("🔴 DHT22 removed"));
    digitalConnected = nowDigital;

    if (nowAHT20 && !aht20Connected) {
      Serial.println(F("🟢 AHT20 connected"));
      aht20Initialized = aht.begin();
      if (!aht20Initialized) Serial.println(F("  ⚠ AHT20 init failed"));
    }
    if (!nowAHT20 && aht20Connected) {
      Serial.println(F("🔴 AHT20 removed"));
      aht20Initialized = false;
    }
    aht20Connected = nowAHT20;

    if (nowBMP280 && !bmp280Connected) {
      Serial.println(F("🟢 BMP280 connected"));
      bmp280Initialized = bmp.begin(ADDR_BMP280);
      if (!bmp280Initialized) Serial.println(F("  ⚠ BMP280 init failed"));
    }
    if (!nowBMP280 && bmp280Connected) {
      Serial.println(F("🔴 BMP280 removed"));
      bmp280Initialized = false;
    }
    bmp280Connected = nowBMP280;

    // ── 3. Read sensor data ──
    if (analogConnected)                    readAnalogModule();
    if (digitalConnected)                   readDigitalModule();
    if (aht20Connected  && aht20Initialized)  readAHT20Sensor();
    if (bmp280Connected && bmp280Initialized) readBMP280Sensor();
  }
  // When bus is disabled, sensors remain disconnected (set in handleBusButton)

  // ── 4. Print serial dashboard ──
  printDashboard();

  // ── 5. Publish to Firebase ──
  publishToFirebase();
}
