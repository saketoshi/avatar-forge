"""One front-facing picture -> an avatar pack with a real 3D head (kind: head3d).

  python make_head.py portrait.png -o pack.json --name NAME

Runs on a CPU. No GPU, no Blender, no per-person training. Steps:
  1. see      landmarks (GLR), first guess of the head (GMR), hair/clothes/skin areas, relative depth
  2. fit      a GNM head to the landmarks: ridge-regularised Gauss-Newton in NumPy
  3. build    the picture on the head, eyeballs from the visible part of the iris, hair and clothes as a relief
Only a fictional person, or the user themselves, may be made into a head (see README.md).
"""
import argparse, base64, io, json, os, time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import sparse
from scipy.ndimage import distance_transform_edt as edt
from scipy.sparse.linalg import spsolve

MODELS = Path(os.environ.get("HEAD3D_MODELS", Path(__file__).parent / ".cache"))
HAIR, BODY, FACE, CLOTHES = 1, 2, 3, 4  # classes of the segmentation model; 0 is the background
FLIP = np.array([1.0, -1.0, -1.0])  # camera space (y down, z away) -> WebGL (y up, z towards the viewer)
EYE_SIZE = 128


def rodrigues(v):
    return cv2.Rodrigues(np.asarray(v, float).reshape(3, 1))[0]


# ---------------------------------------------------------------- 1. see

def areas_and_depth(image):
    import onnxruntime as ort
    from ai_edge_litert.interpreter import Interpreter
    h, w = image.shape[:2]
    side = max(h, w)
    square = np.full((side, side, 3), image[2:20, 2:20].mean((0, 1)), np.uint8)
    square[:h, :w] = image
    seg = Interpreter(str(MODELS / "selfie_multiclass.tflite"), num_threads=os.cpu_count())
    seg.allocate_tensors()
    seg.set_tensor(seg.get_input_details()[0]["index"], (cv2.resize(square, (256, 256), interpolation=cv2.INTER_AREA)[None] / 255).astype(np.float32))
    seg.invoke()
    p = seg.get_tensor(seg.get_output_details()[0]["index"])[0]
    p = np.clip((p - 0.03) / 0.86, 0, 1)  # the model never goes below 0.017 or above about 0.92
    p /= p.sum(-1, keepdims=True)
    p = np.clip(np.dstack([cv2.resize(p[..., k], (side, side), interpolation=cv2.INTER_CUBIC)[:h, :w] for k in range(6)]), 0, 1)
    session = ort.InferenceSession(str(MODELS / "depth_anything_v2_small.onnx"))
    x = (cv2.resize(square, (518, 518), interpolation=cv2.INTER_AREA) / 255 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    depth = session.run(None, {session.get_inputs()[0].name: x.astype(np.float32).transpose(2, 0, 1)[None]})[0][0]
    return p, cv2.resize(depth, (side, side), interpolation=cv2.INTER_CUBIC)[:h, :w]


def first_guess(image):
    from gnm.prediction.predictors import gmr, landmarks
    from gnm.prediction.predictors.core import camera
    from gnm.prediction.predictors.detectors import iterative_detector
    h, w = image.shape[:2]
    glr = landmarks.LandmarkModel.from_custom_dir(MODELS / "glr")
    mesh = gmr.GMRModel.from_custom_dir(MODELS / "gmr", signature="inference_with_camera_to_image")
    boxes = iterative_detector.IterativeDetector(model=glr).predict_from_image(image)
    if not len(boxes):
        raise SystemExit("no face found in the picture")
    seen = glr.predict_from_image(image, roi=glr.roi_from_box(boxes[0]))
    points = np.asarray(seen.image_coordinates[0], float)
    sigma = np.asarray(seen.image_sigmas[0], float).reshape(len(points), -1).mean(1)
    lens = camera.PinholeIntrinsics.from_image_sizes([(w, h)])
    roi = mesh.roi_from_box(boxes[0])
    guess = mesh.predict_from_rois([image], [roi], camera_to_image=lens.crop([roi]))
    params = {k: np.array(getattr(guess, k)[0], float) for k in ("identity", "expression", "rotations", "translation")}
    index = json.loads((MODELS / "glr/metadata.json").read_text())["signatures"][0]["tasks"][0]["landmarks"]["landmark_indices"]
    return params, points, sigma, np.array(index)


# ---------------------------------------------------------------- 2. fit

def bone_rotations(gnm, rotations):
    out = []
    for j, parent in enumerate(gnm.joint_parent_indices):
        r = rodrigues(rotations[j])
        out.append(r if parent < 0 else out[parent] @ r)
    return np.array(out)


def fit(gnm, params, points, sigma, index, focal, centre, steps=7):
    """Moves identity, expression and pose until the head's landmarks fall on those of the picture."""
    p = {k: v.copy() for k, v in params.items()}
    start_i, start_e = p["identity"].copy(), p["expression"].copy()
    ni, ne = len(start_i), len(start_e)
    basis = np.concatenate([gnm.vertex_identity_basis[:, index], gnm.expression_basis[:, index]]).astype(float)
    skin = np.asarray(gnm.skinning_weights, float)
    skin = (skin if skin.shape[0] > 4 else skin.T)[index]
    trust = 1 / np.clip(sigma / np.median(sigma), 0.5, 4)
    prior = np.r_[np.full(ni, 3.0), np.full(ne, 2.0)]
    here = lambda: np.asarray(gnm(**p), float)[index]
    miss = lambda v: points - (v[:, :2] / v[:, 2:] * focal + centre)
    for step in range(steps):
        v = here()
        turn = np.einsum("vj,jab->vab", skin, bone_rotations(gnm, p["rotations"]))
        moves = np.einsum("vab,kvb->kva", turn, basis)
        axes, mid = np.eye(3), v.mean(0)
        rigid = np.stack([np.cross(axes[k], v - mid) for k in range(3)] + [np.broadcast_to(axes[k], v.shape) for k in range(3)])
        moves = np.concatenate([moves, rigid])
        z = v[:, 2]
        jac = np.stack([focal[k] * (moves[..., k] / z - v[:, k] * moves[..., 2] / z**2) for k in range(2)], -1) * trust[:, None]
        jac = jac.reshape(len(jac), -1).T
        damp = np.r_[prior * (2 if step < 3 else 1), np.full(6, 1e-6)]
        so_far = np.r_[p["identity"] - start_i, p["expression"] - start_e, np.zeros(6)]
        d = np.linalg.solve(jac.T @ jac + np.diag(damp), jac.T @ (miss(v) * trust[:, None]).ravel() - damp * so_far)
        p["identity"] += d[:ni]
        p["expression"] += d[ni:ni + ne]
        middle = here().mean(0)
        p["rotations"][0] = cv2.Rodrigues(rodrigues(d[-6:-3]) @ rodrigues(p["rotations"][0]))[0].ravel()
        p["translation"] += middle + d[-3:] - here().mean(0)
    return p, float(np.abs(miss(here())).mean())


# ---------------------------------------------------------------- 3. build

def rasterise(triangles, uv, depth, h, w):
    """Nearest depth and triangle number per pixel."""
    near, which = np.full((h, w), np.inf), np.full((h, w), -1)
    for k, t in enumerate(triangles):
        a, b, c = uv[t]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int), [w - 1, h - 1])
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if (hi < lo).any() or abs(den) < 1e-9:
            continue
        yy, xx = np.mgrid[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        l0 = ((b[1] - c[1]) * (xx - c[0]) + (c[0] - b[0]) * (yy - c[1])) / den
        l1 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / den
        l2 = 1 - l0 - l1
        z = l0 * depth[t[0]] + l1 * depth[t[1]] + l2 * depth[t[2]]
        box = np.s_[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        m = (l0 >= -1e-3) & (l1 >= -1e-3) & (l2 >= -1e-3) & (z < near[box])
        near[box][m] = z[m]
        which[box][m] = k
    return near, which


def spread(values, trusted, triangles, default):
    """Fills the colour of points the picture does not show from their neighbours on the head."""
    n = len(values)
    edges = np.vstack([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])
    links = sparse.coo_matrix((np.ones(len(edges) * 2), (np.r_[edges[:, 0], edges[:, 1]], np.r_[edges[:, 1], edges[:, 0]])), (n, n)).tocsr()
    links.data[:] = 1
    hold = trusted * 5.0
    system = (sparse.diags(np.asarray(links.sum(1)).ravel()) - links + sparse.diags(hold + 1e-6)).tocsc()
    return np.stack([spsolve(system, hold * values[:, k] + 1e-6 * default[k]) for k in range(3)], 1)


def nearest(mask):
    """For every pixel, the nearest pixel where mask is true."""
    return tuple(edt(~mask, return_distances=False, return_indices=True))


def eyeball(image, project, which, triangles, vertices, parts, side, centre):
    """A front view of the whole iris. What the lids hide takes the average colour at the same distance from the pupil."""
    mine, iris = parts[side] & parts["eye_interiors"], parts[side] & parts["irises"]
    axis = vertices[iris].mean(0) - centre
    axis /= np.linalg.norm(axis)
    radius = np.linalg.norm(vertices[mine] - centre, axis=1).max()
    right = np.cross([0, 1, 0], axis)
    right /= np.linalg.norm(right)
    down = np.cross(axis, right)
    gx, gy = np.meshgrid(*[np.linspace(-1, 1, EYE_SIZE)] * 2)
    r = np.hypot(gx, gy)
    at = project(centre + radius * (gx[..., None] * right + gy[..., None] * down + np.sqrt(np.clip(1 - r**2, 0, 1))[..., None] * axis)).astype(np.float32)
    picked = cv2.remap(image, at[..., 0], at[..., 1], cv2.INTER_CUBIC).astype(np.float32)
    open_ = cv2.erode(np.isin(which, np.flatnonzero(mine[triangles].all(1))).astype(np.uint8), np.ones((3, 3), np.uint8))
    seen = (cv2.remap(open_.astype(np.float32), at[..., 0], at[..., 1], cv2.INTER_LINEAR) > 0.95) & (r < 0.98)
    rel = vertices[iris] - centre
    edge = np.linalg.norm(rel - (rel @ axis)[:, None] * axis, axis=1).max() / radius
    white = picked[seen & (r > edge * 1.15)]
    level = np.clip(np.percentile(white, 70, axis=0).mean() if len(white) > 20 else 199, 150, 215)
    white = level * np.array([1.02, 0.995, 0.985])
    full, ring = picked.copy(), (r * 40).astype(int)
    for b in range(ring.max() + 1):
        here = ring == b
        known = here & seen
        full[here & ~seen] = np.median(picked[known], 0) if known.sum() > 5 and b / 40 < edge * 1.1 else white
    keep = (cv2.GaussianBlur(seen.astype(np.float32), (0, 0), 1.2) * seen)[..., None]
    full = full * keep + cv2.GaussianBlur(full, (0, 0), 1.5) * (1 - keep)
    offset = (vertices - centre) / radius
    return full.clip(0, 255).astype(np.uint8), np.c_[offset @ right, offset @ down] * 0.5 + 0.5


def b64(array, kind):
    return base64.b64encode(np.ascontiguousarray(array, kind).tobytes()).decode()


def picture(array, form, **how):
    out = io.BytesIO()
    Image.fromarray(array).save(out, form, **how)
    return f"data:image/{form.lower()};base64,{base64.b64encode(out.getvalue()).decode()}"


def cutout(points, uv, weight, triangles, image):
    return {"pos": b64(points * FLIP, "<f4"), "uv": b64(uv, "<f4"), "w": b64(weight, "<f4"), "tri": b64(triangles, "<u4"), "image": image}


def grid(h, w, step, overrun=0):
    y, x = np.meshgrid(np.arange(0, h + overrun, step), np.arange(0, w + overrun, step), indexing="ij")
    n = np.arange(y.size).reshape(y.shape)
    return y, x, np.stack([n[:-1, :-1], n[1:, :-1], n[:-1, 1:], n[1:, 1:]], -1).reshape(-1, 4)


def halves(quads):
    return np.vstack([quads[:, [0, 1, 2]], quads[:, [2, 1, 3]]])


def without_holes(image, background, hair, face, clothes):
    """Black hair and black clothes are often taken for the wall. The wall is what can be reached from the top corners without crossing an edge."""
    h, w = background.shape
    soft = cv2.GaussianBlur(image, (0, 0), w / 400)
    reached = np.zeros((h + 2, w + 2), np.uint8)
    for corner in ((2, 2), (w - 3, 2)):
        if background[corner[1], corner[0]] > 0.9:
            cv2.floodFill(soft.copy(), reached, corner, 0, (4, 4, 4), (4, 4, 4), 4 | cv2.FLOODFILL_MASK_ONLY | (1 << 8))
    wall = cv2.morphologyEx(reached[1:-1, 1:-1], cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    plain = cv2.erode((wall & (background > 0.97)).astype(np.uint8), np.ones((15, 15), np.uint8), borderValue=1) > 0
    if not plain.any():
        return background, hair, clothes
    other = np.clip((np.abs(image.astype(float) - image[nearest(plain)]).max(-1) - 40) / 40, 0, 1) * ~wall
    other = np.where((background < 0.97) & ~wall, 1, other)
    taken = background * other
    low = np.arange(h)[:, None] > np.flatnonzero((face > 0.5).sum(1) > w * 0.03).max(initial=0)
    beside = (hair >= 0.3)[nearest(background < 0.3)] & ~(low & (background > 0.97))
    worn = low | (clothes >= 0.3)[nearest(background < 0.7)]  # a long beard reaches below the shoulders
    return background - taken, hair + taken * beside, clothes + taken * (~beside & worn)


def build(gnm, shapes, params, focal, centre, image, areas, disparity, name):
    h, w = image.shape[:2]
    vertices = np.asarray(gnm(**params), float)
    parts = {n: np.asarray(gnm.vertex_groups[i]) > 0.5 for i, n in enumerate(gnm.vertex_group_names)}
    project = lambda p: p[..., :2] / p[..., 2:] * focal + centre
    uv = project(vertices)
    at_points = lambda picture_: cv2.remap(np.asarray(picture_, np.float32), uv[:, 0].astype(np.float32)[:, None], uv[:, 1].astype(np.float32)[:, None], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[:, 0]
    background, hair, _, face, clothes = [areas[..., k] for k in range(5)]
    background, hair, clothes = without_holes(image, background, hair, face, clothes)
    rows = np.arange(h)[:, None]
    skin_part, lining = parts["skin"], parts["mouth_sock"] | parts["eye_sockets"]
    triangles = np.asarray(gnm.triangles)
    triangles = triangles[~parts["eye_exteriors"][triangles].any(1)]  # the cornea is not drawn

    # joints and per-point rotation of the fitted head
    turn = bone_rotations(gnm, params["rotations"])
    weights = np.asarray(gnm.skinning_weights, float)
    weights = weights if weights.shape[0] > 4 else weights.T
    rest = gnm.template_joint_positions + np.tensordot(params["identity"], gnm.joint_identity_basis, 1)
    joints = []
    for j, parent in enumerate(gnm.joint_parent_indices):
        joints.append(rest[j] if parent < 0 else joints[parent] + turn[parent] @ (rest[j] - rest[parent]))
    joints = np.array(joints) + params["translation"]
    point_turn = np.einsum("vj,jab->vab", weights, turn)

    # which points the picture shows, and how squarely
    near, which = rasterise(triangles, uv, vertices[:, 2], h, w)
    covered = np.isfinite(near)
    normals = np.zeros_like(vertices)
    flat = np.cross(vertices[triangles[:, 1]] - vertices[triangles[:, 0]], vertices[triangles[:, 2]] - vertices[triangles[:, 0]])
    for k in range(3):
        np.add.at(normals, triangles[:, k], flat)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-12
    facing = -(normals * vertices).sum(1) / np.linalg.norm(vertices, axis=1)
    if np.median(facing[parts["forehead_region"]]) < 0:
        normals, facing = -normals, -facing
    inside = (uv > 0).all(1) & (uv[:, 0] < w - 1) & (uv[:, 1] < h - 1)
    seen = inside & (vertices[:, 2] < at_points(np.where(covered, near, 0.5)) + 0.004)
    seen = seen * np.clip((facing - 0.12) / 0.25, 0, 1) * np.clip((at_points(1 - background - clothes) - 0.5) * 3, 0, 1)
    seen[~skin_part | lining] = 0

    # colours of what it does not show
    smooth = at_points(cv2.bilateralFilter(image, 7, 30, 5)).astype(float)
    fill = spread(smooth, seen > 0.7, triangles, np.median(smooth[parts["forehead_region"]], 0))
    ear_z, ear_y = np.median(vertices[parts["ears"], 2]), vertices[parts["ears"], 1].max()
    has_hair = (hair > 0.8).sum() > 500
    if has_hair:
        hair_colour = np.median(image[hair > 0.8], 0)
        scalp = skin_part & ~parts["ears"] & (vertices[:, 2] > ear_z - 0.012) & (vertices[:, 1] < ear_y - 0.012)
        fill[scalp] = fill[scalp] * 0.1 + hair_colour * 0.72
    lips = parts["upper_lip"] | parts["lower_lip"]
    if (lips & (seen > 0.7)).any():  # the inner side of the lips comes out in a smile
        fill[lips & (seen <= 0.7)] = np.median(smooth[lips & (seen > 0.7)], 0) * 0.85
    fill[parts["mouth_sock"]] = [70, 24, 24]
    fill[parts["gums"]] = [165, 90, 88]
    fill[parts["teeth"]] = [232, 224, 210]
    fill[parts["teeth"] & parts["lower_teeth_and_gums"]] = [196, 186, 172]
    fill[parts["tongue"]] = [170, 86, 84]

    part = np.zeros(len(vertices), np.uint8)
    part[parts["mouth_sock"] | parts["teeth"] | parts["gums"] | parts["tongue"]] = 1
    eyes, eye_uv = [], np.zeros((len(vertices), 2))
    for number, (side, joint) in enumerate((("left_eye", 2), ("right_eye", 3)), 2):
        part[parts[side]] = number
        texture, where = eyeball(image, project, which, triangles, vertices, parts, side, joints[joint])
        eyes.append(picture(texture, "PNG"))
        eye_uv[parts[side]] = where[parts[side]]

    # the bust of the head model is dropped where clothes hide it
    chin = uv[parts["chin_region"], 1].max()
    dressed = np.maximum(clothes, background * (rows > chin)) > 0.6
    dressed = cv2.erode(dressed.astype(np.uint8), np.ones((2 * (w // 50) + 1,) * 2, np.uint8))
    dropped = skin_part & ((at_points(dressed) > 0.5) | (uv[:, 1] > h - 2))
    kept = triangles[~dropped[triangles].all(1)]

    # the wall behind, and a soft outline
    clear = cv2.erode((background > 0.95).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    if not clear.any():
        raise SystemExit("the picture needs a plain background around the person")
    wall = cv2.GaussianBlur(image[nearest(clear)].astype(np.float32), (0, 0), w / 40)
    person = 1 - background
    difference = np.abs(image.astype(np.float32) - np.where(clear[..., None], image, wall)).max(-1)
    outline = (edt(person < 0.5) < w * 0.03) & (edt(person >= 0.5) < w * 0.02)
    key = np.clip((difference - 6) / 30, 0, 1) * (person > 0.03)
    inner = (hair > 0.9) & (edt(person >= 0.5) > w * 0.02)
    if inner.any() and np.quantile(difference[inner], 0.1) < 36:  # fair hair on a pale wall: colour alone cannot tell them apart
        key = np.maximum(key, np.clip((edt(person >= 0.5) / w - 0.003) / 0.006, 0, 1))
    alpha = np.where(outline, np.maximum(np.clip((person - 0.5) * 4, 0, 1) * (hair < 0.3), key), person > 0.5)
    alpha = cv2.GaussianBlur(alpha.astype(np.float32), (0, 0), 0.6)
    beyond = cv2.dilate((~covered).astype(np.uint8), np.ones((3, 3))) > 0
    relief_alpha = alpha * np.where(beyond, 1, np.clip((hair + clothes - 0.35) * 3.3, 0, 1))

    # depth of hair and clothes: relative depth, scaled so that the face agrees with the head
    agree = skin_part & (seen > 0.8) & (at_points(face) > 0.9)
    a, b = np.linalg.lstsq(np.c_[at_points(disparity)[agree], np.ones(agree.sum())], 1 / vertices[agree, 2], rcond=None)[0]
    z = 1 / np.clip(a * disparity + b, 1.0, 5.0)
    depth = np.where(covered, near, 1.0)
    from_edge = edt(alpha > 0.5)
    z = z + np.where(hair > clothes, 0.05, 0.03) * (1 - np.clip(from_edge / (w * 0.05), 0, 1)) ** 2
    rim = ~covered & (clothes < 0.5) & (hair < 0.5) & (edt(~covered) < w * 0.03)
    z = np.where(rim, depth[nearest(covered)], z)
    z = np.where(covered, np.minimum(z, cv2.erode(depth.astype(np.float32), np.ones((5, 5))) - 0.003), z)
    z = cv2.bilateralFilter(z.astype(np.float32), 9, 0.02, 4)
    with_head = (hair >= clothes) & ~((clothes > 0.3) | ((rows > chin + h * 0.12) & (hair < 0.3)))
    z = np.where(with_head & (cv2.GaussianBlur(hair, (0, 0), 3) > 0.05), np.minimum(z, ear_z + 0.05), z)
    safe = from_edge > w * 0.012
    z = np.where(safe, z, z[nearest(safe)])
    soft = np.clip(1 - from_edge / (w * 0.035), 0, 1)
    z = z * (1 - soft) + cv2.GaussianBlur(z.astype(np.float32), (0, 0), w / 110) * soft

    shoulder = chin + (h - chin) * 0.35
    follow = lambda y: np.clip((shoulder - y) / (shoulder - (chin - h * 0.05)), 0, 1)
    lift = lambda y, x, d: np.stack([(x - centre[0]) / focal[0] * d, (y - centre[1]) / focal[1] * d, d], -1).reshape(-1, 3)
    corner = lambda y, x: np.stack([(x + 0.5) / w, (y + 0.5) / h], -1).reshape(-1, 2)
    step = max(2, round(w / 256))
    gy, gx, quads = grid(h, w, step)
    used = cv2.dilate((relief_alpha > 0.01).astype(np.uint8), np.ones((2 * step + 1,) * 2, np.uint8))[gy, gx].ravel() > 0
    quads = quads[used[quads].any(1)]
    points = lift(gy, gx, z[gy, gx])
    torn = np.where((hair[gy, gx].ravel()[quads] > 0.3).any(1), 0.022, 0.05)  # do not stretch hair across a gap in depth
    faces = halves(quads[np.ptp(points[:, 2][quads], axis=1) < torn])
    use, faces = np.unique(faces, return_inverse=True)

    thin = np.clip(alpha, 0.15, 1)[..., None]
    colours = np.where(outline[..., None], np.clip((image - (1 - thin) * wall) / thin, 0, 255), image).astype(np.uint8)
    plate = None
    if has_hair:
        fringe = (alpha < 0.97) & (hair > 0.3) & (clothes < 0.3) & outline
        strands = (from_edge >= w * 0.006) & (hair >= 0.5)
        colours[fringe] = image[nearest(strands)][fringe]
        plate = hair_plate(image, hair, alpha * (edt(clothes >= 0.3) < w * 0.014), np.where(relief_alpha > 0.3, z, 0), ear_z, follow, lift, corner)
    relief = cutout(points[use], corner(gy, gx)[use], (with_head[gy, gx] * follow(gy)).ravel()[use], faces.reshape(-1, 3), picture(np.dstack([colours, (relief_alpha * 255).clip(0, 255).astype(np.uint8)]), "WEBP", quality=92))

    # everything a point of a strip needs (colour, bones, movement) is copied from the tooth it stands behind
    copied, extra, strips = np.arange(len(vertices)), [vertices], [kept]
    for upper in (True, False):
        strip, source, faces = tooth_backing(vertices, parts["teeth"] & (parts["lower_teeth_and_gums"] != upper), upper)
        strips.append(faces + len(copied)); extra.append(strip); copied = np.r_[copied, source]
    shape_points = np.vstack(extra)

    morphs = []
    for i, shape in enumerate(shapes["expression_names"].tolist()):
        if shape.startswith(("eyes_look", "tongue_l", "tongue_r")):
            continue
        move = np.einsum("vab,vb->va", point_turn, shapes["expression_basis"][i].astype(float))[copied] * FLIP
        moved = np.flatnonzero(np.abs(move).max(1) > 2e-5)
        scale = np.abs(move).max() / 32767
        morphs.append({"name": shape, "s": float(scale), "i": b64(moved, "<u2"), "d": b64(np.round(move[moved] / scale), "<i2")})
    lips = vertices[parts["upper_lip"] | parts["lower_lip"], 2]
    nose = uv[parts["nose_region"]].mean(0)
    return {
        "kind": "head3d", "name": name, "width": w, "height": h, "base": picture(image, "JPEG", quality=93), "backdrop": picture(cv2.resize(wall, (64, max(1, 64 * h // w))).astype(np.uint8), "PNG"), "eyes": eyes,
        "landmarks": {"faceCenter": nose.tolist()}, "camera": {"f": list(map(float, focal)), "c": list(map(float, centre))},
        "head": {"pos": b64(shape_points * FLIP, "<f4"), "normal": b64(normals[copied] * FLIP, "<f4"), "uv": b64(uv[copied] / [w, h], "<f4"), "eyeuv": b64(eye_uv[copied], "<f4"), "skin": b64(weights[copied], "<f4"), "seen": b64(seen[copied], "<f4"),
                 "fill": b64(fill[copied].clip(0, 255), "u1"), "part": b64(part[copied], "u1"), "tri": b64(np.vstack(strips), "<u2"), "joints": (joints * FLIP).tolist(), "lipz": float(-lips.min()), "morphs": morphs},
        "relief": relief, "plate": plate,
    }


def tooth_backing(vertices, teeth, first, bins=28, rows=4):
    """A smooth strip just behind one row of teeth. The model's teeth are separate pegs, and without it the gaps show as black wedges."""
    index = np.flatnonzero(teeth)
    points = vertices[index]
    middle = np.array([np.median(points[:, 0]), points[:, 2].max()])
    angle = np.arctan2(points[:, 0] - middle[0], middle[1] - points[:, 2])
    radius = np.hypot(points[:, 0] - middle[0], middle[1] - points[:, 2])
    at = np.linspace(*np.quantile(angle, [0.02, 0.98]), bins)
    width = 1.5 * (at[1] - at[0])
    low, high, out = [], [], []
    for a in at:
        near = np.abs(angle - a) < width
        low.append(np.quantile(points[near, 1], 0.03)); high.append(np.quantile(points[near, 1], 0.97)); out.append(np.quantile(radius[near], 0.9))
    even = lambda v: np.convolve(np.pad(v, 2, mode="edge"), [0.1, 0.2, 0.4, 0.2, 0.1], "valid")
    low, high, out = even(low), even(high), even(out) - 0.0012
    share = np.linspace(0.02, 0.93, rows)[:, None] if first else np.linspace(0.07, 0.98, rows)[:, None]
    y = low + (high - low) * share
    strip = np.stack([np.broadcast_to(middle[0] + np.sin(at) * out, y.shape), y, np.broadcast_to(middle[1] - np.cos(at) * out, y.shape)], -1).reshape(-1, 3)
    source = index[np.linalg.norm(points[None] - strip[:, None], axis=2).argmin(1)]
    n = np.arange(rows * bins).reshape(rows, bins)
    return strip, source, halves(np.stack([n[:-1, :-1], n[1:, :-1], n[:-1, 1:], n[1:, 1:]], -1).reshape(-1, 4))


def hair_plate(image, hair, alpha, front, ear_z, follow, lift, corner):
    """Darker hair behind the head, seen through the gaps when the head turns."""
    h, w = hair.shape
    mask = (hair > 0.5).astype(np.uint8)
    closed = np.maximum.accumulate(mask, 1) & np.maximum.accumulate(mask[:, ::-1], 1)[:, ::-1]  # from the hair on one side to the other
    closed = closed * (alpha > 0.5) * (np.arange(h)[:, None] < np.flatnonzero(mask.any(1)).max())
    closed = cv2.erode(closed.astype(np.uint8), np.ones((3, 3)))
    inner = edt(closed)
    shade = 1 - 0.45 * np.clip(inner / (w * 0.08), 0, 1)
    colour = cv2.GaussianBlur(image[nearest(cv2.erode(mask, np.ones((5, 5))) > 0)].astype(np.float32), (0, 0), w / 150) * shade[..., None]
    texture = np.dstack([colour, cv2.GaussianBlur(closed.astype(np.float32), (0, 0), 1) * 255]).clip(0, 255).astype(np.uint8)
    step = max(4, w // 96)
    gy, gx, quads = grid(h, w, step, step)
    iy, ix = np.clip(gy, 0, h - 1), np.clip(gx, 0, w - 1)
    used = cv2.dilate(closed, np.ones((2 * step + 1,) * 2, np.uint8))[iy, ix].ravel() > 0
    back = ear_z + 0.012 + 0.05 * np.sqrt(np.clip(inner[iy, ix] / (w * 0.12), 0, 1))
    back = np.maximum(back, cv2.dilate(front.astype(np.float32), np.ones((2 * step + 1,) * 2))[iy, ix] + 0.004)  # never before the hair itself
    small = cv2.resize(texture, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    return cutout(lift(gy, gx, back), corner(gy, gx), follow(gy).ravel(), halves(quads[used[quads].any(1)]), picture(small, "WEBP", quality=85))


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("portrait")
    args.add_argument("-o", "--out", required=True)
    args.add_argument("--name", default="avatar")
    args.add_argument("--look", default="実写調の3D", help="name shown in the page's list of looks")
    args.add_argument("--license", default="unknown", help="license of the picture, written into the package")
    opt = args.parse_args()
    started = time.time()
    took = lambda what: print(f"{time.time() - started:5.1f}s  {what}", flush=True)

    from gnm.shape import gnm_numpy
    image = np.asarray(Image.open(opt.portrait).convert("RGB"))
    h, w = image.shape[:2]
    if max(h, w) > 2048:
        raise SystemExit("make the picture 2048 pixels or smaller")
    gnm = gnm_numpy.GNM.from_custom_file(MODELS / "gnm_head.npz")
    shapes = np.load(MODELS / "gnm_openxr_head.npz")
    areas, disparity = areas_and_depth(image)
    params, points, sigma, index = first_guess(image)
    took("saw the picture")
    focal, centre = np.full(2, float(max(h, w))), np.array([w, h]) / 2
    params, error = fit(gnm, params, points, sigma, index, focal, centre)
    took(f"fitted the head, {error:.2f} px from the landmarks on average")
    if error > 0.004 * max(h, w):
        print("warning: the fit is loose; use a picture that faces the front with the mouth closed")
    pack = build(gnm, shapes, params, focal, centre, image, areas, disparity, opt.name)
    pack["meta"] = {"look": opt.look, "style": "photoreal", "license": opt.license, "tool": "packages/avatar-view/tools/head3d", "fit_error_px": round(error, 2)}
    Path(opt.out).write_text(json.dumps(pack))
    took(f"wrote {opt.out}, {Path(opt.out).stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
