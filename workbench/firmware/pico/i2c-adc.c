#include <stdint.h>
#define REG(address) (*(volatile uint32_t *)(address))
#define UART 0x40034000u
#define I2C 0x40044000u
#define ADC 0x4004c000u
#define IO 0x40014000u
#define PADS 0x4001c000u
#define TIMER 0x40054000u
#define BIT(bit) (1u << (bit))

extern uint32_t stack_top;
void reset_handler(void);
__attribute__((section(".vectors"),used))
const uintptr_t vectors[] = {(uintptr_t)&stack_top,(uintptr_t)reset_handler};

static void tx(char byte) {
  while (REG(UART + 0x18) & BIT(5)) {}
  REG(UART) = (uint8_t)byte;
}

static void report(const char *name, uint32_t value) {
  while (*name) tx(*name++);
  static const char digits[] = "0123456789ABCDEF";
  for (int bit = 12; bit >= 0; bit -= 4) tx(digits[(value >> bit) & 15]);
  tx('\n');
}

static void configure(uint32_t address) {
  REG(I2C + 0x6c) = 0;
  REG(I2C) = 0x63;
  REG(I2C + 4) = address;
  REG(I2C + 0x14) = 625;
  REG(I2C + 0x18) = 625;
  REG(I2C + 0x6c) = 1;
}

static int wait_stop(void) {
  while (!(REG(I2C + 0x34) & (BIT(9) | BIT(6)))) {}
  const int failed = (REG(I2C + 0x34) & BIT(6)) != 0;
  (void)REG(I2C + 0x40);
  return failed;
}

void reset_handler(void) {
  REG(0x4000f000u) = BIT(0) | BIT(3) | BIT(5) | BIT(8) | BIT(22);
  REG(IO + 4) = 2;
  REG(UART + 0x24) = 6;
  REG(UART + 0x28) = 33;
  REG(UART + 0x2c) = 0x60;
  REG(UART + 0x30) = 0x301;
  REG(PADS + 4 + 4 * 4) = 0x52;
  REG(PADS + 4 + 4 * 5) = 0x52;
  REG(IO + 4 + 8 * 4) = 3;
  REG(IO + 4 + 8 * 5) = 3;
  REG(PADS + 4 + 4 * 26) = 0x12;
  REG(ADC) = 1;
  REG(ADC) = 1 | BIT(2);
  while (!(REG(ADC) & BIT(8))) {}
  report("ADC ", REG(ADC + 4));

  configure(0x23);
  REG(I2C + 0x10) = BIT(9) | 0x23;
  if (wait_stop()) {report("I2C NACK ", 0x23);for (;;) __asm__("wfi");}
  const uint32_t start = REG(TIMER + 0x28);
  while (REG(TIMER + 0x28) - start < 20000) {}
  REG(I2C + 0x10) = BIT(8);
  REG(I2C + 0x10) = BIT(8) | BIT(9);
  if (wait_stop()) {report("I2C NACK ", 0x23);for (;;) __asm__("wfi");}
  const uint32_t high = REG(I2C + 0x10);
  const uint32_t low = REG(I2C + 0x10);
  report("LUX RAW ", (high << 8) | low);
  for (;;) __asm__("wfi");
}
