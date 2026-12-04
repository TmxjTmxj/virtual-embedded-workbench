constexpr uint8_t BUTTON_PIN = 2;
constexpr uint8_t LED_PIN = 9;
constexpr unsigned long DEBOUNCE_MS = 25;

bool lastReading = HIGH;
bool stableReading = HIGH;
bool led = false;
unsigned long changedAt = 0;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("READY button"));
}

void loop() {
  const bool reading = digitalRead(BUTTON_PIN);
  const unsigned long now = millis();
  if (reading != lastReading) {
    lastReading = reading;
    changedAt = now;
  }
  if (reading != stableReading && now - changedAt >= DEBOUNCE_MS) {
    stableReading = reading;
    if (stableReading == LOW) {
      led = !led;
      digitalWrite(LED_PIN, led);
      Serial.println(led ? F("LED ON") : F("LED OFF"));
    }
  }
}
