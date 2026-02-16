#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ArduinoJson.h> // Make sure to install ArduinoJson library via Library Manager

// =============================================================
// WIFI CONFIGURATION
// =============================================================
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// =============================================================
// PINS
// =============================================================
const int LAMP_PIN = D1; // Pin connected to the Relay/Mosfet for the Lamp
const int LED_PIN = LED_BUILTIN; // Onboard LED for status

// =============================================================
// GLOBAL VARIABLES
// =============================================================
ESP8266WebServer server(80);

// Timer State
String phase = "study"; // "study" or "break"
unsigned long lastUpdate = 0;
long remainingMs = 24 * 60 * 1000; // Default 24 mins

// Settings
int studyMinutes = 24;
int breakMinutes = 5;

// =============================================================
// HELPER FUNCTIONS
// =============================================================

void setCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleOptions() {
  setCorsHeaders();
  server.send(204);
}

void handleStatus() {
  setCorsHeaders();
  
  // Create JSON response
  // Using manual string concatenation to avoid ArduinoJson dependency for simple serialization
  // (But ArduinoJson is recommended for parsing)
  String json = "{";
  json += "\"phase\":\"" + phase + "\",";
  json += "\"remaining_ms\":" + String(remainingMs) + ",";
  json += "\"study_minutes\":" + String(studyMinutes) + ",";
  json += "\"break_minutes\":" + String(breakMinutes);
  json += "}";
  
  server.send(200, "application/json", json);
}

void handleConfig() {
  setCorsHeaders();
  if (server.method() != HTTP_POST) {
    server.send(405, "text/plain", "Method Not Allowed");
    return;
  }

  if (server.hasArg("plain") == false) {
    server.send(400, "text/plain", "Body not received");
    return;
  }

  String body = server.arg("plain");
  
  // Parse JSON
  StaticJsonDocument<200> doc;
  DeserializationError error = deserializeJson(doc, body);

  if (error) {
    server.send(400, "text/plain", "Invalid JSON");
    return;
  }

  bool updated = false;

  if (doc.containsKey("study_minutes")) {
    int newTime = doc["study_minutes"];
    if (newTime > 0) {
      studyMinutes = newTime;
      // Only reset if we are currently in study mode
      if (phase == "study") {
        remainingMs = (long)studyMinutes * 60 * 1000;
      }
      updated = true;
    }
  }

  if (doc.containsKey("break_minutes")) {
    int newTime = doc["break_minutes"];
    if (newTime > 0) {
      breakMinutes = newTime;
      // Only reset if we are currently in break mode
      if (phase == "break") {
        remainingMs = (long)breakMinutes * 60 * 1000;
      }
      updated = true;
    }
  }

  if (doc.containsKey("command")) {
    const char* cmd = doc["command"];
    if (strcmp(cmd, "start") == 0) {
      phase = "study";
      remainingMs = (long)studyMinutes * 60 * 1000;
      lastUpdate = millis();
      updated = true;
    }
  }

  server.send(200, "application/json", "{\"status\":\"ok\"}");
}

// =============================================================
// SETUP
// =============================================================
void setup() {
  Serial.begin(115200);
  pinMode(LAMP_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  
  // Initial State
  digitalWrite(LAMP_PIN, LOW); // Off
  digitalWrite(LED_PIN, HIGH); // Off (Builtin LED is usually active LOW)

  // Connect to WiFi
  Serial.println();
  Serial.print("Connecting to ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  
  Serial.println("");
  Serial.println("WiFi connected");
  Serial.print("IP address: ");
  Serial.println(WiFi.localIP());

  // Setup Routes
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/config", HTTP_POST, handleConfig);
  server.on("/config", HTTP_OPTIONS, handleOptions); // Handle CORS preflight
  server.on("/status", HTTP_OPTIONS, handleOptions);
  
  server.begin();
  Serial.println("HTTP server started");
  
  lastUpdate = millis();
}

// =============================================================
// LOOP
// =============================================================
void loop() {
  server.handleClient();

  // Timer Logic
  unsigned long now = millis();
  unsigned long elapsed = now - lastUpdate;
  
  if (elapsed >= 1000) {
    lastUpdate = now;
    remainingMs -= elapsed;

    if (remainingMs <= 0) {
      // Phase Switch
      if (phase == "study") {
        phase = "break";
        remainingMs = (long)breakMinutes * 60 * 1000;
        Serial.println("Switching to BREAK");
      } else {
        phase = "study";
        remainingMs = (long)studyMinutes * 60 * 1000;
        Serial.println("Switching to STUDY");
      }
    }
    
    // Lamp Control Logic
    // Example: Lamp ON during Study, OFF during Break
    if (phase == "study") {
      digitalWrite(LAMP_PIN, HIGH); // ON
      digitalWrite(LED_PIN, LOW);   // ON (Active Low)
    } else {
      digitalWrite(LAMP_PIN, LOW);  // OFF
      digitalWrite(LED_PIN, HIGH);  // OFF
    }
  }
}
