# IoT Sensor Hub — Project Report

This report provides a comprehensive overview of the IoT Sensor Hub project, detailing its architecture, hardware components, and software stack.

## Architecture Overview

The system is a distributed IoT application designed to gather environmental data using various sensors, aggregate it via an ESP32 master node, push it to a cloud database (Firebase), and display it in real-time on a web dashboard served by a Node.js backend. 

The project features a **hot-swappable I2C bus architecture**, allowing sensors to be connected or disconnected safely while the system is running.

```mermaid
flowchart TD
    subgraph Sensors
        A[Analog Module: TEMT6000\nArduino Slave 0x10]
        B[Digital Module: DHT22\nArduino Slave 0x11]
        C[Native I2C: AHT20\n0x38]
        D[Native I2C: BMP280\n0x77]
    end

    ESP32[ESP32 I2C Master\nwith WiFiManager]
    
    Sensors <-->|I2C Bus| ESP32
    
    ESP32 -->|HTTPS PATCH| Firebase[(Firebase RTDB)]
    
    Firebase -->|Server-Sent Events| NodeServer[Node.js Backend Server]
    
    NodeServer <-->|WebSocket & REST API| ReactApp[React Web Dashboard]
```

---

## 1. ESP32 I2C Master (`master/master.ino`)

The core of the hardware system is the ESP32 micro-controller, which acts as the **I2C Master** and WiFi gateway.

*   **WiFi Management**: Uses `WiFiManager` to provide a seamless setup experience. On the first boot, it creates a captive portal access point (`SensorHub-Setup`). Once configured, credentials are saved to flash memory for automatic reconnection.
*   **Sensor Polling**: Scans the I2C bus every 500ms for connected sensors. It dynamically detects the presence or absence of modules, enabling true plug-and-play behavior.
*   **Bus Safety Mechanism**: Features a physical push button with hardware/software debouncing to toggle the I2C bus ON and OFF. This prevents electrical spikes and I2C lockups when hot-plugging sensor modules. Visual feedback is provided via Green (Bus ON) and Red (Bus OFF) LEDs.
*   **Firebase Integration**: Uploads aggregated sensor data to Firebase Realtime Database every 3 seconds via an HTTPS REST `PATCH` request using `ArduinoJson`, eliminating the need for heavy Firebase SDKs.

## 2. Sensor Modules

The I2C bus supports up to four distinct sensor modules. Two are native I2C sensors, and two are custom Arduino-based I2C slave devices.

### Analog Sensor Module (`analog/analog.ino`)
*   **Hardware**: Arduino ATmega328P acting as an I2C slave (Address: `0x10`) reading a TEMT6000 ambient light sensor.
*   **Functionality**: Continuously samples the analog pin, calculates raw value, voltage, and brightness percentage. When the ESP32 requests data, an interrupt is triggered, and a 6-byte big-endian payload is transmitted back.

### Digital Sensor Module (`digital/digital.ino`)
*   **Hardware**: Arduino ATmega328P acting as an I2C slave (Address: `0x11`) interfacing with a DHT22 digital temperature and humidity sensor.
*   **Functionality**: Samples the DHT22 every 2 seconds. Transmits a 4-byte payload containing temperature and humidity (multiplied by 100 to send as integers) upon request from the master.

### Native I2C Sensors (`i2c/i2c.ino` for testing)
*   **AHT20 (Address `0x38`)**: Provides highly accurate temperature and humidity readings.
*   **BMP280 (Address `0x77`)**: Provides barometric pressure, temperature, and calculated altitude readings.

## 3. Node.js Backend Server (`server/index.js`)

The backend bridges the cloud database with the frontend application, handling authentication and real-time data streaming.

*   **Firebase Connection**: Subscribes to Firebase RTDB using Server-Sent Events (SSE). This provides instantaneous updates whenever the ESP32 pushes new data, without polling.
*   **Real-time WebSocket**: Pushes sensor updates and connection statuses to the React frontend via a WebSocket connection.
*   **REST API & Authentication**: Provides endpoints for login (`/api/login`), historical data (`/api/history`), and current status (`/api/status`). Secures routes using JWT (JSON Web Tokens) and bcrypt for password hashing.
*   **History Management**: Maintains an in-memory buffer of the last 50 readings per sensor to quickly serve data for sparkline charts on the dashboard.

## 4. React Frontend Dashboard (`dashboard/`)

A modern, responsive Single Page Application (SPA) built with React and Vite.

*   **Real-time UI**: Connects to the Node.js backend via WebSockets to reflect sensor data instantly as it arrives from the ESP32.
*   **Components**: Utilizes modular components like `SensorCard`, `GaugeChart`, `SparkLine`, and `ModuleStatus` to visualize the data beautifully.
*   **Historical Analysis**: Includes a history page (via `HistoryChart.jsx`) allowing users to view past trends and data points.
*   **Authentication**: Protected by a login screen (`LoginPage.jsx`) that authenticates against the Node.js API before granting access to the dashboard.

---

### Summary of Achievements
*   Successfully implemented a robust, hot-swappable I2C architecture.
*   Created a resilient network layer with captive portal fallback.
*   Built a full-stack data pipeline from edge micro-controllers to a real-time web interface.
*   Version controlled and successfully pushed the codebase to a public GitHub repository.
