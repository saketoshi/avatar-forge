"""Downloads the models make_head.py needs (about 2 GB) and checks each against a fixed SHA-256."""
import hashlib, os, urllib.request
from pathlib import Path

HF = "https://huggingface.co/"
GNM, GMR, GLR = (HF + r for r in (
    "google/gnm-v4/resolve/8d61589a34a9d2edbaf29a36bf280421f3aab632/v4_0/", "google/gmr-v4/resolve/d035e2875e132e7b82924862c5e05974b041364c/v4_0/tflite/gmr_head/",
    "google/glr-v4/resolve/e7139c988ea7c1c6f0fc481fc0a5d7198f0f217a/v4_0/tflite/glr_head_small/"))
FILES = {
    "gnm_head.npz": (GNM + "gnm_head.npz", "89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44"),
    "gnm_openxr_head.npz": (GNM + "gnm_openxr_head.npz", "92b12b276fa9612c529ff58ff68847691ba31ec3551f498f8f7e32a5dc544229"),
    "gmr/metadata.json": (GMR + "metadata.json", "2f5a27643cbf29a6d534668f2228aa8b86e2d701e61c9c78d19225025dad15e8"),
    "gmr/model.tflite": (GMR + "model.tflite", "6ad55f8ce0404940b7ac1da758ec7a663f7b433de20f6d3146c41506ddf7e877"),
    "glr/metadata.json": (GLR + "metadata.json", "6e3426d4e9d84eeef0fc6fd29b00ed01ce7ea57d7da85e729a00c16bf41102b2"),
    "glr/model.tflite": (GLR + "model.tflite", "3bc19356b095dd4973e9781c771eb0838787f7dc5c3e1544b56c7670d01cb174"),
    "selfie_multiclass.tflite": ("https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite", "c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0"),
    "depth_anything_v2_small.onnx": (HF + "onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx", "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c"),
}


def digest(path):
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


if __name__ == "__main__":
    folder = Path(os.environ.get("HEAD3D_MODELS", Path(__file__).parent / ".cache"))
    for name, (url, expected) in FILES.items():
        path = folder / name
        if path.exists() and digest(path) == expected:
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_name(path.name + ".part")
        print("downloading", name, flush=True)
        urllib.request.urlretrieve(url, part)
        if digest(part) != expected:
            part.unlink()
            raise SystemExit(f"{name}: the file from {url} is not the expected one")
        part.replace(path)
    print("models are ready in", folder)
