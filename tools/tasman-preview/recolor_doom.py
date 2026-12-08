"""Recolor existing cyan holograms in the seven Tasman mobile exports.

Usage: python recolor_doom.py ORIGINAL_DIR OUTPUT_DIR SCENE
Requires FFmpeg, FFprobe, NumPy and OpenCV. Original files are read-only.
"""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np


# Seconds, normalized bounds (left, top, right, bottom). Interpolating bounds
# follows the reveal or dissolve. The center of each driving scene is excluded.
REGIONS = {
    "intro": [[(13.55, 0, .37, 1, .69), (17.35, 0, .37, 1, .69)]],
    "xtrek": [
        [(.1, 0, .50, 1, .72), (2.5, 0, .50, 1, 1),
         (3.5, 0, .32, 1, 1), (4.2, 0, 0, 1, 1), (6.4, 0, 0, 1, 1)],
        [(13.9, 0, 0, 1, 1), (16.3, 0, 0, 1, 1),
         (17.8, 0, .46, 1, 1), (19.96, 0, .51, 1, .78)],
    ],
    "vadeo": [
        [(.25, 0, .50, 1, .77), (1.25, 0, .50, 1, 1),
         (2.5, 0, .20, 1, 1), (6.4, 0, .06, 1, 1)],
        [(13.0, 0, .08, 1, .58), (15.6, 0, .05, 1, 1),
         (17.5, 0, .17, 1, 1), (18.8, 0, .48, 1, .72)],
    ],
    "storm": [
        [(.08, 0, .38, 1, .75), (1.8, 0, .38, 1, .90),
         (2.6, 0, .12, 1, 1), (3.4, 0, 0, 1, 1), (5.15, 0, 0, 1, 1)],
        [(13.55, .40, 0, 1, .58), (14.7, .15, 0, 1, .75),
         (15.15, 0, 0, 1, 1), (16, 0, 0, 1, 1),
         (16.65, 0, .37, 1, .94), (18.4, 0, .37, 1, .71)],
    ],
    "cargo": [
        [(.1, 0, .47, 1, .77), (2.9, 0, .38, 1, 1),
         (3.7, 0, .12, 1, 1), (6.15, 0, .05, 1, 1)],
        [(8.2, .18, .37, .58, .60), (9.3, .18, .37, .58, .60)],
        [(13.2, .08, .30, .57, .68), (13.91, 0, .10, 1, .9),
         (14.45, 0, 0, 1, 1), (16.3, 0, .29, 1, 1),
         (17.4, 0, .46, 1, 1), (18.9, 0, .47, 1, .75)],
    ],
    "trailer": [
        [(1.2, 0, .45, 1, .67), (5.2, 0, .43, 1, .67)],
        [(7.1, 0, .45, .61, .65), (8.2, 0, .45, .61, .65),
         (10.8, 0, .43, .54, .65)],
        [(13.2, 0, .42, 1, .51), (17.4, 0, .42, 1, .51)],
        [(14.0, 0, .44, .39, .65), (16.7, 0, .44, .39, .65)],
    ],
    "interior": [
        [(1.3, .58, .28, 1, .77), (2.75, .46, .2, 1, .99),
         (3.55, 0, 0, 1, 1), (5.55, 0, 0, 1, 1)],
        [(10.08, .23, .41, .76, .73), (12.92, .23, .41, .76, .73)],
        [(15.45, 0, 0, 1, 1), (17.35, 0, 0, 1, 1),
         (18.4, .45, .26, 1, .82)],
    ],
}


# Reject natural blue skylight when digital geometry overlaps the background.
BLUE_LIMITS = {"storm": (99, 104), "xtrek": (98, 103), "cargo": (100, 106)}


def smooth(low, high, values):
    fraction = np.clip((values - low) / (high - low), 0, 1)
    return fraction * fraction * (3 - 2 * fraction)


def bounds_at(keys, time):
    timestamps = [key[0] for key in keys]
    return [np.interp(time, timestamps, [key[i] for key in keys]) for i in range(1, 5)]


def recolor(frame, width, height, time, regions, blue_limits):
    active = [keys for keys in regions if keys[0][0] < time < keys[-1][0]]
    if not active:
        return 0

    rgb = cv2.cvtColor(frame.reshape(height * 3 // 2, width), cv2.COLOR_YUV2RGB_I420)
    alpha = np.zeros((height, width), dtype=np.float32)
    for keys in active:
        left, top, right, bottom = bounds_at(keys, time)
        x0, y0, x1, y1 = (int(left * width), int(top * height),
                          int(right * width), int(bottom * height))
        hsv = cv2.cvtColor(rgb[y0:y1, x0:x1], cv2.COLOR_RGB2HSV)
        hue, saturation, value = (hsv[:, :, i].astype(np.float32) for i in range(3))
        # Existing cyan spans turquoise to light blue. Suppress deep blues
        # (especially the storm sky and the phone display) and neutral whites.
        chroma = saturation * value / 255
        selected = (smooth(78, 87, hue) * (1 - smooth(*blue_limits, hue))
                    * smooth(8, 29, saturation) * smooth(3, 17, chroma))
        xx, yy = np.arange(x0, x1)[None, :], np.arange(y0, y1)[:, None]
        feather = 14
        if x0:
            selected *= smooth(x0, x0 + feather, xx)
        if y0:
            selected *= smooth(y0, y0 + feather, yy)
        if x1 < width:
            selected *= 1 - smooth(x1 - feather, x1, xx)
        if y1 < height:
            selected *= 1 - smooth(y1 - feather, y1, yy)
        selected *= smooth(keys[0][0], keys[0][0] + .16, time)
        selected *= 1 - smooth(keys[-1][0] - .16, keys[-1][0], time)
        mask = alpha[y0:y1, x0:x1]
        np.maximum(mask, selected, out=mask)

    # Keep the original Y plane. Replace only selected subsampled chroma
    # with emerald (RGB ≈ 0:230:83). The brightest cores approach white.
    amount = cv2.resize(alpha, (width // 2, height // 2), interpolation=cv2.INTER_AREA)
    luma = cv2.resize(frame[:width * height].reshape(height, width),
                      (width // 2, height // 2), interpolation=cv2.INTER_AREA)
    luma = luma.astype(np.float32)
    u, v = frame[width * height:].reshape(2, height // 2, width // 2)
    original_chroma = np.hypot(u.astype(np.float32) - 128, v.astype(np.float32) - 128)
    strength = np.minimum(original_chroma * 1.38, (luma - 16) * .57)
    strength = np.clip(strength, 0, 62) * (1 - .85 * smooth(192, 234, luma))
    for plane, direction in ((u, -.26), (v, -.96)):
        plane[:] = np.rint(plane * (1 - amount) + (128 + direction * strength) * amount)
    return int(np.count_nonzero(amount > .05))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("originals", type=Path)
    parser.add_argument("outputs", type=Path)
    parser.add_argument("scene", choices=REGIONS)
    args = parser.parse_args()
    source = args.originals / f"{args.scene}.mp4"
    args.outputs.mkdir(parents=True, exist_ok=True)
    target = args.outputs / source.name
    if source.resolve() == target.resolve():
        parser.error("output directory must preserve the source")
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(source),
    ]))
    video = next(stream for stream in info["streams"] if stream["codec_type"] == "video")
    width, height = video["width"], video["height"]
    assert video["pix_fmt"] == "yuv420p" and video["avg_frame_rate"] == "24/1"
    cv2.setNumThreads(1)
    decoder = ["ffmpeg", "-v", "error", "-threads", "2", "-i", str(source),
               "-an", "-threads", "1", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"]
    encoder = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p",
               "-s", f"{width}x{height}", "-framerate", "24", "-i", "-",
               "-i", str(source), "-map", "0:v:0", "-map", "1:a:0",
               "-c:v", "libx264", "-threads", "3", "-preset", "fast", "-crf", "16",
               "-c:a", "copy", "-movflags", "+faststart", str(target)]
    frame_size = width * height * 3 // 2
    changed = []
    with subprocess.Popen(decoder, stdout=subprocess.PIPE) as reader, \
         subprocess.Popen(encoder, stdin=subprocess.PIPE) as writer:
        while data := reader.stdout.read(frame_size):
            if len(data) != frame_size:
                raise ValueError("Incomplete decoded frame")
            frame = np.frombuffer(data, dtype=np.uint8).copy()
            changed.append(recolor(frame, width, height, len(changed) / 24,
                                   REGIONS[args.scene], BLUE_LIMITS.get(args.scene, (103, 111))))
            writer.stdin.write(frame)
        writer.stdin.close()
        if reader.wait() or writer.wait():
            raise RuntimeError("FFmpeg conversion failed")
    assert len(changed) == int(video["nb_frames"]) and any(changed)
    print(json.dumps({
        "scene": args.scene, "frames": len(changed),
        "frames_with_hologram_selection": sum(bool(count) for count in changed),
        "selected_chroma_samples": sum(changed),
        "original_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "output_sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
    }))


if __name__ == "__main__":
    main()
