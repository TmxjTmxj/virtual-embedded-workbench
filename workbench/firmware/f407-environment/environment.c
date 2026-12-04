#include <stdint.h>
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"

#define REG(address) (*(volatile uint32_t *)(address))
#define GPIOA 0x40020000u
#ifdef WB_MIXED
#define GPIOE 0x40021000u
#endif
#define GPIOB 0x40020400u
#define USART2 0x40004400u
#define I2C1 0x40005400u
#define RCC 0x40023800u
#define AIR 0x76u
#define OLED 0x3cu

static QueueHandle_t measurements;
static const int32_t missing = -100000;

static void write_uart(const char *text)
{
    while (*text) {
        while (!(REG(USART2) & (1u << 7))) {}
        REG(USART2 + 4) = (uint8_t)*text++;
    }
}

static void write_number(int32_t number)
{
    char digits[13];
    unsigned offset = sizeof(digits);
    digits[--offset] = 0;
    unsigned value;
    if (number < 0) {
        write_uart("-");
        value = (unsigned)-number;
    } else value = (unsigned)number;
    do {
        digits[--offset] = '0' + value % 10;
        value /= 10;
    } while (value);
    write_uart(digits + offset);
}

static int wait_status(uint32_t bit)
{
    const TickType_t started = xTaskGetTickCount();
    do {
        uint32_t status = REG(I2C1 + 0x14);
        if (status & (1u << 10)) return 0;
        if (status & bit) return 1;
    } while (xTaskGetTickCount() - started < 12);
    return 0;
}

static void recover_bus(void)
{
    REG(I2C1) = 1u << 15;
    REG(I2C1) = 0;
    REG(I2C1 + 4) = 16;
    REG(I2C1 + 0x1c) = 80;
    REG(I2C1 + 0x20) = 17;
    REG(I2C1) = 1;
}

static int begin_address(uint8_t address, int reading)
{
    REG(I2C1) = 1u | (1u << 10) | (1u << 8);
    if (!wait_status(1)) return 0;
    REG(I2C1 + 0x10) = (address << 1) | reading;
    return wait_status(1u << 1);
}

static int write_bus(uint8_t address, const uint8_t *bytes, unsigned count)
{
    if (!begin_address(address, 0)) {
        recover_bus();
        return 0;
    }
    (void)REG(I2C1 + 0x18);
    for (unsigned index = 0; index < count; ++index) {
        if (!wait_status(1u << 7)) { recover_bus(); return 0; }
        REG(I2C1 + 0x10) = bytes[index];
    }
    if (!wait_status(1u << 2)) { recover_bus(); return 0; }
    REG(I2C1) |= 1u << 9;
    return 1;
}

static int read_register(uint8_t address, uint8_t reg, uint8_t *value)
{
    if (!write_bus(address, &reg, 1) || !begin_address(address, 1)) {
        recover_bus();
        return 0;
    }
    REG(I2C1) &= ~(1u << 10);
    (void)REG(I2C1 + 0x18);
    REG(I2C1) |= 1u << 9;
    if (!wait_status(1u << 6)) { recover_bus(); return 0; }
    *value = (uint8_t)REG(I2C1 + 0x10);
    return 1;
}

static int read_bytes(uint8_t start, uint8_t *bytes, unsigned count)
{
    for (unsigned i = 0; i < count; ++i)
        if (!read_register(AIR,start+i,bytes+i)) return 0;
    return 1;
}

static unsigned word(const uint8_t *bytes)
{
    return bytes[0] | (unsigned)bytes[1] << 8;
}

__attribute__((noinline))
static int32_t measure_temperature(void)
{
    uint8_t chip, calibration[6], raw[3];
    if (!read_register(AIR,0xd0,&chip) || chip != 0x60) return missing;
    if (!read_bytes(0x88,calibration,6) || !read_bytes(0xfa,raw,3)) return missing;
    int32_t adc = (int32_t)((uint32_t)raw[0] << 12 | (uint32_t)raw[1] << 4 | raw[2] >> 4);
    int32_t t1 = (int32_t)word(calibration);
    int32_t t2 = (int16_t)word(calibration + 2);
    int32_t t3 = (int16_t)word(calibration + 4);
    int64_t difference = (adc >> 4) - t1;
    int32_t first = (int32_t)((((int64_t)adc >> 3) - 2*t1) * t2 >> 11);
    int32_t second = (int32_t)((((difference*difference) >> 12) * t3) >> 14);
    return ((first+second)*5 + 128) >> 8;
}

static void acquisition_task(void *parameter)
{
    (void)parameter;
    for (;;) {
        const int32_t value = measure_temperature();
        xQueueOverwrite(measurements,&value);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}

__attribute__((noinline))
static void draw_sample(int32_t value)
{
    const uint8_t command[] = {0x00,0x21,0,127,0x22,0,3};
    if (!write_bus(OLED,command,sizeof(command))) return;
    int32_t width = value / 50;
    if (width < 0) width = 0;
    if (width > 128) width = 128;
    uint8_t bytes[33];
    bytes[0]=0x40;
    for (unsigned offset=0; offset<512; offset+=32) {
        for (unsigned index=0; index<32; ++index) {
            unsigned pixel=offset+index;
            bytes[index+1]=value==missing?(pixel>=128&&pixel<256?0x80:0):(pixel<(unsigned)width?0xff:0);
        }
        if (!write_bus(OLED,bytes,sizeof(bytes))) break;
    }
}

static void display_task(void *parameter)
{
    (void)parameter;
    const uint8_t init[] = {0x00,0xae,0x20,0x00,0xa6,0xaf};
    write_bus(OLED,init,sizeof(init));
#ifdef WB_MIXED
    write_bus(0x3d,init,sizeof(init));
#endif
    for (;;) {
        int32_t value;
        if (xQueueReceive(measurements,&value,pdMS_TO_TICKS(250)) != pdTRUE) value=missing;
        if (value == missing) write_uart("ERR:BME280\n");
        else {
            write_uart("TEMP_CENTI=");
            write_number(value);
            write_uart("\n");
        }
        draw_sample(value);
    }
}

extern uint32_t bss_start,bss_end;
extern uint32_t data_start,data_end,data_load;
extern void vPortSVCHandler(void),xPortPendSVHandler(void),xPortSysTickHandler(void);
extern uint32_t stack_top;

#ifdef WB_MIXED
void exti1_handler(void)
{
    REG(0x40013c14u) = 1u << 1;
    REG(GPIOE + 0x18) = 1u << 7;
}
#endif

void reset_handler(void)
{
    const uint32_t *copy=&data_load;
    for (volatile uint32_t *word=&data_start; word<&data_end; ++word) *word=*copy++;
    for (volatile uint32_t *word=&bss_start; word<&bss_end; ++word) *word=0;
    REG(RCC + 0x30) |= 3u;
#ifdef WB_MIXED
    REG(RCC + 0x30) |= 1u << 4;
    REG(GPIOE) = (REG(GPIOE) & ~(3u << 14)) | (1u << 14);
    REG(GPIOE + 0x18) = 1u << 23;
    REG(0x40013c08u) = 1u << 1;
    REG(0x40013c00u) = 1u << 1;
    REG(0xe000e100u) = 1u << 7;
#endif
    REG(RCC + 0x40) |= (1u << 17) | (1u << 21);
    REG(GPIOA) = (REG(GPIOA) & ~(3u << 4)) | (2u << 4);
    REG(GPIOA + 0x20) = (REG(GPIOA + 0x20) & ~(15u << 8)) | (7u << 8);
    REG(GPIOB) = (REG(GPIOB) & ~(15u << 12)) | (10u << 12);
    REG(GPIOB + 4) |= (1u << 6) | (1u << 7);
    REG(GPIOB + 0x20) = (REG(GPIOB + 0x20) & 0x00ffffffu) | 0x44000000u;
    REG(USART2 + 8) = 139;
    REG(USART2 + 0x0c) = (1u << 13) | (1u << 3);
    recover_bus();
    write_uart("F407 FreeRTOS READY\n");
    measurements=xQueueCreate(1,sizeof(int32_t));
    configASSERT(measurements);
    BaseType_t created=xTaskCreate(acquisition_task,"acquire",256,0,2,0);
    configASSERT(created == pdPASS);
    created=xTaskCreate(display_task,"display",256,0,2,0);
    configASSERT(created == pdPASS);
    vTaskStartScheduler();
    for (;;) {}
}

__attribute__((section(".vectors"),used))
#ifdef WB_MIXED
const uintptr_t vectors[24] = {
    [23]=(uintptr_t)exti1_handler,
#else
const uintptr_t vectors[16] = {
#endif
    [0]=(uintptr_t)&stack_top,
    [1]=(uintptr_t)reset_handler,
    [11]=(uintptr_t)vPortSVCHandler,
    [14]=(uintptr_t)xPortPendSVHandler,
    [15]=(uintptr_t)xPortSysTickHandler,
};
