#include <stdint.h>
#define REG(address) (*(volatile uint32_t *)(address))
#define GPIOA 0x40010800u
#define GPIOB 0x40010c00u
#define USART1 0x40013800u
#define BIT(pin) (1u << (pin))
#define INPUT_PIN 0
#define OUTPUT_PIN 0
#define INPUT_NAME "PA0"

extern uint32_t stack_top;
extern uint32_t data_load, data_start, data_end, bss_start, bss_end;
void reset_handler(void);
__attribute__((section(".vectors"),used))
const uintptr_t vectors[] = {(uintptr_t)&stack_top,(uintptr_t)reset_handler};

static void line(const char *text) {
  while (*text) {
    while (!(REG(USART1) & BIT(7))) {}
    REG(USART1 + 4) = (uint8_t)*text++;
  }
}
static void configure_pin(uint32_t port, uint32_t pin, uint32_t mode) {
  const uint32_t config = port + (pin >= 8 ? 4 : 0);
  const uint32_t shift = 4 * (pin & 7);
  REG(config) = (REG(config) & ~(15u << shift)) | (mode << shift);
}

void reset_handler(void) {
  const uint32_t *load = &data_load;
  for (uint32_t *p = &data_start; p < &data_end;) *p++ = *load++;
  for (uint32_t *p = &bss_start; p < &bss_end;) *p++ = 0;
  REG(0x40021018u) |= BIT(2) | BIT(3) | BIT(14);
  configure_pin(GPIOA, INPUT_PIN, 4);
  configure_pin(GPIOA, 9, 11);
  configure_pin(GPIOB, OUTPUT_PIN, 2);
  REG(USART1 + 8) = 69;
  REG(USART1 + 12) = BIT(13) | BIT(3);

  line("BLUE PILL READY\n");
  uint32_t previous = 0;
  for (;;) {
    uint32_t pressed = (REG(GPIOA + 8) >> INPUT_PIN) & 1u;
    if (pressed == previous) continue;
    previous = pressed;
    REG(GPIOB + 0x10) = pressed ? BIT(OUTPUT_PIN) : BIT(16 + OUTPUT_PIN);
    line(pressed ? INPUT_NAME " HIGH LED ON\n" : INPUT_NAME " LOW LED OFF\n");
  }
}
