#include <stdint.h>

#define REG(address) (*(volatile uint32_t *)(address))
#define GPIO(port) (0x40020000u + 0x400u * (port))
#define USART2 0x40004400u
#define RCC 0x40023800u

#ifndef TEST_NUCLEO
#define INPUT_PORT 3u       /* PD6 */
#define INPUT_BIT 6u
#define OUTPUT_PORT 0u      /* PA4, open drain */
#define OUTPUT_BIT 4u
#define ACTIVE_LOW 1u
#else
#define INPUT_PORT 0u       /* A0 / PA0 */
#define INPUT_BIT 0u
#define OUTPUT_PORT 1u      /* D6 / PB10 */
#define OUTPUT_BIT 10u
#define ACTIVE_LOW 0u
#endif

static void write_uart(const char *text)
{
    while (*text) {
        while (!(REG(USART2) & (1u << 7))) {}
        REG(USART2 + 4u) = (unsigned char)*text++;
    }
}

void reset_handler(void)
{
    unsigned input = GPIO(INPUT_PORT), output = GPIO(OUTPUT_PORT);
    REG(RCC + 0x30u) |= 1u | (1u << INPUT_PORT) | (1u << OUTPUT_PORT);
    REG(RCC + 0x40u) |= 1u << 17;
    REG(GPIO(0) + 0x00u) = (REG(GPIO(0)) & ~(3u << 4)) | (2u << 4);
    REG(GPIO(0) + 0x20u) = (REG(GPIO(0) + 0x20u) & ~(15u << 8)) | (7u << 8);
    REG(USART2 + 8u) = 139u;
    REG(USART2 + 0x0cu) = (1u << 13) | (1u << 3);

    REG(input) &= ~(3u << (2u * INPUT_BIT));
    REG(input + 0x0cu) = (REG(input + 0x0cu) & ~(3u << (2u * INPUT_BIT))) |
        ((ACTIVE_LOW ? 1u : 2u) << (2u * INPUT_BIT));
    if (ACTIVE_LOW) {
        REG(output + 0x04u) |= 1u << OUTPUT_BIT;
        REG(output + 0x0cu) |= 1u << (2u * OUTPUT_BIT);
    }
    REG(output + 0x18u) = 1u << (OUTPUT_BIT + (ACTIVE_LOW ? 0u : 16u));
    REG(output) = (REG(output) & ~(3u << (2u * OUTPUT_BIT))) | (1u << (2u * OUTPUT_BIT));

    unsigned previous = 2u;
    for (;;) {
        unsigned pressed = ((REG(input + 0x10u) >> INPUT_BIT) & 1u) ^ ACTIVE_LOW;
        if (pressed == previous) continue;
        previous = pressed;
        unsigned high = pressed ^ ACTIVE_LOW;
        REG(output + 0x18u) = 1u << (OUTPUT_BIT + (high ? 0u : 16u));
        write_uart(pressed ? "HEADER LED ON\n" : "HEADER LED OFF\n");
    }
}

extern unsigned long stack_top;
__attribute__((section(".vectors"),used))
const uintptr_t vectors[] = {(uintptr_t)&stack_top,(uintptr_t)reset_handler};
