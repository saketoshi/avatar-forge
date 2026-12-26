"""Makes a small dictionary from the one of Open JTalk (naist-jdic): rare words are dropped and words.csv is added.

python3 build-dictionary.py <open_jtalk/src/mecab-naist-jdic> <output.bin.gz>   [all]  needs mecab-dict-index (apt install mecab)
The output is one gzipped file: length of the header in 4 bytes (LE), JSON [[name, bytes], ...], then the content of each file.
"""
import csv, gzip, json, pathlib, shutil, struct, subprocess, sys, tempfile

LIMIT = {  # highest cost kept for proper nouns; words above it hardly ever come up in everyday talk. More place names are kept, since they name stations and towns
    ("名詞", "固有名詞", "地域"): 9999, ("名詞", "固有名詞", "人名"): 8400, ("名詞", "固有名詞", "一般"): 7000,
    ("名詞", "固有名詞", "組織"): 6500,
}
OLD = ("文語", "四段", "上二", "下二", "ラ変")


def keep(row):
    pos, ctype, cform = tuple(row[4:7]), row[8], row[9]
    if any(o in ctype for o in OLD) or cform.startswith("文語") or cform in ("体言接続特殊２", "現代基本形"):
        return False
    if pos == ("名詞", "一般", "*") and len(row[0]) >= 4 and int(row[3]) > 5200:
        return False    # a long compound usually reads the same when it is split into short words
    return int(row[3]) <= LIMIT.get(pos, 99999)


def main(source, target, everything=None):
    source = pathlib.Path(source)
    tool = shutil.which("mecab-dict-index") or "/usr/lib/mecab/mecab-dict-index"
    context = {}
    kept = []
    for row in csv.reader(open(source / "naist-jdic.csv", encoding="utf-8")):
        if row[0] == "だ" and row[4] == "助動詞" and row[9] == "基本形":
            context["POS:助動詞"] = (row[1], row[2])
        if row[0] == "から" and row[5] == "接続助詞":
            context["POS:助詞接続"] = (row[1], row[2])
        if everything or keep(row):
            kept.append(row)
    ours, replaced = [], set()
    for line in open(pathlib.Path(__file__).with_name("words.csv"), encoding="utf-8"):
        if line.startswith("#") or not line.strip():
            continue
        s, ids, cost, *rest = line.strip().split(",")
        added = s.startswith("+")     # added without replacing the words of the same spelling in the dictionary
        s = s.lstrip("+")
        replaced |= set() if added else {s}
        left, right = context.get(ids, (ids, ids))
        pos, p1, p2, ctype, cform, orig, read, pron, acc, chain = rest
        ours.append([s, left, right, cost, pos, p1, p2, "*", ctype, cform, orig, read, pron, acc, chain])
    kept = [r[:15] for r in kept if r[0] not in replaced] + ours
    with tempfile.TemporaryDirectory() as tmp:
        work, out = pathlib.Path(tmp, "work"), pathlib.Path(tmp, "out")
        work.mkdir(), out.mkdir()
        for name in ("char.def", "unk.def", "feature.def", "matrix.def"):
            shutil.copy(source / name, work)
        for name in ("left-id.def", "right-id.def", "pos-id.def", "rewrite.def"):
            shutil.copy(source / f"_{name}", work / name)
            shutil.copy(source / f"_{name}", out / name)
        (work / "dicrc").write_text("cost-factor = 800\nbos-feature = BOS/EOS,*,*,*,*,*,*,*,*\neval-size = 6\nunk-eval-size = 4\nconfig-charset = UTF-8\n")
        with open(work / "words.csv", "w", encoding="utf-8", newline="") as f:
            csv.writer(f, lineterminator="\n").writerows(kept)
        subprocess.run([tool, "-d", work, "-o", out, "-f", "UTF-8", "-t", "UTF-8"], check=True, stdout=subprocess.DEVNULL)
        names = ["sys.dic", "matrix.bin", "char.bin", "unk.dic", "left-id.def", "right-id.def", "pos-id.def", "rewrite.def"]
        parts = [(out / n).read_bytes() for n in names]
        head = json.dumps([[n, len(p)] for n, p in zip(names, parts)]).encode()
        with open(target, "wb") as f, gzip.GzipFile(fileobj=f, mode="wb", mtime=0, compresslevel=9) as z:
            z.write(struct.pack("<I", len(head)) + head + b"".join(parts))
    print(f"{len(kept)} words, {pathlib.Path(target).stat().st_size / 1e6:.1f} MB")


main(*sys.argv[1:])
