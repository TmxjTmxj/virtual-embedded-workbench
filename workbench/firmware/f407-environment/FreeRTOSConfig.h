#ifndef WORKBENCH_FREERTOS_CONFIG_H
#define WORKBENCH_FREERTOS_CONFIG_H

#define configCPU_CLOCK_HZ 16000000u
#define configTICK_RATE_HZ 1000u
#define configUSE_PREEMPTION 1
#define configMAX_PRIORITIES 4
#define configMINIMAL_STACK_SIZE 128
#define configMAX_TASK_NAME_LEN 12
#define configUSE_16_BIT_TICKS 0
#define configIDLE_SHOULD_YIELD 1
#define configUSE_IDLE_HOOK 0
#define configUSE_TICK_HOOK 0
#define configUSE_TIMERS 0
#define configTOTAL_HEAP_SIZE (12 * 1024)
#define configSUPPORT_DYNAMIC_ALLOCATION 1
#define configCHECK_FOR_STACK_OVERFLOW 0
#define configPRIO_BITS 4
#define configKERNEL_INTERRUPT_PRIORITY 0xf0
#define configMAX_SYSCALL_INTERRUPT_PRIORITY 0x50
#define INCLUDE_vTaskDelay 1
#define configASSERT(test) do { if (!(test)) { __asm volatile ("cpsid i"); for (;;) {} } } while (0)

#endif
