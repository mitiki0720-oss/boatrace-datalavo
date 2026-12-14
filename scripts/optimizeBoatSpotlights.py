#!/usr/bin/env python3
"""Prepare/apply verified lossless image variants. Cache contains static image derivatives only.
No original, race feed, prediction or archive is modified.
"""
import argparse
import hashlib
import json
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, __version__

SOURCE=Path("public").resolve()
DIST=Path("dist").resolve()
STATIC=[
 "dashboard/dashboard-bg-water-sky-sparkle.png",
 "dashboard/dashboard-hero-funako-kurari.png",
 "dashboard/dashboard-mobile-view-funako.png",
 "dashboard/dashboard-upcoming-schedule-funako.png",
 "prediction-page/backgrounds/prediction-bg-water-sparkle.png",
 "prediction-page/hero/prediction-hero-day-kurari-funako-naughty.png",
 "prediction-page/hero/prediction-hero-morning-kurari-funako-naughty.png",
 "prediction-page/hero/prediction-hero-night-kurari-funako-naughty.png",
 "races-page/races-hero-boat-team.png",
 "races-page/races-page-bg-water-sky-sparkle.png",
 "review-page/backgrounds/review-page-bg-water-archive.png",
 "review-page/hero/review-hero-boat-summary-kurari-funako.png",
 "mobile-page/backgrounds/mobile-page-bg-water-sky.png",
]
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def sources():
    spots=sorted(p.relative_to(SOURCE).as_posix() for p in (SOURCE/"races-page/venue-spotlights").glob("*-spotlight.png"))
    if len(spots)!=24:
        raise RuntimeError("expected 24 original venue spotlights")
    names=spots+STATIC
    if len(set(names))!=37 or not all((SOURCE/n).is_file() for n in names):
        raise RuntimeError("missing/duplicate static image")
    return names

def source_info(p):
    with Image.open(p) as im:
        if getattr(im,"n_frames",1)!=1:
            raise RuntimeError("animated image unsupported: "+str(p))
        rgba=im.convert("RGBA")
        opts={k:im.info[k] for k in ("icc_profile","exif") if im.info.get(k)}
        return rgba,opts

def check_variant(p,variant):
    rgba,opts=source_info(p)
    with Image.open(variant) as decoded:
        if decoded.format!="WEBP" or decoded.size!=rgba.size or decoded.convert("RGBA").tobytes()!=rgba.tobytes():
            raise RuntimeError("lossless pixel parity failed: "+str(p))
        if any(decoded.info.get(k)!=v for k,v in opts.items()):
            raise RuntimeError("metadata parity failed: "+str(p))
    return rgba.size

def prepare(cache):
    start=time.monotonic()
    cache.mkdir(parents=True,exist_ok=True)
    rows=[];mapping={};hits=0
    for name in sources():
        p=SOURCE/name;digest=sha(p)
        key=hashlib.sha256((digest+"|Pillow:"+__version__+"|lossless-exact-method3-fallback6-v1").encode()).hexdigest()
        variant=cache/(key+".webp")
        if variant.is_file():
            try:
                check_variant(p,variant);hits+=1
            except Exception:
                variant.unlink()
        if not variant.is_file():
            rgba,opts=source_info(p)
            with TemporaryDirectory(dir=cache) as tmp:
                candidate=Path(tmp)/"candidate.webp"
                for method,quality in [(3,80),(6,100)]:
                    rgba.save(candidate,format="WEBP",lossless=True,quality=quality,method=method,exact=True,**opts)
                    check_variant(p,candidate)
                    if candidate.stat().st_size<p.stat().st_size:
                        candidate.replace(variant);break
        if variant.is_file() and variant.stat().st_size<p.stat().st_size:
            width,height=check_variant(p,variant)
            output=Path(name).with_suffix(".webp").as_posix()
            mapping[name]=output
            rows.append({"source":name,"output":output,"key":key,"sourceSha":digest,"variantSha":sha(variant),"width":width,"height":height,"sourceBytes":p.stat().st_size,"outputBytes":variant.stat().st_size})
        else:
            if name.startswith("races-page/venue-spotlights/"):
                raise RuntimeError("spotlight optimization did not reduce size: "+name)
            rows.append({"source":name,"sourceSha":digest,"sourceBytes":p.stat().st_size,"outputBytes":p.stat().st_size,"keptPng":True})
    (cache/"manifest.json").write_text(json.dumps(rows,ensure_ascii=False),encoding="utf8")
    (cache/"map.json").write_text(json.dumps(mapping,separators=(",",":")),encoding="utf8")
    print("[L3 PREPARE]",json.dumps({"images":len(rows),"converted":len(mapping),"cacheHits":hits,"seconds":round(time.monotonic()-start,2),"sourceBytes":sum(r["sourceBytes"] for r in rows),"outputBytes":sum(r["outputBytes"] for r in rows),"scope":"static images only"},ensure_ascii=False),flush=True)

def apply(cache):
    rows=json.loads((cache/"manifest.json").read_text(encoding="utf8"))
    mapping=json.loads((cache/"map.json").read_text(encoding="utf8"))
    if [r["source"] for r in rows]!=sources() or mapping!={r["source"]:r["output"] for r in rows if "output" in r}:
        raise RuntimeError("invalid optimization manifest")
    before=sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
    staged=[]
    for r in rows:
        name=r["source"];p=SOURCE/name;original=DIST/name
        if sha(p)!=r["sourceSha"] or sha(original)!=r["sourceSha"]:
            raise RuntimeError("source/build mismatch: "+name)
        if "output" not in r:
            continue
        if r["output"]!=Path(name).with_suffix(".webp").as_posix() or not len(r["key"])==64 or any(c not in "0123456789abcdef" for c in r["key"]):
            raise RuntimeError("invalid output identity")
        variant=cache/(r["key"]+".webp");target=DIST/r["output"]
        if target.exists() or sha(variant)!=r["variantSha"] or variant.stat().st_size>=original.stat().st_size:
            raise RuntimeError("invalid cached variant: "+name)
        check_variant(p,variant)
        staged.append((original,target,variant))
    # Validate all before changing disposable dist; source remains byte-identical.
    for original,target,variant in staged:
        target.write_bytes(variant.read_bytes())
        original.unlink()
    for r in rows:
        if sha(SOURCE/r["source"])!=r["sourceSha"]:
            raise RuntimeError("original changed")
        if "output" in r and ((DIST/r["source"]).exists() or sha(DIST/r["output"])!=r["variantSha"]):
            raise RuntimeError("duplicate or missing output")
    after=sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
    saved=sum(r["sourceBytes"]-r["outputBytes"] for r in rows)
    if before-after!=saved:
        raise RuntimeError("distribution capacity accounting mismatch")
    print("[L3 IMAGE AUDIT]",json.dumps({"images":len(rows),"converted":len(staged),"sourceBytes":sum(r["sourceBytes"] for r in rows),"outputBytes":sum(r["outputBytes"] for r in rows),"savedBytes":saved,"distBeforeBytes":before,"distAfterBytes":after,"pixelParity":True,"files":rows},ensure_ascii=False),flush=True)
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("phase",choices=["prepare","apply"])
    parser.add_argument("--cache-dir",type=Path,required=True)
    args=parser.parse_args()
    cache=args.cache_dir.resolve()
    if cache==SOURCE or SOURCE in cache.parents or cache==DIST or DIST in cache.parents:
        raise RuntimeError("cache must be outside public/dist")
    (prepare if args.phase=="prepare" else apply)(cache)
