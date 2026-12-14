"""Prepare studio views from verified Kia Ecuador Cityscape Green PNGs."""

import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import re
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from PIL import Image

VIEWER = "https://www.kia.com/ec/showroom/Tasman0/features.html"
SIZE = (960, 540)
FRAME_COUNT = 72
ANCHOR = 45
STUDIO_CROP = (0, 437, 720, 843)
TARGET_WIDTH = 824
TARGET_CENTER_X = 488
TARGET_BOTTOM_Y = 448
OFFICIAL_PATH = re.compile(
    r"/content/dam/kwcms/gt/en/images/showroom/Tasman-TK-26my/"
    r"Features/360vr/ext/cityscape-green/Cityscape-Green_CGE_(\d{2})\.png",
    re.IGNORECASE,
)


def source_urls(path):
    sources = json.loads(path.read_text())
    if sources.get("viewer", sources.get("source")) != VIEWER:
        raise ValueError("The source manifest must reference the Kia Ecuador viewer")
    urls = {}
    for item in sources["frames"]:
        url = urlparse(item["source_url"])
        match = OFFICIAL_PATH.fullmatch(url.path)
        if url.scheme != "https" or url.netloc != "www.kia.com" or not match:
            raise ValueError(f"Unexpected official asset URL: {item['source_url']}")
        index = int(match[1])
        if index in urls or item["angle_index"] != index:
            raise ValueError(f"Repeated or out-of-order angle {index}")
        urls[index] = (item["source_url"], item.get("source_sha256"))
    if sorted(urls) != list(range(FRAME_COUNT)):
        raise ValueError("The manifest must contain one URL for every angle from 00 to 71")
    return urls


def open_view(item, original_dir):
    index, (url, expected_digest) = item
    path = original_dir / f"{index:02d}.png"
    if not path.is_file():
        request = Request(url, headers={"User-Agent": "Mozilla/5.0", "Referer": VIEWER})
        with urlopen(request, timeout=30) as response:
            data = response.read()
    else:
        data = path.read_bytes()
    if expected_digest and hashlib.sha256(data).hexdigest() != expected_digest:
        raise ValueError(f"The source hash changed for angle {index:02d}")
    with Image.open(BytesIO(data)) as source:
        if source.format != "PNG":
            raise ValueError(f"Angle {index:02d} is not a PNG")
        image = source.convert("RGBA")
    alpha = image.getchannel("A")
    if alpha.getextrema() != (0, 255):
        raise ValueError(f"Angle {index:02d} does not contain a separable vehicle matte")
    bounds = alpha.point(lambda value: 255 if value >= 80 else 0).getbbox()
    if not bounds or bounds == (0, 0, *image.size):
        raise ValueError(f"Invalid vehicle matte for angle {index:02d}")
    return index, url, data, image, bounds


def prepare(sources, original_dir, studio, output):
    urls = source_urls(sources)
    with ThreadPoolExecutor(max_workers=6) as pool:
        views = list(pool.map(lambda item: open_view(item, original_dir), sorted(urls.items())))
    if len({hashlib.sha256(view[2]).digest() for view in views}) != FRAME_COUNT:
        raise ValueError("The source images must contain 72 distinct views")
    if len({view[3].size for view in views}) != 1:
        raise ValueError("The official views must share the same pixel dimensions")

    # Use one transform for the whole orbit to preserve its pivot and scale.
    left, _, right, bottom = views[ANCHOR][4]
    center_x = (left + right) / 2
    scale = TARGET_WIDTH / (right - left)
    union_left = min(view[4][0] for view in views)
    union_right = max(view[4][2] for view in views)
    scale = min(
        scale, (TARGET_CENTER_X - 12) / (center_x - union_left),
        (SIZE[0] - TARGET_CENTER_X - 12) / (union_right - center_x),
    )
    offset = (round(TARGET_CENTER_X - center_x * scale), round(TARGET_BOTTOM_Y - bottom * scale))
    with Image.open(studio) as source:
        plate = source.convert("RGBA").crop(STUDIO_CROP).resize(SIZE, Image.Resampling.LANCZOS)

    original_dir.mkdir(parents=True, exist_ok=True)
    folder = output / "scan-frames"
    folder.mkdir(parents=True, exist_ok=True)
    records = []
    for index, url, data, image, _ in views:
        (original_dir / f"{index:02d}.png").write_bytes(data)
        canvas = plate.copy()
        size = tuple(round(length * scale) for length in image.size)
        canvas.alpha_composite(image.resize(size, Image.Resampling.LANCZOS), offset)
        frame = folder / f"{index:02d}.webp"
        canvas.convert("RGB").save(frame, "WEBP", lossless=True, method=5)
        records.append({
            "angle_index": index,
            "file": frame.name,
            "source_url": url,
            "source_sha256": hashlib.sha256(data).hexdigest(),
            "sha256": hashlib.sha256(frame.read_bytes()).hexdigest(),
        })
    (output / "scan-frames.json").write_text(json.dumps({
        "source": VIEWER,
        "paint": "Cityscape Green",
        "frame_count": FRAME_COUNT,
        "width": SIZE[0],
        "height": SIZE[1],
        "initial_angle_index": ANCHOR,
        "handoff_anchor": "Official angle 45, aligned with the last Intro pose",
        "frames": records,
    }, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True, help="Manifest of verified Kia URLs")
    parser.add_argument("--original-dir", type=Path, required=True)
    parser.add_argument("--studio", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    options = parser.parse_args()
    prepare(options.sources, options.original_dir, options.studio, options.output)
