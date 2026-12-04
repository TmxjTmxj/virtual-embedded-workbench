#include <SPI.h>
#include <Wire.h>

constexpr uint8_t primary = 10;
constexpr uint8_t backup = 7;

void select(uint8_t pin) {
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(pin, LOW);
}

void release(uint8_t pin) {
  digitalWrite(pin, HIGH);
  SPI.endTransaction();
}

uint8_t storeAndRead(uint8_t pin, uint8_t value) {
  select(pin);
  SPI.transfer(0x06);
  release(pin);
  select(pin);
  SPI.transfer(0x02);
  SPI.transfer(0);
  SPI.transfer(0x20);
  SPI.transfer(value);
  release(pin);
  delay(6);
  select(pin);
  SPI.transfer(0x03);
  SPI.transfer(0);
  SPI.transfer(0x20);
  const uint8_t observed = SPI.transfer(0);
  release(pin);
  return observed;
}

void setup() {
  digitalWrite(primary, HIGH);
  pinMode(primary, OUTPUT);
  digitalWrite(backup, HIGH);
  pinMode(backup, OUTPUT);
  Serial.begin(115200);
  SPI.begin();
  Wire.begin();
  delay(20);
  Wire.beginTransmission(0x48);
  Wire.write(0);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(0x48, 2) != 2) {
    Serial.println(F("SENSOR NACK"));
    return;
  }
  const uint8_t wholeDegrees = Wire.read();
  Wire.read();
  const uint8_t first = storeAndRead(primary, wholeDegrees);
  const uint8_t second = storeAndRead(backup, wholeDegrees ^ 0xA5);
  Serial.print(F("PRIMARY="));
  Serial.print(first);
  Serial.print(F(" BACKUP="));
  Serial.println(second);
}

void loop() {}
