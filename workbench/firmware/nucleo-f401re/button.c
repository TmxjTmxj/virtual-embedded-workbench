#include <stdint.h>

#define REG(address) (*(volatile uint32_t *)(address))
#define GPIOA 0x40020000u
#define USART2 0x40004400u

static void write_uart(const char *text)
{
    while (*text) {
        while (!(REG(USART2) & (1u << 7))) {}
        REG(USART2 + 4) = (uint8_t)*text++;
    }
}

void reset_handler(void)
{
    REG(0x40023830u) |= 1u;
    REG(0x40023840u) |= 1u << 17;
    REG(GPIOA) = (REG(GPIOA) & ~((3u << 20) | (3u << 10) | (3u << 4))) |
        (1u << 10) | (2u << 4);
    REG(GPIOA + 0x20) = (REG(GPIOA + 0x20) & ~(15u << 8)) | (7u << 8);
    REG(GPIOA + 0x0c) = (REG(GPIOA + 0x0c) & ~(3u << 20)) | (2u << 20);
    REG(USART2 + 8) = 139;
    REG(USART2 + 0x0c) = (1u << 13) | (1u << 3);
    write_uart("F401 READY\n");
    unsigned previous = 0;
    for (;;) {
        unsigned pressed = (REG(GPIOA + 0x10) >> 10) & 1;
        if (previous == pressed) continue;
        previous = pressed;
        REG(GPIOA + 0x18) = pressed ? 1u << 5 : 1u << 21;
        if (pressed) write_uart("D2 HIGH; D13 HIGH\n");
    }
}

extern uint32_t stack_top;
__attribute__((section(".vectors"), used))
const uintptr_t vectors[] = {
    (uintptr_t)&stack_top,
    (uintptr_t)reset_handler
};
