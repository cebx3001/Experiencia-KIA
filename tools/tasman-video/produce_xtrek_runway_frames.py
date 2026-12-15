"""Generate one X-TREK take from stills extracted from the approved video."""
import hashlib
import json
import os
import sys

import produce_trailer_caravan as trailer
import produce_trailer_runway as runway

OUT = trailer.ROOT / "docs/tasman/video/xtrek/differential-lock-frames"
if sys.argv[1:] == ["--studio-anchors"]:
    OUT = OUT.with_name("differential-lock-studio-anchors")


def load_request():
    manifest = json.loads((OUT / "referencias.json").read_text())
    config = manifest["runway"]
    endpoint = config["endpoint"]
    anchors = endpoint == "/image_to_video"
    asset_key = "frame_images" if anchors else "reference_images"
    references = []
    for ref in config[asset_key]:
        path = OUT / ref["path"]
        if trailer.core.digest(path) != ref["sha256"]:
            raise RuntimeError(f"Reference frame changed: {path.name}")
        image = {"uri": trailer.core.media(path, "image")["image_url"]["url"]}
        if anchors:
            image["position"] = ref["position"]
        references.append(image)
    if anchors:
        if [frame["position"] for frame in references] != ["first", "last"] or references[0]["uri"] != references[1]["uri"]:
            raise RuntimeError("The same approved master is required at both ends.")
        input_field = "promptImage"
    elif endpoint == "/text_to_video" and len(references) == 4:
        input_field = "references"
    else:
        raise RuntimeError("Expected the approved studio anchors or four visual references.")
    request = {key: config[key] for key in ("model", "duration", "ratio", "seed", "audio")}
    request["promptText"] = (OUT / manifest["prompt_file"]).read_text().strip()
    return manifest, endpoint, request, {**request, input_field: references}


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
            "endpoint": endpoint,
            "image_inputs": manifest["runway"].get("frame_images", manifest["runway"].get("reference_images")),
            "quoted_credits": credits, "available_credits": balance, **request,
        })
        trailer.checkpoint("Record approved X-TREK still-image submission", intent.name)
        job_id = runway.api(endpoint, body)["id"]
        trailer.core.write(receipt.name, {"id": job_id, "request_sha256": request_sha})
        trailer.checkpoint("Record the single accepted X-TREK still-image generation", receipt.name)
    native = OUT / manifest.get("native_filename", "Tasman-Bloqueo-Diferencial-frames-12s.mp4")
    runway.download(job_id, native)
    trailer.core.write("native-metadata.json", trailer.stream_info(native))
    trailer.checkpoint("Archive the X-TREK take generated from approved stills",
                       native.name, "native-metadata.json", "runway-result.json")


if __name__ == "__main__":
    main()
