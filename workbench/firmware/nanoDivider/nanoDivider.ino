void setup() {
  Serial.begin(115200);
  pinMode(9, OUTPUT);
  const int primary = analogRead(A6);
  const int reference = analogRead(A7);
  digitalWrite(9, primary > 400 && primary < 620 && reference > 1000);
  Serial.print(F("A6="));
  Serial.print(primary);
  Serial.print(F(" A7="));
  Serial.println(reference);
}

void loop() {}
