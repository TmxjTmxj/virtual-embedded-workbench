constexpr uint8_t SIGNAL_PIN = 9;
constexpr unsigned long FRAME_US = 20000;

void setup() {
  pinMode(SIGNAL_PIN, OUTPUT);
}

void loop() {
  const unsigned long start = micros();
  const unsigned int pulse = millis() < 100 ? 1200 : 1800;
  digitalWrite(SIGNAL_PIN, HIGH);
  delayMicroseconds(pulse);
  digitalWrite(SIGNAL_PIN, LOW);
  while (micros() - start < FRAME_US) {}
}
