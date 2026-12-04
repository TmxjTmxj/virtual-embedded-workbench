ENTRY(reset_handler)
MEMORY {
  FLASH (rx) : ORIGIN = 0x08000000, LENGTH = 512K
  SRAM (rwx) : ORIGIN = 0x20000000, LENGTH = 96K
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
