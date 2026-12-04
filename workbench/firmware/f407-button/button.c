#include <stdint.h>

#define REG(address) (*(volatile uint32_t *)(address))
#define GPIOA 0x40020000u
#define GPIOB 0x40020400u
#define GPIOE 0x40021000u
#define USART2 0x40004400u
#define RCC 0x40023800u

static volatile unsigned alarm;

static void write_uart(const char *text)
{
    while (*text) {
        while (!(REG(USART2) & (1u << 7))) {}
        REG(USART2 + 4) = (unsigned char)*text++;
    }
}

void exti1_handler(void)
{
    REG(0x40013c14u) = 1u << 1;
    alarm ^= 1u;
    REG(GPIOE + 0x18) = alarm ? 1u << 7 : 1u << 23;
    write_uart(alarm ? "EXTI1 LED ON\n" : "EXTI1 LED OFF\n");
}

void reset_handler(void)
{
    alarm = 0;
    REG(RCC + 0x30) |= 1u | (1u << 1) | (1u << 4);
    REG(RCC + 0x40) |= 1u << 17;
    REG(GPIOA) = (REG(GPIOA) & ~(3u << 4)) | (2u << 4);
    REG(GPIOA + 0x20) = (REG(GPIOA + 0x20) & ~(15u << 8)) | (7u << 8);
    REG(GPIOB) &= ~(3u << 2);
    REG(GPIOB + 0x0c) = (REG(GPIOB + 0x0c) & ~(3u << 2)) | (2u << 2);
    REG(GPIOE + 0x18) = 1u << 23;
    REG(GPIOE) = (REG(GPIOE) & ~(3u << 14)) | (1u << 14);
    REG(USART2 + 8) = 139u; /* 16 MHz HSI, 115200 baud */
    REG(USART2 + 0x0c) = (1u << 13) | (1u << 3);
    /* The pinned Renode model connects GPIO banks directly to EXTI. */
    REG(0x40013c08u) = 1u << 1;
    REG(0x40013c00u) = 1u << 1;
    REG(0xe000e100u) = 1u << 7;
    write_uart("F407 READY\n");
    for (;;) __asm volatile ("wfi");
}

extern unsigned long stack_top;
__attribute__((section(".vectors"),used))
const uintptr_t vectors[24] = {
    [0]=(uintptr_t)&stack_top,
    [1]=(uintptr_t)reset_handler,
    [23]=(uintptr_t)exti1_handler,
};
