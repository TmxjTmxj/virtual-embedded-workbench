#include <stdint.h>
#define REG(address) (*(volatile uint32_t *)(address))
#define SIO 0xd0000000u
#define UART 0x40034000u
#define IO 0x40014000u
#define PAD 0x4001c000u
#define BIT(pin) (1u << (pin))

extern uint32_t stack_top;
extern uint32_t data_load, data_start, data_end, bss_start, bss_end;
void reset_handler(void);
__attribute__((section(".vectors"),used))
const uintptr_t vectors[] = {(uintptr_t)&stack_top,(uintptr_t)reset_handler};

static void line(const char *text) {
  while (*text) {
    while (REG(UART + 0x18) & BIT(5)) {}
    REG(UART) = (uint8_t)*text++;
  }
}

void reset_handler(void) {
  const uint32_t *load = &data_load;
  for (uint32_t *p = &data_start; p < &data_end;) *p++ = *load++;
  for (uint32_t *p = &bss_start; p < &bss_end;) *p++ = 0;
  REG(0x4000f000u) = BIT(5) | BIT(8) | BIT(22);
  REG(IO + 4) = 2;
  REG(UART + 0x24) = 6;
  REG(UART + 0x28) = 33;
  REG(UART + 0x2c) = 0x60;
  REG(UART + 0x30) = 0x301;
  REG(PAD + 4 + 4 * 2) = 0x5au;
  REG(PAD + 4 + 4 * 15) = 0x52u;
  REG(IO + 4 + 8 * 2) = 5;
  REG(IO + 4 + 8 * 15) = 5;
  REG(SIO + 0x24) = BIT(15);

  line("PICO READY\n");
  uint32_t previous = 0;
  for (;;) {
    uint32_t pressed = !(REG(SIO + 4) & BIT(2));
    if (pressed == previous) continue;
    previous = pressed;
    REG(SIO + (pressed ? 0x14 : 0x18)) = BIT(15);
    line(pressed ? "GP2 LOW LED ON\n" : "GP2 HIGH LED OFF\n");
  }
}
