#!/usr/bin/env python3
"""Staging only: optimize 24 venue spotlights in dist, never alter originals."""
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def main():
    source=Path("public/races-page/venue-spotlights").resolve()
    dest=Path("dist/races-page/venue-spotlights").resolve()
    files=sorted(source.glob("*-spotlight.png"))
    if len(files)!=24 or not dest.is_dir():
        raise RuntimeError("expected 24 original venue spotlights and a built dist")
    rows=[]
    with TemporaryDirectory() as tmp:
        for p in files:
            original=dest/p.name
            if not original.is_file() or sha(p)!=sha(original):
                raise RuntimeError("staging source mismatch: "+p.name)
            target=Path(tmp)/p.with_suffix(".webp").name
            with Image.open(p) as im:
                if getattr(im,"n_frames",1)!=1:
                    raise RuntimeError("animated image unsupported: "+p.name)
                rgba=im.convert("RGBA")
                opts={k:im.info[k] for k in ("icc_profile","exif") if im.info.get(k)}
                rgba.save(target,format="WEBP",lossless=True,quality=100,method=6,exact=True,**opts)
                with Image.open(target) as decoded:
                    if decoded.size!=rgba.size or decoded.convert("RGBA").tobytes()!=rgba.tobytes():
                        raise RuntimeError("lossless pixel parity failed: "+p.name)
                    if any(decoded.info.get(k)!=v for k,v in opts.items()):
                        raise RuntimeError("color/metadata parity failed: "+p.name)
                rows.append({"name":p.name,"width":rgba.width,"height":rgba.height,
                             "pngBytes":p.stat().st_size,"webpBytes":target.stat().st_size,"sha256":sha(p)})
        before=sum(r["pngBytes"] for r in rows)
        after=sum(r["webpBytes"] for r in rows)
        if after>=before:
            raise RuntimeError("no aggregate capacity reduction")
        # All files validated before modifying the disposable build directory.
        for p,row in zip(files,rows):
            webp=p.with_suffix(".webp").name
            (dest/webp).write_bytes((Path(tmp)/webp).read_bytes())
            (dest/p.name).unlink()
            if sha(p)!=row["sha256"]:
                raise RuntimeError("source original changed")
        if len(list(dest.glob("*-spotlight.webp")))!=24 or list(dest.glob("*-spotlight.png")):
            raise RuntimeError("duplicate or missing delivery files")
    print("[L3 IMAGE AUDIT]",json.dumps({"files":rows,"pngBytes":before,"webpBytes":after,
          "reductionPct":round(100*(1-after/before),2),"pixelParity":True,
          "scope":"staging dist only; original PNGs retained"},ensure_ascii=False),flush=True)
if __name__=="__main__":
    main()
