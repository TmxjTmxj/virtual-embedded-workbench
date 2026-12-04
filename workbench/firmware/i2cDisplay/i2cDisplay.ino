#include <Wire.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 32, &Wire, -1, 100000, 100000);

void setup() {
  Serial.begin(115200);
  Wire.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3c);
}

void loop() {
  Wire.beginTransmission(0x48);
  Wire.write(0);
  const bool ready = Wire.endTransmission(false) == 0 &&
    Wire.requestFrom(uint8_t(0x48), uint8_t(2)) == 2;
  display.clearDisplay();
  if (ready) {
    const uint8_t high = Wire.read();
    const uint8_t low = Wire.read();
    const int16_t temperatureEighths = int16_t((uint16_t(high) << 8) | low) >> 5;
    const int width = constrain(temperatureEighths / 4, 1, 128);
    display.fillRect(0, 0, width, 8, SSD1306_WHITE);
    Serial.print(F("TEMP_Q8="));
    Serial.println(temperatureEighths);
  } else {
    display.drawFastHLine(0, 15, 128, SSD1306_WHITE);
    Serial.println(F("ERR:LM75B"));
  }
  display.display();
  delay(100);
}
