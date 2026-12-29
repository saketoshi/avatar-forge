#!/usr/bin/env python3
"""Turns one front-facing picture into a photo-like face that talks, blinks, smiles and turns a little.

  python make_photoface.py portrait.png -o face.json --name "Name" --license MIT

LivePortrait (MIT) redraws the picture for every mouth shape, eyelid position and expression, from the front and
with the head turned to both sides. The browser only blends the finished pictures, so nobody who talks to the character needs a GPU.
The picture must show an invented person, or yourself. Run fetch_models.py first.
"""
import argparse, base64, io, json, os, sys, time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

MODELS = Path(os.environ.get("PHOTOFACE_MODELS", Path(__file__).parent / ".cache"))
SIDE = 512  # what the generator draws
OPEN = [0, 0.13, 0.27, 0.43, 0.61, 0.8, 1]  # how far the mouth is open
WIDE = [-1, -0.5, 0, 0.5, 1]  # rounded lips ... spread lips
SHUT = [0, 0.26, 0.52, 0.78, 1.05]  # eyelids
LOOK_X, LOOK_Y = [-1, -0.5, 0, 0.5, 1], [-1, 0, 1]
SIDES = [-30, -20, -10, 10, 20, 30]  # the head also drawn turned this many degrees, with fewer shapes than from the front
SIDE_OPEN, SIDE_WIDE, SIDE_SHUT, SIDE_LOOK = [0, 0.4, 1], [-1, 0, 1], [0, 0.5, 1.05], [-1, 0, 1]
TURN = {"yaw": 6.0, "pitch": 5.0, "roll": 5.0}  # degrees; the browser scales the movement between and slightly beyond
FIELD = 128
MARGIN = 5  # cells drawn around a part and thrown away, since the network looks at the surroundings


def moved(*parts):
    """Movement of single key points of the model: (point, axis, amount)."""
    import torch
    out = torch.zeros(1, 21, 3)
    for point, axis, amount in parts:
        out[0, point, axis] += amount
    return out


def mouth(opening, width):
    jaw = 2.2 * opening
    round_, spread = max(-width, 0) * min(1, opening / OPEN[1]), max(width, 0) * min(1, opening / OPEN[1])
    return moved((19, 1, 0.0225 * jaw), (14, 1, 0.004 * jaw + 0.022 * round_), (20, 2, 0.012 * round_), (20, 1, -0.010 * spread))


MOODS = {"plain": lambda: moved(), "smile": lambda: moved((14, 1, -0.013), (3, 1, -0.003), (7, 1, -0.003)), "down": lambda: moved((14, 1, 0.012))}
BROWS = {
    "neutral": (lambda: moved(), 0),
    "happy": (lambda: moved((13, 1, -0.0035), (16, 1, -0.0035), (3, 1, -0.0045), (7, 1, -0.0045), (1, 1, 0.003), (2, 1, -0.003)), 0),
    "sad": (lambda: moved((1, 0, 0.009), (2, 0, -0.009), (2, 1, -0.004)), 0.12),
    "angry": (lambda: moved((1, 0, 0.015), (2, 0, -0.015), (1, 1, -0.0045), (2, 1, 0.0045)), 0.05),
    "surprised": (lambda: moved((1, 1, 0.013), (2, 1, -0.013)), -0.3),
}


def gaze(x, y):
    x, y = 8 * x, 8 * y
    a, b = (0.0007, 0.001) if x > 0 else (0.001, 0.0007)
    return moved((11, 0, x * a), (15, 0, x * b), (11, 1, -0.0005 * y), (15, 1, -0.0005 * y), (13, 1, -0.00015 * y), (16, 1, -0.00015 * y))


def quick_conv3d(conv):
    """The same convolution by Fourier transform. The 7 x 7 x 7 one of LivePortrait takes a quarter of the time this way."""
    import torch
    depth, side, k = 16, 64, 7
    size = (20, 70, 70)  # at least input + 3, so that what wraps around falls outside the part that is kept
    kernel = torch.zeros(conv.out_channels, conv.in_channels, *size)
    kernel[:, :, :k, :k, :k] = conv.weight.float().flip(2, 3, 4)
    kernel = torch.fft.rfftn(kernel, dim=(2, 3, 4)).permute(2, 3, 4, 0, 1).contiguous()
    offset = conv.bias.float()[:, None, None, None]

    class Quick(torch.nn.Module):
        def forward(self, x):
            x = torch.fft.rfftn(x[0].float(), s=size, dim=(1, 2, 3)).permute(1, 2, 3, 0).unsqueeze(-1)
            y = torch.fft.irfftn(torch.matmul(kernel, x)[..., 0].permute(3, 0, 1, 2), s=size, dim=(1, 2, 3))
            return (y[:, 3:3 + depth, 3:3 + side, 3:3 + side] + offset)[None]
    return Quick()


def part_norm():
    """Instance normalization for drawing a part of a picture alone.

    It needs the mean and spread of the whole picture, and the eyes in particular come out wrong without them. Outside
    the part nothing changes, so they follow from the whole resting picture plus what changed inside the part."""
    import torch

    class Norm(torch.nn.Module):
        mode, share = "whole", 1.0  # "whole", then "rest" (the same picture, only the part), then "part"

        def forward(self, x):
            y = x.float()
            mean, square = y.mean((2, 3), keepdim=True), (y * y).mean((2, 3), keepdim=True)
            if self.mode == "whole":
                self.whole = mean, square
            elif self.mode == "rest":
                self.inside = mean, square
                mean, square = self.whole
            else:
                mean, square = (w + self.share * (now - before) for w, now, before in zip(self.whole, (mean, square), self.inside))
            return (x - mean.to(x.dtype)) * ((square - mean * mean).clamp_min(0) + 1e-5).rsqrt().to(x.dtype)
    return Norm()


class Painter:
    """The parts of LivePortrait that redraw one picture."""

    def __init__(self, image, eye):
        import torch, yaml
        root = next(MODELS.glob("LivePortrait-*"))
        sys.path.insert(0, str(root))
        from src.utils.camera import get_rotation_matrix, headpose_pred_to_degree
        from src.utils.helper import load_model
        self.torch, self.rotation = torch, get_rotation_matrix
        torch.set_grad_enabled(False)
        config = yaml.safe_load((root / "src/config/models.yaml").read_text())
        load = lambda name: load_model(str(MODELS / f"{name}.pth"), config, "cpu", name)
        x = torch.from_numpy(cv2.resize(image, (256, 256), interpolation=cv2.INTER_AREA)[None].astype(np.float32) / 255).permute(0, 3, 1, 2)
        self.feature, seen = load("appearance_feature_extractor")(x), load("motion_extractor")(x)
        self.warp, self.paint, self.small = load("warping_module"), load("spade_generator"), load("stitching_retargeting_module")
        self.warp.dense_motion_network.mask = quick_conv3d(self.warp.dense_motion_network.mask)
        self.norms = []
        for part in self.paint.modules():
            if hasattr(part, "param_free_norm"):
                part.param_free_norm = part_norm()
                self.norms.append(part.param_free_norm)
        self.paint.bfloat16()
        self.pose = {k: headpose_pred_to_degree(seen[k]).reshape(1, 1) for k in TURN}
        self.points, self.face, self.scale = seen["kp"].reshape(1, 21, 3), seen["exp"].reshape(1, 21, 3), seen["scale"][..., None]
        self.shift = seen["t"].clone()
        self.shift[:, 2] = 0
        self.rest = self.place()
        # what closes this person's eyes, as found by the model's own eye network
        self.lids = self.small["eye"](torch.cat([self.rest.reshape(1, -1), torch.tensor([[eye, eye, 0.0]])], 1)).reshape(1, 21, 3)

    def place(self, move=0, shut=0, **turn):
        r = self.rotation(*(self.pose[k] + turn.get(k, 0) for k in ("pitch", "yaw", "roll")))
        x = self.scale * (self.points @ r + self.face + move) + self.shift[:, None]
        return x + self.lids * shut if shut else x

    def features(self, x):
        torch = self.torch
        d = self.small["stitching"](torch.cat([self.rest.reshape(1, -1), x.reshape(1, -1)], 1))  # keeps the shoulders where they are
        x = x + d[:, :63].reshape(1, 21, 3)
        x[..., :2] += d[:, None, 63:65]
        with torch.autocast("cpu", torch.bfloat16):
            return self.warp(self.feature, kp_source=self.rest, kp_driving=x)["out"].bfloat16()

    def pixels(self, features):
        return (self.paint(features)[0].float().permute(1, 2, 0).clamp(0, 1).numpy() * 255).round().astype(np.uint8)

    def draw(self, x):
        """A whole picture. The parts drawn after it are measured against it."""
        for norm in self.norms:
            norm.mode = "whole"
        return self.pixels(self.features(x))

    def parts(self, rest, canvas, area):
        """A function that draws only the area (x0, y0, x1, y1 in cells of 8 pixels) into copies of the canvas, the picture draw(rest) gave last."""
        x0, y0, x1, y1 = area
        a0, b0, a1, b1 = max(x0 - MARGIN, 0), max(y0 - MARGIN, 0), min(x1 + MARGIN, 64), min(y1 + MARGIN, 64)
        cut = lambda x: self.pixels(self.features(x)[:, :, b0:b1, a0:a1])
        for norm in self.norms:
            norm.mode, norm.share = "rest", (a1 - a0) * (b1 - b0) / 64 ** 2
        cut(rest)
        for norm in self.norms:
            norm.mode = "part"

        def draw(x):
            out, part = canvas.copy(), cut(x)
            out[y0 * 8:y1 * 8, x0 * 8:x1 * 8] = part[(y0 - b0) * 8:(y1 - b0) * 8, (x0 - a0) * 8:(x1 - a0) * 8]
            return out
        return draw


def landmarks(image):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    options = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(MODELS / "face_landmarker.task")))
    with vision.FaceLandmarker.create_from_options(options) as finder:
        found = finder.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=image)).face_landmarks
    if not found:
        raise SystemExit("no face found in the picture")
    return np.array([[p.x * image.shape[1], p.y * image.shape[0]] for p in found[0]])


def frame(image):
    """Cuts the square the model likes: the face about 2.3 times into it, a little below the middle."""
    p = landmarks(image)
    h, w = image.shape[:2]
    size = np.ptp(p, axis=0).max()
    side = int(min(h, w, size * 2.3))
    x, y = (p.min(0) + p.max(0)) / 2 - [side / 2, side / 2 + 0.06 * side]
    x, y = int(np.clip(x, 0, w - side)), int(np.clip(y, 0, h - side))
    if size < 0.3 * side:
        print("warning: the face is small in the picture; the result will be soft")
    cut = cv2.resize(image[y:y + side, x:x + side], (SIDE, SIDE), interpolation=cv2.INTER_AREA if side > SIDE else cv2.INTER_CUBIC)
    p = (p - [x, y]) * SIDE / side
    gap = lambda a, b: np.linalg.norm(p[a] - p[b])
    eye = (gap(159, 145) / gap(33, 133) + gap(386, 374) / gap(362, 263)) / 2
    if gap(13, 14) / gap(78, 308) > 0.06:
        print("warning: the mouth is open in the picture; use one with the mouth closed")
    return cut, p, float(eye)


def bend(before, after):
    """Where each pixel of `after` was in `before`, as a smooth field."""
    grey = [cv2.cvtColor(a, cv2.COLOR_RGB2GRAY) for a in (after, before)]
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setVariationalRefinementAlpha(40)
    return cv2.GaussianBlur(flow.calc(*grey, None), (0, 0), 3)


def picture(array, quality=90):
    file = io.BytesIO()
    Image.fromarray(array).save(file, "WEBP", quality=quality, method=4)
    return "data:image/webp;base64," + base64.b64encode(file.getvalue()).decode()


def areas(points):
    """The cells in which the mouth pictures and the eye pictures can change, wide enough for the turned head."""
    x0, x1, (top, eyes, mouth, chin) = points[:, 0].min(), points[:, 0].max(), (points[list(i), 1].mean() for i in ((10,), (159, 145, 386, 374), (13, 14), (152,)))
    left, right = max(int((x0 - 0.2 * (x1 - x0)) // 8), 0), min(int(-(-(x1 + 0.2 * (x1 - x0)) // 8)), 64)
    cells = lambda a, b: (left, max(int(a // 8), 0), right, min(int(-(-b // 8)), 64))
    return cells(eyes, chin + 0.22 * (chin - top)), cells(top - 0.1 * (chin - top), mouth)


def box(frames, rest, area):
    """The rectangle in which these pictures differ from the resting face, inside the area that was drawn."""
    x0, y0, x1, y1 = (8 * v for v in area)
    change = np.max([np.abs(f[y0:y1, x0:x1].astype(np.int16) - rest[y0:y1, x0:x1]).max(-1) for f in frames], 0).astype(np.float32)
    ys, xs = np.nonzero(cv2.GaussianBlur(change, (0, 0), 3) > 9)
    return [int(v) for v in (max(x0 + xs.min() - 14, x0), max(y0 + ys.min() - 14, y0), min(x0 + xs.max() + 15, x1), min(y0 + ys.max() + 15, y1))]


def sheet(frames, area):
    x0, y0, x1, y1 = area
    columns = 4096 // (x1 - x0)
    tiles = [f[y0:y1, x0:x1] for f in frames]
    tiles += [tiles[0]] * (-len(tiles) % columns)
    return {"box": area, "columns": columns, "rows": len(tiles) // columns, "image": picture(np.vstack([np.hstack(tiles[i:i + columns]) for i in range(0, len(tiles), columns)]))}


def draw_view(painter, side, points, took):
    """The pictures of one direction of the head. All of them are measured against its resting picture."""
    draw = painter.draw
    place = lambda move=0, shut=0, yaw=0, **turn: painter.place(move, shut, yaw=side + yaw, **turn)
    open_, wide, shut, look_x, look_y = (SIDE_OPEN, SIDE_WIDE, SIDE_SHUT, SIDE_LOOK, SIDE_LOOK) if side else (OPEN, WIDE, SHUT, LOOK_X, LOOK_Y)
    low, high = areas(points)
    rest = draw(place())
    part = painter.parts(place(), rest, low)
    lower = [part(place(mood() + mouth(o, w))) for mood in MOODS.values() for o, w in [(0, 0)] + [(o, w) for o in open_[1:] for w in wide]]
    part = painter.parts(place(), rest, high)
    upper = [part(place(move(), lids + (1 - max(lids, 0)) * s if s else lids)) for move, lids in BROWS.values() for s in shut]
    look = [part(place(gaze(x, y))) if x or y else rest for y in look_y for x in look_x]
    fields = []
    for axis, degrees in TURN.items():
        plus, minus = (bend(rest, draw(place(**{axis: s * degrees}))) for s in (1, -1))
        fields += [(plus - minus) / 2, (plus + minus) / 2]  # the part that follows the angle, and the part that follows its square
    took(f"drew the head turned {side} degrees: {len(lower)} mouths, {len(upper) + len(look)} eyes")
    return {f"{side}/{k}": np.stack(v) for k, v in {"rest": rest, "lower": lower, "upper": upper, "look": look, "fields": fields}.items()}


def draw_all(portrait, sides, took):
    """Every picture the pack needs, drawn by the network (about 2 seconds each on four CPU cores)."""
    source, points, eye = frame(np.asarray(Image.open(portrait).convert("RGB")))
    painter = Painter(source, eye)
    took("saw the picture")
    drawn = {"source": source, "points": points}
    for side in [0, *sides]:
        drawn |= draw_view(painter, side, points, took)
    return drawn


def pack(drawn, opt):
    points = drawn["points"]
    centre = lambda *i: (points[list(i)].mean(0) / SIDE).round(4).tolist()
    low, high = areas(points)

    def view(side):
        rest, lower, upper, look, fields = (drawn[f"{side}/{k}"] for k in ("rest", "lower", "upper", "look", "fields"))
        open_, wide, shut, look_x, look_y = (SIDE_OPEN, SIDE_WIDE, SIDE_SHUT, SIDE_LOOK, SIDE_LOOK) if side else (OPEN, WIDE, SHUT, LOOK_X, LOOK_Y)
        small = np.stack([cv2.resize(f, (FIELD, FIELD), interpolation=cv2.INTER_AREA) for f in fields])
        # The mouth pictures count from below the eyes down, the eye pictures from the mouth up; the renderer blends between.
        return {
            "yaw": side, "rest": picture(rest, 95),
            "lower": {**sheet(lower, box(lower, rest, low)), "open": open_, "wide": wide, "moods": list(MOODS)},
            "upper": {**sheet(upper, box(upper, rest, high)), "shut": shut, "moods": list(BROWS)},
            "look": {**sheet(look, box(look, rest, high)), "x": look_x, "y": look_y},
            "turn": {"degrees": TURN, "size": FIELD, "scale": 64, "data": base64.b64encode(np.round(small * 64).astype("<i2").tobytes()).decode()},
        }

    sides = sorted(int(k.split("/")[0]) for k in drawn if k.endswith("/rest") and abs(int(k.split("/")[0])) <= opt.turn)
    return {
        "kind": "photoface", "name": opt.name, "width": SIDE, "height": SIDE,
        "base": picture(drawn["source"], 95), "views": [view(side) for side in sides],
        "landmarks": {"faceCenter": centre(1, 168), "mouth": centre(13, 14), "eyes": centre(159, 145, 386, 374), "chin": centre(152), "top": centre(10)},
        "meta": {"look": opt.look, "style": "photoreal", "license": opt.license, "tool": "packages/avatar-view/tools/photoface"},
    }


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("portrait")
    args.add_argument("-o", "--out", required=True)
    args.add_argument("--name", default="avatar")
    args.add_argument("--look", default="実写調", help="name shown in the page's list of looks")
    args.add_argument("--license", default="unknown", help="license of the picture, written into the package")
    args.add_argument("--frames", help="also keep the drawn pictures in this .npz file")
    args.add_argument("--reuse", action="store_true", help="do not draw; pack the pictures kept by --frames again")
    args.add_argument("--turn", type=int, choices=[0, 10, 20, 30], default=30, help="how far the head is drawn turned to each side; 0 takes under half the time. Look at the result: some people hold up to 30 degrees, others only to 20")
    opt = args.parse_args()
    started = time.time()
    took = lambda what: print(f"{time.time() - started:5.1f}s  {what}", flush=True)

    if opt.reuse:
        drawn = dict(np.load(opt.frames))
    else:
        drawn = draw_all(opt.portrait, [s for s in SIDES if abs(s) <= opt.turn], took)
        if opt.frames:
            np.savez(opt.frames, **drawn)
    Path(opt.out).write_text(json.dumps(pack(drawn, opt)))
    took(f"wrote {opt.out}, {Path(opt.out).stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
