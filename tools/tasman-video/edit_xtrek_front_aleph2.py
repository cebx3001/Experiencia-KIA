"""Run one full-length Aleph 2 edit with a timed front-wheel guide."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

OUT = trailer.ROOT / "docs/tasman/video/xtrek/differential-lock-aleph2"
SOURCE = "https://cebx3001.github.io/Experiencia-KIA/experiencia/media/xtrek.0477550516af9fd9.mp4"
SOURCE_SHA = "0477550516af9fd9fed1c690daf19b3d0d75c535bde042b3b5a79563a6ed6ce1"
GUIDE = OUT / "guia-llanta-delantera.png"
FRAME_TIMES = (0, 6.75, 287 / 24)
FILTER = "crop=720:405:0:414,scale=1280:720:flags=lanczos,setsar=1,setpts=0.6*(PTS-STARTPTS),fps=24"


def prepare(folder):
    original = folder / "xtrek-approved.mp4"
    source = folder / "xtrek-aleph2-input.mp4"
    subprocess.run(["curl", "-fsSL", "--max-time", "60", SOURCE, "-o", str(original)], check=True)
    if trailer.core.digest(original) != SOURCE_SHA:
        raise RuntimeError("The published X-TREK master changed.")
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(original), "-an", "-vf", FILTER,
                    "-t", "12", "-c:v", "libx264", "-preset", "fast", "-crf", "17",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(source)], check=True)
    video = trailer.stream_info(source)["streams"][0]
    if (video["width"], video["height"], video["nb_frames"]) != (1280, 720, "288"):
        raise RuntimeError("Expected exactly 288 horizontal frames at 24 fps.")
    frames = [folder / "opening.png", GUIDE, folder / "closing.png"]
    for frame, index in ((frames[0], 0), (frames[2], 287)):
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(source), "-vf", f"trim=start_frame={index}",
                        "-frames:v", "1", "-threads", "1", str(frame)], check=True)
    return source, frames


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != trailer.BRANCH:
        raise RuntimeError("Run this edit only on the authorized work branch.")
    runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT
    intent, receipt = OUT / "submission-intent.json", OUT / "job.json"
    request = {"model": "aleph2", "promptText": (OUT / "prompt.txt").read_text().strip()}
    if not 1 <= len(request["promptText"]) <= 1000:
        raise RuntimeError("Aleph 2 limits the prompt to 1000 characters.")
    fingerprint = {"source_sha256": SOURCE_SHA, "guide_sha256": trailer.core.digest(GUIDE),
                   "keyframe_seconds": FRAME_TIMES, "source_filter": FILTER, **request}
    request_hash = hashlib.sha256(json.dumps(fingerprint, sort_keys=True).encode()).hexdigest()
    if receipt.exists():
        saved = json.loads(receipt.read_text())
        if saved["request_sha256"] != request_hash:
            raise RuntimeError("The accepted task used a different edit.")
        job_id = saved["id"]
    else:
        if intent.exists():
            raise RuntimeError("The recorded submission needs reconciliation.")
        balance = runway.api("/organization")["creditBalance"]
        credits = 12 * 28
        trailer.core.write("budget.json", {"required_credits": credits, "available_credits": balance})
        if balance < credits:
            trailer.checkpoint("Record insufficient balance for Aleph 2 X-TREK edit", "budget.json")
            raise RuntimeError(f"Runway has {balance} credits. Twelve seconds require {credits}.")
        with tempfile.TemporaryDirectory() as temp:
            source, frames = prepare(Path(temp))
            guides = [{"uri": trailer.core.media(path, "image")["image_url"]["url"], "seconds": seconds}
                      for path, seconds in zip(frames, FRAME_TIMES)]
            source_uri = runway.upload_video(source)
            trailer.core.write(intent.name, {"request_sha256": request_hash,
                                              "input_sha256": trailer.core.digest(source), **fingerprint})
            trailer.checkpoint("Record authorized twelve-second Aleph 2 edit", intent.name, "budget.json")
            job_id = runway.api("/video_to_video", {**request, "videoUri": source_uri, "keyframes": guides})["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_hash})
        trailer.checkpoint("Record the single accepted Aleph 2 front-wheel edit", receipt.name)
    native = OUT / "Tasman-Bloqueo-Diferencial-Aleph2-12s.mp4"
    runway.download(job_id, native)
    trailer.core.write("native-metadata.json", trailer.stream_info(native))
    trailer.checkpoint("Archive the full Aleph 2 front-wheel edit",
                       native.name, "native-metadata.json", "runway-result.json")


if __name__ == "__main__":
    main()
