"""One authorized horizontal Trailer regeneration and the existing 20s editorial conform."""

import argparse
import importlib.util
from decimal import Decimal, ROUND_CEILING
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.parse

import produce_intro as core

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / "docs/tasman/video/trailer/caravan-20261214"
BRANCH = "refs/heads/codex/tasman-remolque-casa-rodante"
core.OUT = FOLDER


def load_pipeline(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


historical = load_pipeline("historical_production", "tools/tasman-vadeo/produce.py")
editorial = load_pipeline("historical_export", "tools/tasman-preview/export_mobile.py")
GREEN_MASTER = ROOT / "pages-review/experiencia/spin/scan-frames/45.webp"


def load(filename):
    return json.loads((FOLDER / filename).read_text())


def checked_body(config):
    manifest = load("reference-manifest.json")
    archive = FOLDER.parent
    for item in manifest["historical_assets"]:
        path = (archive / item["file"]).resolve()
        if not path.is_relative_to(ROOT) or core.digest(path) != item["sha256"]:
            raise RuntimeError(f"A historical reference changed: {item['file']}")
    if config["max_accepted_jobs"] != 1 or config["duration"] != 10:
        raise RuntimeError("Expected one authorized job at the historical ten seconds")
    references = []
    for item in manifest["conditioning_assets"]:
        path = (FOLDER / item["file"]).resolve()
        if not path.is_relative_to(FOLDER / "references") or path.suffix != ".jpg":
            raise RuntimeError("Historical Trailer conditioning uses local JPEG references")
        if core.digest(path) != item["sha256"]:
            raise RuntimeError(f"Conditioning reference changed: {item['file']}")
        references.append(path)
    if len(references) != 9:
        raise RuntimeError("Expected the historical layout of nine visual inputs")
    return historical.historical_reference_payload(
        dict(config, model_id=config["model"]), references, (FOLDER / "prompt.txt").read_text()
    )


def preflight(config, body, key, secret_name):
    catalog = json.loads(core.request(core.API + "/videos/models", authenticated=True))["data"]
    model = next(m for m in catalog if m["id"] == config["model"])
    for field in ("duration", "resolution", "aspect_ratio"):
        if body[field] not in model[f"supported_{field}s"]:
            raise RuntimeError(f"The live catalog does not support {field}={body[field]}")
    if not model.get("seed") or not model.get("generate_audio"):
        raise RuntimeError("The historical seed or audio setting is no longer supported")
    sku = "video_tokens" if body["generate_audio"] else "video_tokens_without_audio"
    rate = Decimal(str(model["pricing_skus"][sku]))
    if rate <= 0:
        raise RuntimeError("The live price is unavailable")
    # Seedance video tokens are pixel area × fps × seconds / 1024.
    # The original receipt billed 241 frames, so reserve that extra frame
    # as well, rounded upward to the front of the next quarter dollar.
    width, height = config["delivery_size"]
    estimate = Decimal(width * height * (body["duration"] * 24 + 1)) / 1024 * rate
    reserve = (estimate * 4).to_integral_value(rounding=ROUND_CEILING) / 4
    ceiling = Decimal(str(config["budget_ceiling_usd"]))
    remaining = key.get("limit_remaining")
    if remaining is None and key.get("limit") is not None:
        remaining = Decimal(str(key["limit"])) - Decimal(str(key.get("usage") or 0))
    report = {
        "model": body["model"], "duration": body["duration"], "pricing_sku": sku,
        "usd_per_video_token": float(rate), "estimated_usd": float(estimate),
        "reserved_usd": float(reserve), "authorized_budget_usd": float(ceiling),
        "key_limit_remaining_usd": float(remaining) if remaining is not None else None,
        "reference_images": len(body["input_references"]), "credential_name": secret_name,
    }
    core.write("budget-preflight.json", report)
    print(json.dumps(report), flush=True)
    if reserve > ceiling:
        raise RuntimeError("The estimated reservation exceeds the authorized budget")
    if remaining is not None and Decimal(str(remaining)) < reserve:
        raise InsufficientKeyBudget("The authorized render does not fit this key's remaining limit")
    return report


class InsufficientKeyBudget(RuntimeError):
    pass


def select_credential(config, body, resume_name=None):
    # Check the explicitly supplied name first, then the existing Actions names.
    # GitHub still supplies the values through its secret context.
    names = ("OPENROUTER_", "OPENROUTER_API_KEY", "OPEN_ROUTER_ACCESS")
    options = [(name, os.environ.get(name)) for name in names]
    issues = []
    for name, token in options:
        if resume_name and name != resume_name:
            continue
        if not token:
            issues.append(f"{name} unavailable")
            continue
        os.environ["OPENROUTER_API_KEY"] = token
        try:
            key = json.loads(core.request(core.API + "/key", authenticated=True))["data"]
        except core.RequestRejected as error:
            if error.status_code not in (401, 402, 403):
                raise
            issues.append(f"{name} authentication HTTP {error.status_code}")
            continue
        if resume_name:
            return name, None
        try:
            report = preflight(config, body, key, name)
        except InsufficientKeyBudget:
            issues.append(f"{name} insufficient remaining credit")
            continue
        return name, report
    raise RuntimeError("OpenRouter preflight did not submit a job: " + "; ".join(issues))

def checkpoint(message, *names):
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != BRANCH:
        raise RuntimeError("This paid job may run only on the authorized GitHub Actions branch")
    paths = [str(FOLDER / name) for name in names]
    subprocess.run(["git", "add", "--", *paths], cwd=ROOT, check=True)
    clean = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=ROOT).returncode
    if clean == 0:
        return
    if clean != 1:
        raise RuntimeError("Could not inspect the checkpoint changes")
    subprocess.run(["git", "-c", "user.name=github-actions[bot]", "-c",
                    "user.email=41898282+github-actions[bot]@users.noreply.github.com",
                    "commit", "-m", message], cwd=ROOT, check=True)
    subprocess.run(["git", "push", "origin", f"HEAD:{BRANCH}"], cwd=ROOT, check=True)


def obtain(config, body):
    body_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
    receipt = FOLDER / "job.json"
    intent = FOLDER / "submission-intent.json"
    if receipt.exists():
        saved = load("job.json")
        if saved["request_sha256"] != body_hash:
            raise RuntimeError("The accepted job already has a different request fingerprint")
        credential_name, _ = select_credential(config, body, resume_name=saved.get("credential_name", "OPENROUTER_API_KEY"))
        job = saved["job"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", job["id"]):
            raise RuntimeError("Invalid saved job identifier")
        job = json.loads(core.request(core.API + "/videos/" + job["id"], authenticated=True))
    else:
        if intent.exists():
            raise RuntimeError("The existing submission intent requires reconciliation before sending")
        credential_name, report = select_credential(config, body)
        if os.environ.get("GITHUB_REF") != BRANCH:
            raise RuntimeError("Wrong branch for the authorized paid request")
        core.write("submission-intent.json", {
            "request_sha256": body_hash, "run_id": os.environ["GITHUB_RUN_ID"],
            "status": "sending_exactly_once", "reserved_usd": report["reserved_usd"],
            "credential_name": credential_name,
        })
        checkpoint("Reserve one OpenRouter Trailer generation [skip ci]", "budget-preflight.json", "submission-intent.json")
        try:
            job = json.loads(core.request(core.API + "/videos", authenticated=True, payload=body))
        except core.RequestRejected as error:
            if error.status_code in (400, 401, 402, 403, 404, 405, 413, 415, 422):
                core.write("rejected-request.json", {"http_status": error.status_code,
                           "validation_message": str(error), "accepted": False, "request_sha256": body_hash})
                intent.unlink()
                checkpoint("Record OpenRouter rejection before job acceptance [skip ci]", "submission-intent.json",
                           "rejected-request.json")
            raise
        if not re.fullmatch(r"[A-Za-z0-9_-]+", job.get("id", "")):
            raise RuntimeError("Job submission returned no verifiable ID; the intent was retained")
        core.write("job.json", {"request_sha256": body_hash, "job": core.safe_job(job), "credential_name": credential_name})
        checkpoint("Record the accepted OpenRouter Trailer job [skip ci]", "job.json")
    status_url = core.API + "/videos/" + job["id"]
    until = time.monotonic() + 26 * 60
    last_status = None
    while True:
        status = job.get("status")
        if status != last_status:
            print(f"OpenRouter Trailer job {job['id']}: {status}", flush=True)
            last_status = status
        core.write("job.json", {"request_sha256": body_hash, "job": core.safe_job(job), "credential_name": credential_name})
        if status in ("completed", "failed", "cancelled", "expired"):
            checkpoint("Record final OpenRouter Trailer status [skip ci]", "job.json")
            if status != "completed":
                if job.get("error"):
                    core.write("provider-error.json", {"status": status,
                               "message": core.safe_api_error(json.dumps({"error": job["error"]}))})
                raise RuntimeError(f"OpenRouter Trailer generation finished with status {status}")
            break
        if time.monotonic() >= until:
            raise RuntimeError("Job pending; it can be resumed with the saved receipt")
        time.sleep(14)
        job = json.loads(core.request(status_url, authenticated=True))
    target = FOLDER / "trailer-caravan-source.mp4"
    target.write_bytes(core.request(status_url + "/content", authenticated=True))
    return target


def stream_info(path):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]))


def audio_digest(path):
    return subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:a:0",
                                    "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"]).decode().strip()


def conform(config, source):
    fmt = stream_info(source)
    video = next(s for s in fmt["streams"] if s["codec_type"] == "video")
    seconds = float(video.get("duration", fmt["format"]["duration"]))
    if [video["width"], video["height"]] != config["delivery_size"] or abs(seconds - config["duration"]) > .26:
        raise RuntimeError("Seedance input to the conform is not the authorized 720p, 16:9, ten-second output")
    reference = load("reference-manifest.json")["published_source"]
    track_url = reference["url"]
    if urllib.parse.urlsplit(track_url).hostname != "cebx3001.github.io":
        raise RuntimeError("Expected the approved public Trailer for the audio track")
    audio_master = FOLDER / ".published-audio-master.mp4"
    if not audio_master.exists():
        audio_master.write_bytes(core.request(track_url))
    if core.digest(audio_master) != reference["sha256"]:
        raise RuntimeError("The old published audio source changed")
    viewer_manifest = json.loads((GREEN_MASTER.parent.parent / "scan-frames.json").read_text())
    if viewer_manifest["initial_angle_index"] != 45 or core.digest(GREEN_MASTER) != viewer_manifest["frames"][45]["sha256"]:
        raise RuntimeError("The published green studio anchor at view 45 does not match its manifest")
    with_master = FOLDER / "trailer-caravan-mastered-10s.mp4"
    historical.render_historical_master_ends(config, source, with_master, GREEN_MASTER)
    playback = config["duration"] / config["delivery_duration_seconds"]
    output = FOLDER / "Tasman-Remolque-Casa-Rodante-20s-16x9.mp4"
    filters = ",".join(editorial.editorial_picture_filters(playback, tail=0.5) + [
        "trim=end_frame=480", "setpts=N/(24*TB)"
    ])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(with_master), "-i", str(audio_master),
                    "-map", "0:v:0", "-map", "1:a:0", "-vf", filters, "-t", "20",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(output)], check=True)
    integration = FOLDER / "trailer-caravan-20s-mobile.mp4"
    portrait_filters = ",".join(editorial.portrait_picture_filters(video))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(output), "-map", "0:v:0", "-map", "0:a:0",
                    "-vf", portrait_filters, "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(integration)], check=True)
    if audio_digest(integration) != audio_digest(audio_master):
        raise RuntimeError("The mobile export must retain the published AAC track")
    final = stream_info(output)
    video = next(s for s in final["streams"] if s["codec_type"] == "video")
    if [video["width"], video["height"]] != config["delivery_size"] or video["nb_frames"] != "480":
        raise RuntimeError("The final export must contain 480 horizontal frames")
    if abs(float(final["format"]["duration"])-20) > .05 or audio_digest(output) != audio_digest(audio_master):
        raise RuntimeError("The video duration or exact published AAC track changed")
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(output), "-f", "null", "-"], check=True)
    core.write("validation.json", {
        "native_seconds": seconds, "delivery_seconds": 20, "width": video["width"], "height": video["height"],
        "fps": 24, "frame_count": 480, "audio_unchanged": True, "audio_sha256": audio_digest(output),
        "native_sha256": core.digest(source), "delivery_sha256": core.digest(output),
        "editorial_filter": filters, "visual_review": "pending",
        "viewer_angle": 45, "studio_master_sha256": core.digest(GREEN_MASTER),
        "mobile_sha256": core.digest(integration),
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("check", "run", "conform"))
    parser.add_argument("--source", type=Path)
    args = parser.parse_args()
    config = load("production.json")
    body = checked_body(config)
    if args.mode == "check":
        print(f"Valid historical set: {len(body['input_references'])} references, {body['duration']}s, {body['resolution']}")
        return
    if args.mode == "run":
        source = obtain(config, body)
    else:
        if not args.source:
            parser.error("--source is required for conform")
        source = args.source.resolve()
    conform(config, source)


if __name__ == "__main__":
    main()
