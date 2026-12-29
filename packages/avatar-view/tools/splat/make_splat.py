#!/usr/bin/env python3
"""One picture of an animal -> 3D Gaussians (.ply), on a CPU. Uses TripoSplat (MIT; its image encoder is DINOv3, under Meta's DINOv3 License).

  git clone https://github.com/VAST-AI-Research/TripoSplat   # code
  # weights: https://huggingface.co/VAST-AI/TripoSplat -> a folder, about 4.5 GB
  python make_splat.py picture.png animal.ply --code TripoSplat --weights ckpts

Each network is loaded, used and dropped in turn, in bfloat16, so 16 GB of memory is enough. Guidance runs only in
the first steps, where the shape is decided; that saves about a third of the time.
"""
import argparse, gc, sys, time
import torch

ap = argparse.ArgumentParser()
ap.add_argument('picture'); ap.add_argument('out')
ap.add_argument('--code', required=True); ap.add_argument('--weights', required=True)
ap.add_argument('--steps', type=int, default=8); ap.add_argument('--guided', type=int, default=5)
ap.add_argument('--guidance', type=float, default=3.0); ap.add_argument('--shift', type=float, default=3.0)
ap.add_argument('--count', type=int, default=65536, help='number of Gaussians, 32768 to 262144'); ap.add_argument('--seed', type=int, default=42)
o = ap.parse_args()
sys.path.insert(0, o.code)
import triposplat as T

last = time.time()
def lap(what):
    global last
    print(f'{what}: {time.time() - last:.1f}s', flush=True); last = time.time()

bf, full = torch.bfloat16, torch.float32
at = lambda name: f'{o.weights}/{name}.safetensors'
rand = torch.Generator().manual_seed(o.seed)

net = T.load_rmbg(at('background_removal/birefnet'), 'cpu', full)
picture = T.preprocess_image(o.picture, net, erode_radius=3); del net; gc.collect()
picture.save(o.out.rsplit('.', 1)[0] + '_in.png'); lap('cut out')  # sharpen.py needs this

eye, vae = T.load_dinov3(at('clip_vision/dino_v3_vit_h'), 'cpu', bf), T.load_vae_encoder(at('vae/flux2-vae'), 'cpu', full)
cond = {k: v.to(bf) for k, v in T.encode_image(picture, eye, vae, generator=rand).items()}
none = {k: torch.zeros_like(v) for k, v in cond.items()}; del eye, vae; gc.collect(); lap('look')

flow = T.load_flow_model(at('diffusion_models/triposplat_fp16'), 'cpu', bf)
with torch.no_grad():
    x = {'latent': torch.randn(1, flow.q_token_length, flow.in_channels, generator=rand), 'camera': torch.randn(1, 1, flow.cam_channels, generator=rand)}
    s = torch.linspace(1, 0, o.steps + 1); ts = (o.shift * s / (1 + (o.shift - 1) * s)).tolist()
    for i in range(o.steps):
        t = torch.tensor([1000 * ts[i]]); v = {k: a.float() for k, a in flow(x, t, cond).items()}
        if i < o.guided:
            u = flow(x, t, none); v = {k: u[k].float() + o.guidance * (v[k] - u[k].float()) for k in v}
        x = {k: x[k] + (ts[i + 1] - ts[i]) * v[k] for k in x}; lap(f'step {i + 1}/{o.steps}')
del flow; gc.collect()

made = T.load_decoder(at('vae/triposplat_vae_decoder_fp16'), 'cpu', full).decode(x['latent'], num_gaussians=o.count)
(made[0] if isinstance(made, (list, tuple)) else made).save_ply(o.out); lap('write')
