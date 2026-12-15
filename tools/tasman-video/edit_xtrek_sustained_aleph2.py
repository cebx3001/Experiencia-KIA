"""One Aleph 2 edit with two timed guides for the sustained wheel lift."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import edit_xtrek_front_aleph2 as previous
import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

OUT = previous.OUT.with_name("differential-lock-aleph2-sustained")
MODEL = "aleph2"
RATE = 28
GUIDES = ((5.875, OUT / "guia-inicio.png"), (8.125, OUT / "guia-avance.png"))


def clip_source(directory, start, end):
    full_source, endpoints = previous.prepare(directory)
    source = full_source
    if (start, end) != (0, 12):
        source = directory / "xtrek-central.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(full_source), "-an",
                        "-vf", f"trim=start_frame={24*start}:end_frame={24*end},setpts=N/(24*TB)",
                        "-r", "24", "-c:v", "libx264", "-preset", "fast", "-crf", "17",
                        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(source)], check=True)
    original_ends = (directory / "central-first.png", directory / "central-last.png")
    for image, idx in zip(original_ends, (0, (end-start)*24-2)):
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(source), "-vf", f"trim=start_frame={idx}",
                        "-frames:v", "1", "-threads", "1", str(image)], check=True)
    return source, *original_ends


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != trailer.BRANCH:
        raise RuntimeError("Use the authorized GitHub Actions branch.")
    runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT
    intent, receipt = OUT / "submission-intent.json", OUT / "job.json"
    if receipt.exists():
        job_id = json.loads(receipt.read_text())["id"]
    else:
        if intent.exists():
            raise RuntimeError("The recorded submission needs reconciliation.")
        balance = runway.api("/organization")["creditBalance"]
        start, end = (0, 12) if balance >= 12 * RATE else (2, 10)
        credits = (end-start)*RATE
        trailer.core.write("budget.json", {"required_credits": credits, "available_credits": balance,
                                           "source_window": [start, end], "delivery_seconds": 12})
        if balance < credits:
            trailer.checkpoint("Record balance before X-TREK sustained wheel edit", "budget.json")
            raise RuntimeError(f"Runway has {balance} credits; the central edit requires {credits}.")
        prompt = (OUT / "prompt.txt").read_text().strip().format(start=5.8-start, end=8.3-start)
        if len(prompt) > 1000:
            raise RuntimeError("Aleph 2 prompt exceeds 1000 characters.")
        with tempfile.TemporaryDirectory() as directory:
            source, first, last = clip_source(Path(directory), start, end)
            timed = [(0.0, first), *((seconds-start, png) for seconds,png in GUIDES),
                     (end-start-2/24, last)]
            images = [{"uri": trailer.core.media(path, "image")["image_url"]["url"], "seconds": seconds}
                      for seconds,path in timed]
            uri = runway.upload_video(source)
            record = {
                "input_sha256": trailer.core.digest(source), "source_sha256": previous.SOURCE_SHA,
                "source_window": [start, end], "model": MODEL, "promptText": prompt,
                "keyframes": [{"seconds": t, "sha256": trailer.core.digest(p)} for t,p in timed],
            }
            request_sha = hashlib.sha256(json.dumps(record, sort_keys=True).encode()).hexdigest()
            trailer.core.write(intent.name, {"request_sha256": request_sha, **record})
            trailer.checkpoint("Record X-TREK sustained wheel lift before its single submission", intent.name, "budget.json")
            job_id = runway.api("/video_to_video", {"model": MODEL, "videoUri": uri,
                                                     "promptText": prompt, "keyframes": images})["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_sha})
        trailer.checkpoint("Record the accepted sustained wheel edit", receipt.name)
    render = OUT / "Tasman-X-TREK-Aleph2-suspension.mp4"
    runway.download(job_id, render)
    trailer.core.write("native-metadata.json", trailer.stream_info(render))
    trailer.checkpoint("Archive the Aleph 2 sustained wheel edit",
                       render.name, "native-metadata.json", "runway-result.json")


if __name__ == "__main__":
    main()
