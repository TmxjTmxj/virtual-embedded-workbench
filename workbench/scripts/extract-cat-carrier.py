"""Convert the CAT February 11 carrier contacts to a Workbench board pack."""

import argparse
import json
from math import cos, radians, sin
from pathlib import Path
from zipfile import ZipFile


MIL = 0.0254
CONTACTS = {
    "H10": {"1": ("GND1", "GND"), "2": ("3V3", "3.3V"), "3": ("PB8", "PB8"), "4": ("PB9", "PB9")},
    "H11": {"1": ("3V3-B", "3.3V"), "2": ("GND2", "GND"), "3": ("PB11", "PB11"), "4": ("PB10", "PB10")},
    "H25": {"4": ("PA3", "PA3"), "5": ("PA1", "PA1")},
    "H26": {"1": ("PA0", "PA0"), "2": ("PA2", "PA2"), "3": ("PA6", "PA6")},
    "U8": {"1": ("5V", "5V"), "2": ("GND3", "GND"), "5": ("PA10", "PA10"), "6": ("PA9", "PA9")},
}

NATIVE_HEADERS = {
    "H10": ["GND", "3.3V", "PB8", "PB9"],
    "H11": ["3.3V", "GND", "PB11", "PB10"],
    "H18": ["5V", "PA10", "PA9", "GND"],
    "H25": ["", "", "PA6", "PA3", "PA1"],
    "H26": ["PA0", "PA2", "PA6", "", ""],
    "H23A": ["5V", "GND"] * 5,
    "H23B": ["5V", "GND"] * 5,
    "U8": ["5V", "GND", "3V3", "", "PA10", "PA9", "", "MIC-", "MIC+",
           "", "", "", "", "", "", "", "SPK-", "SPK+"],
    "U6": ["BGND", "B5V", "5V", "GND"],
    "SW1": ["GND", "GND", "GND", "B5V", "BVCC", "BVCC"],
    "BAT": ["BGND", "BVCC"],
    "MIC": ["MIC-", "MIC+"],
    "SPK": ["SPK-", "SPK+"],
}


def records(archive, name):
    info = archive.getinfo(name)
    if info.file_size > 8 * 1024 * 1024:
        raise ValueError(f"EDA record file exceeds 8 MiB: {name}")
    items = (json.loads(line) for line in archive.read(info).decode("utf-8-sig").splitlines() if line.strip())
    return [item for item in items if isinstance(item, list) and item]


def rounded_outline(width, height, radius):
    points = []
    corners = [
        (width - radius, radius, -90),
        (width - radius, height - radius, 0),
        (radius, height - radius, 90),
        (radius, radius, 180),
    ]
    for x, y, start in corners:
        for step in range(0, 91, 15):
            angle = radians(start + step)
            points.append([round(x + radius * cos(angle), 4), round(y + radius * sin(angle), 4)])
    return points


def board_pack(project, native=False):
    with ZipFile(project) as archive:
        boards = [name for name in archive.namelist() if name.endswith(".epcb")]
        if len(boards) != 1:
            raise ValueError("Expected one PCB record for the 2025-02-11 CAT carrier.")
        pcb = records(archive, boards[0])
        if pcb[0][:3] != ["DOCTYPE", "PCB", "1.8"] or not any(r[:4] == ["CANVAS", 0, 0, "mil"] for r in pcb):
            raise ValueError("Expected the CAT carrier PCB 1.8 mil record.")
        frame = next(r[6] for r in pcb if r[0] == "POLY" and r[4] == 11)
        shape, left, top, width, height, angle, radius = frame
        if shape != "R" or angle != 0 or not 0 < radius < min(width, height) / 2:
            raise ValueError("Expected the CAT carrier's axis-aligned rounded rectangle.")

        components = {r[1]: r for r in pcb if r[0] == "COMPONENT"}
        attrs = {(r[3], r[7]): r[8] for r in pcb if r[0] == "ATTR"}
        refs = {attrs.get((key, "Designator")): key for key in components}
        nets = {(r[1], str(r[2])): r[3] for r in pcb if r[0] == "PAD_NET" and len(r) > 3}
        pads = {}
        def coordinates(key, number):
            part = components[key]
            footprint = footprints.get(key)
            if footprint is None:
                entries = records(archive, "FOOTPRINT/" + attrs[key, "Footprint"] + ".efoo")
                footprint = {str(r[5]): r[6:8] for r in entries if r[0] == "PAD"}
                footprints[key] = footprint
            rotation = radians(part[6])
            x, y = footprint[number]
            x_abs = part[4] + x * cos(rotation) - y * sin(rotation)
            y_abs = part[5] + x * sin(rotation) + y * cos(rotation)
            return [round((x_abs - left) * MIL, 4), round((top - y_abs) * MIL, 4)]

        footprints = {}
        def add_contacts(ref, contacts):
            key = refs[ref]
            for number, (endpoint, expected_net) in contacts.items():
                if nets.get((key, number)) != expected_net:
                    raise ValueError(f"{ref}.{number} must be connected to {expected_net}.")
                pads[endpoint] = coordinates(key, number)

        for ref, contacts in CONTACTS.items():
            add_contacts(ref, contacts)
        for ref in ("H14", "H17"):
            key = refs[ref]
            entries = {number: (net, net) for (component, number), net in nets.items()
                       if component == key and net and (net.startswith(("PA", "PB", "PC")) or net == "NRST")
                       and net not in pads}
            add_contacts(ref, entries)

        if native:
            raw_power = sorted((key for key in components if attrs.get((key, "Designator")) == "H23"),
                               key=lambda key: -components[key][5])
            if len(raw_power) != 2:
                raise ValueError("Expected two H23 power headers.")
            refs.update(zip(("H23A", "H23B"), raw_power))
            refs["BAT"] = refs["外接锂电池"]
            headers = {}
            for ref, expected in NATIVE_HEADERS.items():
                key = refs[ref]
                headers[ref] = {}
                for index, net in enumerate(expected, 1):
                    number = str(index)
                    if nets.get((key, number)) != net:
                        raise ValueError(f"{ref}.{number} PCB net must be {net!r}.")
                    headers[ref][number] = {"at": coordinates(key, number), "net": net}
            for ref in ("H14", "H17", "U1"):
                key = refs[ref]
                headers[ref] = {number: {"at": coordinates(key, number), "net": net}
                                for (part, number), net in nets.items() if part == key}
            mounts = [{"at": [round((r[5] - left) * MIL, 4), round((top - r[6]) * MIL, 4)],
                       "drill": round(r[7] * MIL, 4)}
                      for r in pcb if r[0] == "VIA" and not r[3] and r[7] > 60]
            if len(mounts) != 4:
                raise ValueError("Expected four unconnected carrier mounting holes.")
            return {"layout": "2025-02-11", "headers": headers, "mounts": mounts}

        width, height, radius = (round(value * MIL, 4) for value in (width, height, radius))
        return {
            "format": "workbench-board", "version": 1, "id": "custom:cat-deskpet-v11",
            "name": "CAT 电子狗载板", "revision": "v1.1 / 2025-02-11", "base": "st:stm32f103c8-blue-pill",
            "width": width, "depth": height, "color": "#245149", "clockHz": 72_000_000,
            "outline": rounded_outline(width, height, radius), "pads": pads,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--native", action="store_true", help="Export exact assembly connector pads.")
    arguments = parser.parse_args()
    try:
        print(json.dumps(board_pack(arguments.project, arguments.native), ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError, StopIteration) as error:
        parser.exit(1, f"{error}\n")
