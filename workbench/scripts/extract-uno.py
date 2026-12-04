"""Extract reproducible placement data from Arduino's CC BY-SA Eagle CAD."""
from pathlib import Path
import json
import math
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

source = Path(sys.argv[1])
target = Path(sys.argv[2])
with ZipFile(source) as archive:
    board = ElementTree.fromstring(
        archive.read("A000066-cad-files/UNO-TH_Rev3e.brd")
    ).find("drawing/board")

def xy(element, x="x", y="y"):
    return [float(element.get(x)), float(element.get(y))]

libraries = {}
for library in board.findall("libraries/library"):
    for package in library.findall("packages/package"):
        libraries[(library.get("name"), package.get("name"))] = {
            pad.get("name"): xy(pad) for pad in package.findall("pad")
        }

elements = {element.get("name"): element for element in board.findall("elements/element")}
headers = {}
for name in ("AD", "POWER", "IOH", "IOL"):
    part = elements[name]
    raw_pins = libraries[(part.get("library"), part.get("package"))]
    angle = math.radians(float(part.get("rot", "R0")[1:]))
    x, y = xy(part)
    headers[name] = {
        pin: [round(x + px * math.cos(angle) - py * math.sin(angle), 4),
              round(y + px * math.sin(angle) + py * math.cos(angle), 4)]
        for pin, (px, py) in raw_pins.items()
    }

data = {
    "source": "Arduino UNO-TH_Rev3e.brd (Arduino A000066)",
    "license": "CC BY-SA 4.0",
    "outline": [list(map(float, [wire.get("x1"), wire.get("y1"), wire.get("x2"), wire.get("y2")]))
                for wire in board.findall("plain/wire") if wire.get("layer") == "20"],
    "mounts": [xy(hole) + [float(hole.get("drill"))] for hole in board.findall("plain/hole")],
    "headers": headers,
    "elements": {name: xy(part) for name, part in elements.items()},
    "traces": [list(map(float, [wire.get("x1"), wire.get("y1"), wire.get("x2"), wire.get("y2")]))
               for wire in board.findall("signals/signal/wire") if wire.get("layer") == "1"]
}
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

