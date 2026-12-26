"""Fill the gap beside the neck of a rigged pack with the inner hair colour.

The head mask cuts the hair behind the neck away; without this the background shows through there.
usage: python3 fill_back_hair.py pack.json '#ae5538' x0,y0 x1,y1 ...   (polygon in pack pixels, drawn behind the body)
"""
import base64, io, json, sys
from PIL import Image, ImageDraw

path, colour, points = sys.argv[1], sys.argv[2], [tuple(float(v) for v in p.split(',')) for p in sys.argv[3:]]
pack = json.load(open(path, encoding='utf-8'))
body = Image.open(io.BytesIO(base64.b64decode(pack['rig']['body'].split(',')[1]))).convert('RGBA')
big = Image.new('L', (body.width * 4, body.height * 4))
ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in points], fill=255)
hair = Image.new('RGBA', body.size, colour)
hair.putalpha(big.resize(body.size, Image.LANCZOS))
hair.alpha_composite(body)
out = io.BytesIO()
hair.save(out, 'WEBP', lossless=True)
pack['rig']['body'] = 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()
json.dump(pack, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
