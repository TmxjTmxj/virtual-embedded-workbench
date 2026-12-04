param([switch]$DownloadFreeRTOS)
$ErrorActionPreference = 'Stop'
$kernelPath = Join-Path $PSScriptRoot '.tooling/freertos-11.1.0'
$kernel = Join-Path $kernelPath 'FreeRTOS-KernelV11.1.0'
if ($DownloadFreeRTOS -and !(Test-Path -LiteralPath (Join-Path $kernel 'tasks.c'))) {
    $archive = Join-Path $PSScriptRoot '.tooling/FreeRTOS-KernelV11.1.0.zip'
    New-Item -Path (Split-Path $archive) -ItemType Directory -Force | Out-Null
    curl.exe -fL --retry 1 -o $archive 'https://github.com/FreeRTOS/FreeRTOS-Kernel/releases/download/V11.1.0/FreeRTOS-KernelV11.1.0.zip'
    if ($LASTEXITCODE -ne 0) { throw 'FreeRTOS download failed.' }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne 'eebd58aa71a623c9381f25f77b708c0ed14ef995a8913e2460fe9f286bb271eb') {
        throw 'FreeRTOS SHA-256 mismatch.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $kernelPath -Force
    Remove-Item -LiteralPath $archive
}
Push-Location $PSScriptRoot
try {
    $base = @('-mcpu=cortex-m4','-mthumb','-g3','-Os','-T','firmware/f407-button/link.ld')
    & arm-none-eabi-gcc @base -nostdlib -ffreestanding '-Wl,--build-id=none' firmware/f407-button/button.c -o firmware/f407-button/button.elf
    if ($LASTEXITCODE -ne 0) { throw 'F407 button build failed.' }
    if (!(Test-Path -LiteralPath (Join-Path $kernel 'tasks.c'))) { throw 'Re-run with -DownloadFreeRTOS to build the environment example.' }
    $port = Join-Path $kernel 'portable/GCC/ARM_CM4F'
    $rtosArgs = @(
        '-mfloat-abi=hard','-mfpu=fpv4-sp-d16','-nostartfiles','-ffunction-sections','-fdata-sections',
        '-Wl,--build-id=none,--gc-sections','-I','firmware/f407-environment','-I',"$kernel/include",'-I',$port,
        'firmware/f407-environment/environment.c',"$kernel/tasks.c","$kernel/list.c","$kernel/queue.c",
        "$kernel/portable/MemMang/heap_4.c","$port/port.c",'-o','firmware/f407-environment/environment.elf'
    )
    & arm-none-eabi-gcc @base @rtosArgs
    if ($LASTEXITCODE -ne 0) { throw 'F407 environment build failed.' }
    $mixed = @($rtosArgs)
    $mixed[-1] = 'firmware/f407-environment/mixed.elf'
    & arm-none-eabi-gcc @base '-DWB_MIXED' @mixed
    if ($LASTEXITCODE -ne 0) { throw 'F407 mixed example build failed.' }
    Get-FileHash -LiteralPath 'firmware/f407-button/button.elf','firmware/f407-environment/environment.elf','firmware/f407-environment/mixed.elf'
} finally {
    Pop-Location
}
