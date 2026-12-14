"""Run the authorized Runway edit and reuse the historical Trailer conform."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import produce_trailer_caravan as trailer

REVISION = trailer.FOLDER
OUT = REVISION / "runway"
CONFIG = json.loads((REVISION / "production.json").read_text())
MODEL = "aleph2"
API = "https://api.dev.runwayml.com/v1"
CREDITS = 28 * CONFIG["duration"]  # Runway Dev lists Aleph 2 at 28 credits/second.


def read(name):
    return json.loads((OUT / name).read_text())


def api(path, body=None):
    key = os.environ.get("RUNWAY_API_KEY", "").strip()
    if not key:
        raise RuntimeError("GitHub Actions did not supply the RUNWAY secret.")
    headers = {
        "Authorization": "Bearer " + key,
        "X-Runway-Version": "2024-11-06",
        "Content-Type": "application/json",
    }
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urlopen(Request(API + path, data=data, headers=headers), timeout=60) as result:
            return json.load(result)
    except HTTPError as error:
        detail = error.read(8000).decode(errors="replace").replace(key, "[credential]")
        detail = re.sub(r"https?://[^\s\"']+", "[URL]", detail)[:800]
        trailer.core.write("runway-error.json", {"http_status": error.code, "detail": detail})
        raise RuntimeError(f"Runway HTTP {error.code}: {detail}") from None


def submission():
    if (OUT / "runway-job.json").exists():
        return read("runway-job.json")["id"]
    if (OUT / "runway-submission.json").exists():
        raise RuntimeError("A submission was attempted already. Check Runway task history before retrying.")

    source = OUT / "source-green-10s.mp4"
    video = trailer.stream_info(source)["streams"][0]
    if (video["width"], video["height"], video["nb_frames"]) != (1280, 720, "240"):
        raise RuntimeError("Expected the 720p, 240-frame reference.")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=trailer.ROOT, text=True).strip()
    base = f"https://raw.githubusercontent.com/cebx3001/Experiencia-KIA/{commit}/"

    def public(path):
        url = base + path.relative_to(trailer.ROOT).as_posix()
        with urlopen(url, timeout=45) as result:
            if result.read(len(path.read_bytes()) + 1) != path.read_bytes():
                raise RuntimeError(f"Public reference differs from the committed file: {path.name}")
        return url

    master = public(REVISION / "references/01-maestro-estudio.jpg")
    body = {
        "model": MODEL,
        "videoUri": public(source),
        "seed": CONFIG["seed"],
        "promptText": (OUT / "prompt.txt").read_text().strip(),
        "keyframes": [
            {"uri": master, "seconds": 0},
            {"uri": public(OUT / "assembly-guide.jpg"), "seconds": 222 / 48},
            {"uri": public(OUT / "caravan-guide.jpg"), "seconds": 312 / 48},
            {"uri": master, "seconds": 239 / 24},
        ],
    }
    if len(body["promptText"]) > 1000:
        raise RuntimeError("Runway edit prompt exceeds its 1000-character limit.")

    credits = api("/organization")["creditBalance"]
    trailer.core.write("runway-budget.json", {
        "model": MODEL, "duration": CONFIG["duration"], "estimated_credits": CREDITS,
        "estimated_usd": CREDITS / 100, "available_credits": credits,
    })
    if CREDITS / 100 > CONFIG["budget_ceiling_usd"] or credits < CREDITS:
        raise RuntimeError(f"Runway has {credits} credits. The edit requires {CREDITS} credits.")

    trailer.core.write("runway-submission.json", {"reference_commit": commit, "request": body})
    trailer.checkpoint("Record the authorized Runway caravan submission", "runway-budget.json", "runway-submission.json")
    response = api("/video_to_video", body)
    job = response["id"]
    if not re.fullmatch(r"[a-fA-F0-9-]{36}", job):
        raise RuntimeError("Runway returned an unexpected task identifier.")
    trailer.core.write("runway-job.json", {"id": job, "model": MODEL})
    print(f"Runway accepted task {job}", flush=True)
    trailer.checkpoint("Record the accepted Runway caravan task", "runway-job.json")
    return job


def download(job, path):
    deadline = time.monotonic() + 38 * 60
    last_status = None
    while time.monotonic() < deadline:
        try:
            task = api(f"/tasks/{job}")
        except (URLError, TimeoutError):
            time.sleep(15)
            continue
        status = task["status"]
        if status != last_status:
            print(f"Runway task status: {status}", flush=True)
            last_status = status
        if status in {"SUCCEEDED", "FAILED", "CANCELED"}:
            receipt = {key: task[key] for key in ("id", "status", "failureCode", "failure") if key in task}
            trailer.core.write("runway-result.json", receipt)
            if status != "SUCCEEDED":
                raise RuntimeError(f"Runway task {status}: {receipt.get('failureCode', '')}")
            with urlopen(task["output"][0], timeout=120) as result:
                temporary = path.with_suffix(".part")
                with temporary.open("wb") as output:
                    shutil.copyfileobj(result, output)
                temporary.replace(path)
            return
        time.sleep(15)
    raise RuntimeError(f"Runway task {job} remains active. A re-run will resume that same task.")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--conform", type=Path, help="Conform an already-downloaded Runway take.")
    options = args.parse_args()
    trailer.FOLDER = OUT
    trailer.core.OUT = OUT
    shutil.copyfile(REVISION / "reference-manifest.json", OUT / "reference-manifest.json")
    source = options.conform or OUT / "trailer-caravan-runway-10s.mp4"
    if options.conform is None:
        download(submission(), source)
    trailer.conform(CONFIG, source)


if __name__ == "__main__":
    main()
