ENTRY(reset_handler)
MEMORY {
  FLASH (rx) : ORIGIN = 0x10000000, LENGTH = 2048K
  SRAM (rwx) : ORIGIN = 0x20000000, LENGTH = 264K
}
stack_top = ORIGIN(SRAM) + LENGTH(SRAM);
SECTIONS {
  .text : { KEEP(*(.vectors)) *(.text*) *(.rodata*) } > FLASH
  .data : {
    . = ALIGN(4);
    data_start = .;
    *(.data*)
    . = ALIGN(4);
    data_end = .;
  } > SRAM AT> FLASH
  data_load = LOADADDR(.data);
  .bss (NOLOAD) : {
    . = ALIGN(4);
    bss_start = .;
    *(.bss*) *(COMMON)
    . = ALIGN(4);
    bss_end = .;
  } > SRAM
}
