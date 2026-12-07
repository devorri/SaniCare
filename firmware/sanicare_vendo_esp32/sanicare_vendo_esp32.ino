#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <SPI.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_PWMServoDriver.h>
#include <MFRC522.h>

// ============================================================================
// SANICARE VENDO — ESP32 FIRMWARE (Synced with Supabase `sanicare_*` Schema)
// Hardware: 30-pin ESP32 + MFRC522 RFID + 16x2 I2C LCD + PCA9685 + 2x MG996R + IR Sensor
// Slot A1 (Left Button / CH0):  Sanitary Pouch — PHP 10.00
// Slot A2 (Right Button / CH1): Sanitary Pad   — PHP 5.00
// ============================================================================

// ================= SUPABASE CONFIG =================
const char* SUPABASE_URL      = "https://pjknydsdsgjijjzqifsh.supabase.co";
const char* SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBqa255ZHNkc2dqaWpqenFpZnNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MTA4ODgsImV4cCI6MjExMjE4Njg4OH0.ht-q7ru5Ev41YEEVvLWDK9NweV89q7dIP15kT_KFspo";
const char* MACHINE_ID        = "SC-VENDO-01";

// ================= PIN DEFINITIONS (30-PIN ESP32) =================
#define I2C_SDA        21
#define I2C_SCL        22

#define RFID_SS_PIN    5
#define RFID_RST_PIN   27

#define IR_PIN         34   // Chute drop confirmation sensor (LOW = item detected)
#define BTN_LEFT_POUCH 32   // Left button  -> Slot A1 (Sanitary Pouch - 10 PHP)
#define BTN_RIGHT_PAD  33   // Right button -> Slot A2 (Sanitary Pad   - 5 PHP)

// PCA9685 Servo Channels (MG996R)
#define SERVO_POUCH_CH 0    // Slot A1 (Left / Sanitary Pouch)
#define SERVO_PAD_CH   1    // Slot A2 (Right / Sanitary Pad)

// MG996R Pulse Limits
#define SERVO_STOP_US  1500 // Neutral stop for 360° continuous MG996R
#define SERVO_SPIN_US  1750 // Forward dispense speed for 360° continuous MG996R
#define SERVO_MIN_180  150  // ~0 deg tick (50Hz) for 180° positional MG996R
#define SERVO_MAX_180  600  // ~180 deg tick (50Hz) for 180° positional MG996R

// Hardware Behavior Flags
const bool IS_CONTINUOUS_SERVO = true;  // true = 360° spiral coil, false = 180° pusher
const bool REQUIRE_IR_DROP     = true;  // true = only charge user if IR confirms item dropped
const int  HTTP_TIMEOUT_MS     = 8000;

// ================= HARDWARE OBJECTS =================
LiquidCrystal_I2C lcd(0x27, 16, 2); // Change to 0x3F if your I2C backpack uses 0x3F
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x40);
MFRC522 mfrc522(RFID_SS_PIN, RFID_RST_PIN);

// ================= LIVE SLOT STATE (Synced from public.sanicare_products) =================
// Index 0 = Slot A1 (Sanitary Pouch, PHP 10.00)
// Index 1 = Slot A2 (Sanitary Pad,   PHP 5.00)
int    selectedIdx   = 0;
String slotCodes[2]  = {"A1", "A2"};
String slotNames[2]  = {"Sanitary Pouch", "Sanitary Pad"};
float  slotPrices[2] = {10.0, 5.0};
int    slotStocks[2] = {14, 18};
bool   slotActive[2] = {true, true};

// Non-flicker LCD cache
String lastLcdL1 = "";
String lastLcdL2 = "";

// Timers
unsigned long lastSyncMs     = 0;
unsigned long lastCardTapMs  = 0;
const unsigned long SYNC_INTERVAL_MS   = 15000; // Sync products + heartbeat every 15s
const unsigned long TAP_COOLDOWN_MS    = 2000;  // Prevent accidental double-tap

// ================= LCD HELPERS (FLICKER-FREE) =================
String pad16(const String& s) {
  String out = s.substring(0, 16);
  while (out.length() < 16) out += " ";
  return out;
}

void showLCD(const String& line1, const String& line2, bool force = false) {
  String l1 = pad16(line1);
  String l2 = pad16(line2);
  if (!force && l1 == lastLcdL1 && l2 == lastLcdL2) return;
  lastLcdL1 = l1;
  lastLcdL2 = l2;
  lcd.setCursor(0, 0);
  lcd.print(l1);
  lcd.setCursor(0, 1);
  lcd.print(l2);
}

void showIdleScreen(bool force = false) {
  String side = (selectedIdx == 0) ? "[A1]" : "[A2]";
  String l1 = side + " " + slotNames[selectedIdx];
  String l2;
  if (!slotActive[selectedIdx]) {
    l2 = "SLOT DISABLED";
  } else if (slotStocks[selectedIdx] <= 0) {
    l2 = "OUT OF STOCK";
  } else {
    l2 = "P" + String(slotPrices[selectedIdx], 0) + " STK:" + String(slotStocks[selectedIdx]) + " TAP";
  }
  showLCD(l1, l2, force);
}

// ================= URL & SUPABASE HELPERS =================
String urlEncodeColons(const String& raw) {
  String out = raw;
  out.replace(":", "%3A");
  return out;
}

void addSupabaseHeaders(HTTPClient& http, bool minimalReturn = false) {
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);
  http.addHeader("Content-Type", "application/json");
  if (minimalReturn) {
    http.addHeader("Prefer", "return=minimal");
  }
}

bool ensureWiFi() {
  if (WiFi.status() == WL_CONNECTED) return true;
  WiFi.reconnect();
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 4000) {
    delay(200);
  }
  return WiFi.status() == WL_CONNECTED;
}

// ================= 1. SYNC SLOTS (sanicare_products) & HEARTBEAT (sanicare_machines) =================
void syncProductsAndHeartbeat() {
  if (!ensureWiFi()) return;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;

  // Fetch both active & disabled slots so disabled slots immediately reflect on the LCD
  String url = String(SUPABASE_URL) + "/rest/v1/sanicare_products?select=slot,name,price,stock,active&order=slot.asc";
  if (http.begin(client, url)) {
    addSupabaseHeaders(http);
    int code = http.GET();
    if (code == 200) {
      String payload = http.getString();
      JsonDocument doc;
      if (!deserializeJson(doc, payload)) {
        for (JsonObject row : doc.as<JsonArray>()) {
          String slot = row["slot"].as<String>();
          slot.toUpperCase();
          int idx = (slot == "A1") ? 0 : (slot == "A2") ? 1 : -1;
          if (idx >= 0) {
            slotNames[idx]  = row["name"].as<String>();
            slotPrices[idx] = row["price"].as<float>();
            slotStocks[idx] = row["stock"].as<int>();
            slotActive[idx] = row["active"].as<bool>();
          }
        }
      }
    } else {
      Serial.println("[SYNC] Products HTTP error: " + String(code));
    }
    http.end();
  }

  // Update live telemetry in sanicare_machines (PostgreSQL accepts "now" for TIMESTAMPTZ, NOT "now()")
  String hbUrl = String(SUPABASE_URL) + "/rest/v1/sanicare_machines?machine_id=eq." + String(MACHINE_ID);
  if (http.begin(client, hbUrl)) {
    addSupabaseHeaders(http, true);
    JsonDocument hb;
    hb["online"]          = true;
    hb["wifi_signal_pct"] = constrain(2 * (WiFi.RSSI() + 100), 0, 100);
    hb["last_heartbeat"]  = "now";
    String body;
    serializeJson(hb, body);
    int code = http.PATCH(body);
    if (code < 200 || code >= 300) {
      Serial.println("[SYNC] Heartbeat HTTP error: " + String(code));
    }
    http.end();
  }
}

// ================= 2. PUSH UNREGISTERED RFID UID TO sanicare_machines =================
// Auto-populates the Admin Dashboard "Register This Card" banner via Realtime!
void reportScannedUID(const String& uid) {
  if (!ensureWiFi()) return;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;

  String url = String(SUPABASE_URL) + "/rest/v1/sanicare_machines?machine_id=eq." + String(MACHINE_ID);
  if (http.begin(client, url)) {
    addSupabaseHeaders(http, true);
    JsonDocument doc;
    doc["last_scanned_uid"] = uid;
    doc["last_scanned_at"]  = "now";
    doc["last_heartbeat"]   = "now";
    String body;
    serializeJson(doc, body);
    http.PATCH(body);
    http.end();
  }
}

// ================= 3. LOOK UP USER IN sanicare_users BY NORMALIZED COLON-HEX UID =================
bool fetchUserByUID(const String& uid, String& fullName, float& credit, String& status, String& role) {
  if (!ensureWiFi()) return false;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;

  String url = String(SUPABASE_URL) + "/rest/v1/sanicare_users?rfid_uid=eq." + urlEncodeColons(uid) + "&select=full_name,credit,status,role";
  if (!http.begin(client, url)) return false;

  addSupabaseHeaders(http);
  int code = http.GET();
  if (code != 200) {
    Serial.println("[USER] Lookup HTTP error: " + String(code));
    http.end();
    return false;
  }

  String payload = http.getString();
  http.end();

  JsonDocument doc;
  if (deserializeJson(doc, payload)) return false;

  JsonArray arr = doc.as<JsonArray>();
  if (arr.size() == 0) return false;

  fullName = arr[0]["full_name"].as<String>();
  credit   = arr[0]["credit"].as<float>();
  status   = arr[0]["status"].as<String>();
  role     = arr[0]["role"].as<String>();
  return true;
}

// ================= 4. ACTUATE MG996R SERVO + IR DROP CONFIRMATION =================
bool spinAndCheckIR(uint8_t ch, unsigned long maxSpinMs) {
  bool itemDropped = false;

  if (IS_CONTINUOUS_SERVO) {
    pwm.writeMicroseconds(ch, SERVO_SPIN_US);
    unsigned long startMs = millis();
    while (millis() - startMs < maxSpinMs) {
      if (digitalRead(IR_PIN) == LOW) {
        itemDropped = true;
        delay(180); // Small follow-through so coil finishes clearing item
        break;
      }
      delay(10);
    }
    pwm.writeMicroseconds(ch, SERVO_STOP_US);
  } else {
    pwm.setPWM(ch, 0, SERVO_MAX_180);
    unsigned long startMs = millis();
    while (millis() - startMs < 1500) {
      if (digitalRead(IR_PIN) == LOW) {
        itemDropped = true;
      }
      delay(10);
    }
    pwm.setPWM(ch, 0, SERVO_MIN_180);
    delay(600);
  }

  return itemDropped;
}

bool dispenseFromSlot(int idx) {
  uint8_t ch = (idx == 0) ? SERVO_POUCH_CH : SERVO_PAD_CH;

  // Attempt 1
  if (spinAndCheckIR(ch, 3200)) return true;

  // Attempt 2: Short jam-recovery nudge if IR sensor didn't detect a drop
  if (REQUIRE_IR_DROP) {
    showLCD("Retrying Slot...", "Please Wait");
    delay(250);
    if (spinAndCheckIR(ch, 1500)) return true;
  }

  return false;
}

// ================= 5. ATOMIC RPC COMMIT (`dispense_vendo_item`) =================
// Deducts credit, decrements stock, and inserts 'dispense' row into sanicare_logs atomically.
bool commitDispenseRPC(const String& uid, const String& slotCode, float& balanceAfter, String& errorMsg) {
  if (!ensureWiFi()) {
    errorMsg = "No WiFi";
    return false;
  }

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;

  String url = String(SUPABASE_URL) + "/rest/v1/rpc/dispense_vendo_item";
  if (!http.begin(client, url)) {
    errorMsg = "HTTP Init Fail";
    return false;
  }

  addSupabaseHeaders(http);
  JsonDocument req;
  req["p_rfid_uid"]   = uid;      // Normalized uppercase colon-hex e.g. "E4:7A:2B:91"
  req["p_product_id"] = slotCode; // "A1" (Sanitary Pouch) or "A2" (Sanitary Pad)

  String body;
  serializeJson(req, body);

  int code = http.POST(body);
  if (code != 200) {
    Serial.println("[RPC] HTTP error: " + String(code));
    http.end();
    errorMsg = "HTTP " + String(code);
    return false;
  }

  String resp = http.getString();
  http.end();

  JsonDocument resDoc;
  if (deserializeJson(resDoc, resp)) {
    errorMsg = "Bad JSON";
    return false;
  }

  if (resDoc["ok"] == true) {
    balanceAfter = resDoc["balance_after"].as<float>();
    return true;
  } else {
    errorMsg = resDoc["error"].as<String>();
    return false;
  }
}

// ================= SETUP =================
void setup() {
  Serial.begin(115200);

  pinMode(IR_PIN, INPUT); // GPIO34 is input-only (no internal pull-up; IR module drives HIGH/LOW)
  pinMode(BTN_LEFT_POUCH, INPUT_PULLUP);
  pinMode(BTN_RIGHT_PAD, INPUT_PULLUP);

  Wire.begin(I2C_SDA, I2C_SCL);
  lcd.init();
  lcd.backlight();
  showLCD("SaniCare Vendo", "Starting WiFi...", true);

  pwm.begin();
  pwm.setOscillatorFrequency(27000000);
  pwm.setPWMFreq(50);
  if (IS_CONTINUOUS_SERVO) {
    pwm.writeMicroseconds(SERVO_POUCH_CH, SERVO_STOP_US);
    pwm.writeMicroseconds(SERVO_PAD_CH, SERVO_STOP_US);
  } else {
    pwm.setPWM(SERVO_POUCH_CH, 0, SERVO_MIN_180);
    pwm.setPWM(SERVO_PAD_CH, 0, SERVO_MIN_180);
  }

  SPI.begin();
  mfrc522.PCD_Init();

  WiFiManager wm;
  wm.setConfigPortalTimeout(180);
  showLCD("WiFi Setup AP:", "SaniCare-Vendo", true);

  if (!wm.autoConnect("SaniCare-Vendo-Setup")) {
    showLCD("WiFi Failed!", "Restarting...", true);
    delay(2000);
    ESP.restart();
  }

  showLCD("WiFi Connected", WiFi.localIP().toString(), true);
  delay(1200);

  syncProductsAndHeartbeat();
  showIdleScreen(true);
}

// ================= MAIN LOOP =================
void loop() {
  // 1. Slot Selection Buttons: Left = A1 (Sanitary Pouch P10) | Right = A2 (Sanitary Pad P5)
  if (digitalRead(BTN_LEFT_POUCH) == LOW) {
    selectedIdx = 0;
    showIdleScreen();
    delay(220);
  } else if (digitalRead(BTN_RIGHT_PAD) == LOW) {
    selectedIdx = 1;
    showIdleScreen();
    delay(220);
  }

  // 2. Periodic Cloud Sync & Heartbeat (every 15s)
  if (millis() - lastSyncMs >= SYNC_INTERVAL_MS) {
    lastSyncMs = millis();
    syncProductsAndHeartbeat();
    showIdleScreen();
  }

  // 3. Cooldown guard + Poll MFRC522 RFID Reader
  if (millis() - lastCardTapMs < TAP_COOLDOWN_MS) return;
  if (!mfrc522.PICC_IsNewCardPresent() || !mfrc522.PICC_ReadCardSerial()) return;

  lastCardTapMs = millis();

  // Format UID as uppercase colon-separated hex (e.g., "E4:7A:2B:91") to match web app & Supabase
  String uid = "";
  for (byte i = 0; i < mfrc522.uid.size; i++) {
    if (i > 0) uid += ":";
    if (mfrc522.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(mfrc522.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();

  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();

  Serial.println("[RFID] Card Tapped: " + uid);
  showLCD("Checking RFID...", uid, true);

  // 4. Verify Card in public.sanicare_users
  String userName = "";
  float  credit   = 0.0;
  String status   = "";
  String role     = "";

  if (!fetchUserByUID(uid, userName, credit, status, role)) {
    // Push unregistered UID to sanicare_machines.last_scanned_uid so Admin sees it live
    reportScannedUID(uid);
    showLCD("Unregistered ID", uid, true);
    delay(2500);
    showIdleScreen(true);
    return;
  }

  // 5. Block Locked Cards (Frozen by member or admin)
  if (status != "active") {
    showLCD("Card Locked!", "Unlock on Web", true);
    delay(2500);
    showIdleScreen(true);
    return;
  }

  // 6. Refresh live slot prices, active state, and stock right before dispensing
  syncProductsAndHeartbeat();
  float price  = slotPrices[selectedIdx];
  int   stock  = slotStocks[selectedIdx];
  bool  active = slotActive[selectedIdx];

  if (!active) {
    showLCD(slotNames[selectedIdx], "SLOT DISABLED", true);
    delay(2200);
    showIdleScreen(true);
    return;
  }

  if (stock <= 0) {
    showLCD(slotNames[selectedIdx], "OUT OF STOCK", true);
    delay(2200);
    showIdleScreen(true);
    return;
  }

  if (credit < price) {
    showLCD("Low Bal: P" + String(credit, 2), "Need: P" + String(price, 2), true);
    delay(2500);
    showIdleScreen(true);
    return;
  }

  // 7. Actuate MG996R Servo + Check IR Drop Sensor
  showLCD("Hi " + userName, "Dispensing " + slotCodes[selectedIdx], true);
  bool dropped = dispenseFromSlot(selectedIdx);

  // Protect user: if IR drop is required and item never dropped even after retry, DO NOT CHARGE!
  if (REQUIRE_IR_DROP && !dropped) {
    showLCD("Dispense Failed", "No Credit Used", true);
    Serial.println("[VENDO] IR did not detect drop — aborted charge.");
    delay(2800);
    showIdleScreen(true);
    return;
  }

  // 8. Commit Atomic Transaction via Supabase RPC (`dispense_vendo_item`)
  float  balanceAfter = credit;
  String errMsg       = "";
  if (commitDispenseRPC(uid, slotCodes[selectedIdx], balanceAfter, errMsg)) {
    showLCD("Thank You!", "Bal: P" + String(balanceAfter, 2), true);
  } else {
    showLCD("Sync Error:", errMsg, true);
  }

  delay(2500);
  syncProductsAndHeartbeat();
  showIdleScreen(true);
}
