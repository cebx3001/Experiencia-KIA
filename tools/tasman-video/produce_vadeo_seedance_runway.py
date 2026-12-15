"""Generate one native Vadeo take using the same green master at both ends."""
import hashlib
import json
import os

import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

PACKAGE = trailer.ROOT / "docs/tasman/video/vadeo/seedance-cityscape"
OUT = PACKAGE / "runway"


def payload(config):
    trailer.historical.ready(config)
    master = trailer.historical.anchor_master(config)
    uri = trailer.core.media(master, "image")["image_url"]["url"]
    return {
        "model": "seedance2_5",
        "duration": config["duration"],
        "ratio": "720:1280",
        "seed": config["seed"],
        "audio": config["generate_audio"],
        "promptText": (PACKAGE / "prompt.txt").read_text().strip(),
        "promptImage": [{"uri": uri, "position": position} for position in ("first", "last")],
    }


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != trailer.BRANCH:
        raise RuntimeError("Run this authorized generation only in its GitHub Actions job.")
    OUT.mkdir(exist_ok=True)
    runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT
    config = json.loads((PACKAGE / "production.json").read_text())
    body = payload(config)
    intent = OUT / "submission-intent.json"
    receipt = OUT / "job.json"
    request_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
    if receipt.exists():
        saved = json.loads(receipt.read_text())
        if saved["request_sha256"] != request_hash:
            raise RuntimeError("The accepted Runway task has different inputs.")
        job_id = saved["id"]
    else:
        if intent.exists():
            raise RuntimeError("A submission is awaiting reconciliation.")
        required = body["duration"] * 30
        balance = runway.api("/organization")["creditBalance"]
        trailer.core.write("budget.json", {"required_credits": required, "available_credits": balance})
        if balance < required:
            raise RuntimeError(f"Runway balance is {balance} credits; the take requires {required}.")
        trailer.core.write(intent.name, {
            "request_sha256": request_hash,
            **{field: body[field] for field in ("model", "duration", "ratio", "seed", "audio", "promptText")},
            "first_and_last_master_sha256": config["vertical_master_sha256"],
        })
        trailer.checkpoint("Record authorized Vadeo Runway request before submission", intent.name, "budget.json")
        job_id = runway.api("/image_to_video", body)["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_hash})
        trailer.checkpoint("Record the single accepted Vadeo Runway task", receipt.name)
    source = OUT / "Tasman-Vadeo-Seedance-12s.mp4"
    runway.download(job_id, source)
    trailer.core.write("native-metadata.json", trailer.stream_info(source))
    trailer.checkpoint("Archive Runway's native Vadeo take", source.name, "native-metadata.json", "runway-result.json")
    scores = trailer.historical.check_raw_endpoints(source, config)
    trailer.core.write("native-review.json", {"raw_endpoint_similarity": scores})
    trailer.checkpoint("Record native Vadeo endpoint verification", "native-review.json")


if __name__ == "__main__":
    main()
