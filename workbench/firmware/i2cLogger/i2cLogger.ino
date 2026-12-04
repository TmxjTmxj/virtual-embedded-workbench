#include <Wire.h>

constexpr uint8_t SENSOR = 0x48;
constexpr uint8_t EEPROM = 0x50;
constexpr uint16_t SLOT = 0x0020;

bool sampleTemperature(int16_t &eighths) {
  Wire.beginTransmission(SENSOR);
  Wire.write(uint8_t(0));  // Temp register pointer
  if (Wire.endTransmission(false) != 0) {
    Serial.println(F("ERR:LM75B address or pointer"));
    return false;
  }
  if (Wire.requestFrom(SENSOR, uint8_t(2)) != 2) {
    Serial.println(F("ERR:LM75B read"));
    return false;
  }
  const uint8_t high = Wire.read();
  const uint8_t low = Wire.read();
  const uint16_t raw = (uint16_t(high) << 8) | low;
  eighths = int16_t(raw) / 32;
  return true;
}

void setWordAddress(uint16_t address) {
  Wire.write(uint8_t(address >> 8));
  Wire.write(uint8_t(address & 0xff));
}

bool remember(int16_t reading) {
  Wire.beginTransmission(EEPROM);
  setWordAddress(SLOT);
  Wire.write(uint8_t(uint16_t(reading) >> 8));
  Wire.write(uint8_t(reading & 0xff));
  if (Wire.endTransmission() != 0) {
    Serial.println(F("ERR:EEPROM write"));
    return false;
  }
  const unsigned long start = millis();
  while (millis() - start < 20) {
    Wire.beginTransmission(EEPROM);
    if (Wire.endTransmission() == 0) return true;
    delayMicroseconds(200);
  }
  Serial.println(F("ERR:EEPROM timeout"));
  return false;
}

bool readBack(int16_t &reading) {
  Wire.beginTransmission(EEPROM);
  setWordAddress(SLOT);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(EEPROM, uint8_t(2)) != 2) {
    Serial.println(F("ERR:EEPROM read"));
    return false;
  }
  const uint8_t high = Wire.read();
  const uint8_t low = Wire.read();
  reading = int16_t((uint16_t(high) << 8) | low);
  return true;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000);
  Wire.setWireTimeout(25000, true);
  delay(25);
}

void loop() {
  static int16_t logged = INT16_MIN;
  int16_t temperature, check;
  if (sampleTemperature(temperature)) {
    Serial.print(F("TEMP_Q8="));
    Serial.println(temperature);
    if (temperature != logged && remember(temperature) && readBack(check)) {
      if (check == temperature) {
        Serial.print(F("LOG_Q8="));
        Serial.println(check);
        logged = temperature;
      } else Serial.println(F("ERR:EEPROM verify"));
    }
  }
  delay(250);
}
