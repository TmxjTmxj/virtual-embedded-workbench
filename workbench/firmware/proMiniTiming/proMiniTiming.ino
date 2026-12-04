void setup() {
  pinMode(9, OUTPUT);
  digitalWrite(9, LOW);
  Serial.begin(9600);
  const int input = analogRead(A0);
  Serial.print(F("ADC="));
  Serial.println(input);
  delay(40);
  digitalWrite(9, input >= 480 && input <= 544);
}

void loop() {}
