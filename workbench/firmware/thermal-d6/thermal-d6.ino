constexpr uint8_t LED_PIN = 6;
constexpr uint8_t SENSOR_PIN = A0;
constexpr unsigned long SAMPLE_MS = 100;
constexpr uint16_t ALARM_ON_ADC = 30U * 1024U / 500U;
constexpr uint16_t ALARM_OFF_ADC = 28U * 1024U / 500U;

bool alarm = false;
unsigned long sampledAt = 0;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("READY thermal"));
}

void loop() {
  const unsigned long now = millis();
  if (now - sampledAt < SAMPLE_MS) return;
  sampledAt = now;
  const unsigned int adc = analogRead(SENSOR_PIN);
  const float temperature = adc * (500.0f / 1024.0f);
  if (adc >= ALARM_ON_ADC) alarm = true;
  if (adc <= ALARM_OFF_ADC) alarm = false;
  digitalWrite(LED_PIN, alarm);
  Serial.print(temperature, 1);
  Serial.print(F(" C  ADC="));
  Serial.print(adc);
  Serial.println(alarm ? F("  ALARM ON") : F("  ALARM OFF"));
}
