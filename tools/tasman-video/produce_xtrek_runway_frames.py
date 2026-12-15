"""Generate one X-TREK take from stills extracted from the approved video."""
import hashlib
import json
import os

import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

OUT = trailer.ROOT / "docs/tasman/video/xtrek/differential-lock-frames"


def load_request():
    manifest = json.loads((OUT / "referencias.json").read_text())
    config = manifest["runway"]
    references = []
    for ref in config["reference_images"]:
        path = OUT / ref["path"]
        if trailer.core.digest(path) != ref["sha256"]:
            raise RuntimeError(f"Reference frame changed: {path.name}")
        references.append({"uri": trailer.core.media(path, "image")["image_url"]["url"]})
    if len(references) != 4:
        raise RuntimeError("Four approved reference frames are required.")
    request = {key: config[key] for key in ("model", "duration", "ratio", "seed", "audio")}
    request["promptText"] = (OUT / manifest["prompt_file"]).read_text().strip()
    endpoint = config["endpoint"]
    if endpoint != "/text_to_video":
        raise RuntimeError("This workflow generates from still images.")
    return manifest, endpoint, request, {**request, "references": references}


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != trailer.BRANCH:
        raise RuntimeError("Use the authorized GitHub Actions branch.")
    runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT
    manifest, endpoint, request, body = load_request()
    request_sha = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
    intent, receipt = OUT / "submission-intent.json", OUT / "job.json"
    if receipt.exists():
        saved = json.loads(receipt.read_text())
        if saved["request_sha256"] != request_sha:
            raise RuntimeError("The accepted task used different inputs.")
        job_id = saved["id"]
    else:
        if intent.exists():
            raise RuntimeError("An earlier submission needs reconciliation.")
        balance = runway.api("/organization")["creditBalance"]
        credits = 30 * request["duration"]
        if balance < credits:
            raise RuntimeError(f"Runway balance is {balance} credits; {credits} are required.")
        trailer.core.write(intent.name, {
            "request_sha256": request_sha, "source_sha256": manifest["source"]["sha256"],
            "endpoint": endpoint, "reference_images": manifest["runway"]["reference_images"],
            "quoted_credits": credits, "available_credits": balance, **request,
        })
        trailer.checkpoint("Record approved X-TREK still-image submission", intent.name)
        job_id = runway.api(endpoint, body)["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_sha})
        trailer.checkpoint("Record the single accepted X-TREK still-image generation", receipt.name)
    native = OUT / "Tasman-Bloqueo-Diferencial-frames-12s.mp4"
    runway.download(job_id, native)
    trailer.core.write("native-metadata.json", trailer.stream_info(native))
    trailer.checkpoint("Archive the X-TREK take generated from approved stills",
                       native.name, "native-metadata.json", "runway-result.json")


if __name__ == "__main__":
    main()
