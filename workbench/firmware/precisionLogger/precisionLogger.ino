#include <SPI.h>
#include <Wire.h>

constexpr byte cs = 10;
constexpr byte rtc = 0x68;

bool setClock() {
  const byte beforeMidnight[] = {0, 0x59, 0x59, 0x23, 7, 0x31, 0x12, 0x22};
  Wire.beginTransmission(rtc);
  Wire.write(beforeMidnight, sizeof(beforeMidnight));
  return Wire.endTransmission() == 0;
}

uint16_t sampleAdc() {
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(cs, LOW);
  SPI.transfer(1);
  const byte high = SPI.transfer(0x80) & 3;
  const byte low = SPI.transfer(0);
  digitalWrite(cs, HIGH);
  SPI.endTransaction();
  return (uint16_t(high) << 8) | low;
}

void reportClock() {
  Wire.beginTransmission(rtc);
  Wire.write(0);
  if (Wire.endTransmission(false) || Wire.requestFrom(rtc, byte(7)) != 7) {
    Serial.println(F("RTC NACK"));
    return;
  }
  byte fields[7];
  for (byte &field : fields) field = Wire.read();
  Serial.print(F("RTC "));
  Serial.print(fields[6], HEX);
  const byte order[] = {5, 4, 2, 1, 0};
  for (byte index : order) {
    const byte field = fields[index];
    Serial.print(' ');
    if (field < 16) Serial.print('0');
    Serial.print(field, HEX);
  }
  Serial.println();
}

void setup() {
  Serial.begin(115200);
  pinMode(cs, OUTPUT);
  digitalWrite(cs, HIGH);
  SPI.begin();
  Wire.begin();
  Serial.print(F("ADC CH0="));
  Serial.println(sampleAdc());
  if (!setClock()) {
    Serial.println(F("RTC NACK"));
    return;
  }
  delay(1040);
  reportClock();
}
void loop() {}
