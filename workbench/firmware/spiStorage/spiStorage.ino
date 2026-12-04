#include <SPI.h>

constexpr uint8_t CHIP_SELECT = 10;
constexpr uint16_t ADDRESS = 0x013F;

void selectMemory() {
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(CHIP_SELECT, LOW);
}

void releaseMemory() {
  digitalWrite(CHIP_SELECT, HIGH);
  SPI.endTransaction();
}

void addressCommand(uint8_t command, uint16_t address) {
  SPI.transfer(command);
  SPI.transfer(highByte(address));
  SPI.transfer(lowByte(address));
}

uint8_t readAt(uint16_t address) {
  selectMemory();
  addressCommand(0x03, address);
  uint8_t value = SPI.transfer(0);
  releaseMemory();
  return value;
}

void setup() {
  digitalWrite(CHIP_SELECT, HIGH);
  pinMode(CHIP_SELECT, OUTPUT);
  SPI.begin();
  Serial.begin(115200);

  selectMemory();
  SPI.transfer(0x06);
  releaseMemory();

  selectMemory();
  addressCommand(0x02, ADDRESS);
  SPI.transfer(0xA5);
  SPI.transfer(0x5A);
  releaseMemory();

  const unsigned long start = millis();
  uint8_t status;
  do {
    selectMemory();
    SPI.transfer(0x05);
    status = SPI.transfer(0);
    releaseMemory();
    if (status == 0xFF) break;
    if (status & 1) delay(1);
  } while ((status & 1) && millis() - start < 20);

  const uint8_t tail = readAt(ADDRESS);
  const uint8_t wrapped = readAt(ADDRESS & ~63);
  if (tail == 0xA5 && wrapped == 0x5A) Serial.println(F("SPI OK A5 5A"));
  else Serial.println(F("SPI FAIL"));
}

void loop() {}
