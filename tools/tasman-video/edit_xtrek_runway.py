"""Edit the approved X-TREK video once in Runway."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

OUT = trailer.ROOT / "docs/tasman/video/xtrek/differential-lock"
SOURCE = "https://cebx3001.github.io/Experiencia-KIA/experiencia/media/xtrek.0477550516af9fd9.mp4"
SOURCE_SHA = "0477550516af9fd9fed1c690daf19b3d0d75c535bde042b3b5a79563a6ed6ce1"


def prepare(directory):
    original = directory / "xtrek-approved.mp4"
    guide = directory / "xtrek-approved-12s.mp4"
    subprocess.run(["curl", "-fsSL", "--max-time", "60", SOURCE, "-o", str(original)], check=True)
    if trailer.core.digest(original) != SOURCE_SHA:
        raise RuntimeError("The published X-TREK master changed.")
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(original), "-an", "-vf",
                    "setpts=0.6*(PTS-STARTPTS),fps=24", "-t", "12", "-c:v", "libx264",
                    "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags",
                    "+faststart", str(guide)], check=True)
    return guide


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != trailer.BRANCH:
        raise RuntimeError("Use the authorized GitHub Actions job.")
    runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT
    intent, receipt = OUT / "submission-intent.json", OUT / "job.json"
    request = {"model": "seedance2_5", "mode": "edit", "duration": "auto", "audio": False,
               "promptText": (OUT / "prompt.txt").read_text().strip()}
    request_hash = hashlib.sha256(json.dumps({"source": SOURCE_SHA, **request}, sort_keys=True).encode()).hexdigest()
    if receipt.exists():
        saved = json.loads(receipt.read_text())
        if saved["request_sha256"] != request_hash:
            raise RuntimeError("The accepted task has different inputs.")
        job_id = saved["id"]
    else:
        if intent.exists():
            raise RuntimeError("A submission is awaiting reconciliation.")
        balance = runway.api("/organization")["creditBalance"]
        if balance < 1080:
            raise RuntimeError(f"Runway balance is {balance} credits; auto duration may reserve 1080.")
        with tempfile.TemporaryDirectory() as folder:
            guide = prepare(Path(folder))
            guide_uri = runway.upload_video(guide)
            trailer.core.write(intent.name, {"request_sha256": request_hash, "source_sha256": SOURCE_SHA,
                                              "guide_sha256": trailer.core.digest(guide),
                                              "available_credits": balance, "expected_credits": 540,
                                              "estimated_reservation_credits": 1080, **request})
            trailer.checkpoint("Record authorized X-TREK edit before submission", intent.name)
            job_id = runway.api("/video_to_video", {**request, "promptVideo": guide_uri})["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_hash})
        trailer.checkpoint("Record the single accepted differential lock edit", receipt.name)
    native = OUT / "Tasman-Bloqueo-Diferencial-12s.mp4"
    runway.download(job_id, native)
    metadata = trailer.stream_info(native)
    trailer.core.write("native-metadata.json", metadata)
    trailer.checkpoint("Archive the native X-TREK differential lock edit",
                       native.name, "native-metadata.json", "runway-result.json")


if __name__ == "__main__":
    main()
