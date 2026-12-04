"""Build an isolated CAT firmware copy with one data-register read per UART IRQ."""

import argparse
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


BUILD_INPUTS = ("HardWare", "Library", "Start", "User", "Project.uvprojx",
                "build_baseline.py", "startup.S", "stm32f103c8.ld")


def latch_uart_data(path):
    content = path.read_bytes()
    newline = b"\r\n" if b"\r\n" in content else b"\n"
    for port in ("USART1", "USART3"):
        symbol = port.encode("ascii")
        pattern = re.compile(rb"^void " + symbol + rb"_IRQHandler\(void\).*?^}", re.M | re.S)
        handler = pattern.search(content)
        token = b"USART_ReceiveData(" + symbol + b")"
        first_check = b"\t\tif(" + token
        if handler is None or handler[0].count(token) < 2 or first_check not in handler[0]:
            raise ValueError(f"{port} handler is not the expected CAT baseline.")
        updated = handler[0].replace(token, b"received")
        updated = updated.replace(b"\t\tif(received",
                                  b"\t\tconst uint16_t received = " + token + b";" + newline + b"\t\tif(received", 1)
        content = content[:handler.start()] + updated + content[handler.end():]
    path.write_bytes(content)


def build(source, output_file, tools, main):
    if output_file.exists():
        raise ValueError(f"Output already exists: {output_file}")
    with tempfile.TemporaryDirectory(prefix="workbench-cat-") as name:
        work = Path(name)
        for item in BUILD_INPUTS:
            original = source / item
            if original.is_dir():
                shutil.copytree(original, work / item)
            else:
                shutil.copyfile(original, work / item)
        latch_uart_data(work / "HardWare" / "BlueTooth.c")
        if main:
            shutil.copyfile(main, work / "User" / "main.c")
        command = [sys.executable, str(work / "build_baseline.py")]
        if tools:
            command.extend(["--tools", str(tools)])
        subprocess.run(command, cwd=work, check=True)
        image, = (work / "runs").glob("*/DeskPet.elf")
        with output_file.open("xb") as output, image.open("rb") as firmware:
            shutil.copyfileobj(firmware, output)
    print(f"Workbench ELF: {output_file}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Trusted CAT deskpet-dev directory")
    parser.add_argument("output", type=Path, help="New ELF path")
    parser.add_argument("--tools", type=Path, help="Arm GNU bin directory")
    parser.add_argument("--main", type=Path, help="Override main.c in the temporary build only")
    args = parser.parse_args()
    try:
        build(args.source.resolve(strict=True), args.output.resolve(), args.tools.resolve(strict=True) if args.tools else None,
              args.main.resolve(strict=True) if args.main else None)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")
