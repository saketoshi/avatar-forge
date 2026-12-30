#!/usr/bin/env python3
"""Draw pictures from a list of instructions on a CPU, with FLUX.2 klein 4B (Apache-2.0) in bfloat16.

  python draw.py list.json out_folder --weights FLUX.2-klein-4B
list.json: {"name": "English instructions", ...}, or to change a picture {"name": {"from": "picture.png", "text": "what to change"}, ...}

The text encoder, the drawing network and the decoder are loaded one after another, so 16 GB of memory is enough.
On CPUs with AMX this is several times faster than the 4-bit file in stable-diffusion.cpp.
"""
import argparse, gc, json, os, time
import torch
from PIL import Image
from diffusers import AutoencoderKLFlux2, FlowMatchEulerDiscreteScheduler, Flux2KleinPipeline, Flux2Transformer2DModel
from transformers import AutoTokenizer, Qwen3ForCausalLM

ap = argparse.ArgumentParser()
ap.add_argument('list'); ap.add_argument('out'); ap.add_argument('--weights', required=True)
ap.add_argument('--size', type=int, default=768); ap.add_argument('--steps', type=int, default=4); ap.add_argument('--seed', type=int, default=11)
o = ap.parse_args()
todo = {k: v if isinstance(v, dict) else {'text': v} for k, v in json.load(open(o.list)).items() if not os.path.exists(f'{o.out}/{k}.png')}
os.makedirs(o.out, exist_ok=True)
last = time.time()
def lap(what):
    global last
    print(f'{what}: {time.time() - last:.1f}s', flush=True); last = time.time()

bf, w = torch.bfloat16, o.weights
part = dict(scheduler=FlowMatchEulerDiscreteScheduler.from_pretrained(w, subfolder='scheduler'), tokenizer=AutoTokenizer.from_pretrained(w, subfolder='tokenizer'))
vae = AutoencoderKLFlux2.from_pretrained(w, subfolder='vae', torch_dtype=bf)
pipe = Flux2KleinPipeline(vae=vae, transformer=None, text_encoder=Qwen3ForCausalLM.from_pretrained(w, subfolder='text_encoder', torch_dtype=bf), is_distilled=True, **part)
with torch.no_grad(): words = {k: pipe.encode_prompt(prompt=v['text'], device='cpu')[0] for k, v in todo.items()}
pipe.text_encoder = None; del pipe; gc.collect(); lap('read the instructions')
pipe = Flux2KleinPipeline(vae=vae, transformer=Flux2Transformer2DModel.from_pretrained(w, subfolder='transformer', torch_dtype=bf), text_encoder=None, is_distilled=True, **part)
lap('load')
for k, e in words.items():
    base = todo[k].get('from')
    z = pipe(image=Image.open(base).convert('RGB').resize((o.size, o.size)) if base else None, prompt_embeds=e, height=o.size, width=o.size, num_inference_steps=o.steps, guidance_scale=1.0, generator=torch.Generator().manual_seed(o.seed), output_type='pil')
    z.images[0].save(f'{o.out}/{k}.png'); lap(k)
