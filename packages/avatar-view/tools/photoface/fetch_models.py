"""Downloads LivePortrait's code and the models make_photoface.py needs (about 550 MB), each at a fixed version."""
import hashlib, io, os, tarfile, urllib.request
from pathlib import Path

COMMIT = "9b294b3d0536135442ea73cb01e6cb3ca7029dd3"
CODE = f"https://codeload.github.com/KlingTeam/LivePortrait/tar.gz/{COMMIT}"
HF = "https://huggingface.co/KlingTeam/LivePortrait/resolve/82a4fa6735ca58432b6ce39301b4b9ee066dea47/liveportrait/"
FILES = {
    "appearance_feature_extractor.pth": (HF + "base_models/appearance_feature_extractor.pth", "5279bb8654293dbdf327030b397f107237dd9212fb11dd75b83dfb635211ceb5"),
    "motion_extractor.pth": (HF + "base_models/motion_extractor.pth", "251e6a94ad667a1d0c69526d292677165110ef7f0cf0f6d199f0e414e8aa0ca5"),
    "spade_generator.pth": (HF + "base_models/spade_generator.pth", "4780afc7909a9f84e24c01d73b31a555ef651521a1fe3b2429bd04534d992aee"),
    "warping_module.pth": (HF + "base_models/warping_module.pth", "2f61a6f265fe344f14132364859a78bdbbc2068577170693da57fb96d636e282"),
    "stitching_retargeting_module.pth": (HF + "retargeting_models/stitching_retargeting_module.pth", "3652d5a3f95099141a56986aaddec92fadf0a73c87a20fac9a2c07c32b28b611"),
    "face_landmarker.task": ("https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"),
}


def digest(path):
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


if __name__ == "__main__":
    folder = Path(os.environ.get("PHOTOFACE_MODELS", Path(__file__).parent / ".cache"))
    folder.mkdir(parents=True, exist_ok=True)
    if not (folder / f"LivePortrait-{COMMIT}").exists():
        print("downloading the code of LivePortrait", flush=True)
        with tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(CODE).read())) as archive:
            keep = [m for m in archive if m.isfile() and (m.name.split("/")[1:2] == ["src"] or m.name.endswith("/LICENSE")) and m.size < 1_000_000]
            archive.extractall(folder, members=keep, filter="data")
    for name, (url, expected) in FILES.items():
        path = folder / name
        if path.exists() and digest(path) == expected:
            continue
        part = path.with_name(path.name + ".part")
        print("downloading", name, flush=True)
        urllib.request.urlretrieve(url, part)
        if digest(part) != expected:
            part.unlink()
            raise SystemExit(f"{name}: the file from {url} is not the expected one")
        part.replace(path)
    print("models are ready in", folder)
