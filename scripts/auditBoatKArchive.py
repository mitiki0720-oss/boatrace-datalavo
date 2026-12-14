#!/usr/bin/env python3
"""Read-only, experimental K archive probe. No output file or production import.
Only explicitly identified, fully parsed normal races are admitted. Unknown
formats/accidents are counted as held, never interpreted as normal results.
"""
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.request
from pathlib import Path

JST=dt.timezone(dt.timedelta(hours=9))
ROW=re.compile(r"^\s*(0?[1-6])\s+([1-6])\s+(\d{4})\s+(.+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d\.\d{2})\s+([1-6])\s+(\d?\.\d{2})\s+(\d\.\d{2}\.\d)\s*$")
def parse_k(text, expected_date):
    venue=None; race=None; day=None; rows=[]; accepted=[]; held=0; seen=set()
    def flush():
        nonlocal rows, held
        if race is not None:
            key=(venue,race)
            if (day==expected_date and key not in seen and len(rows)==6
                and {r["frame"] for r in rows}==set(range(1,7))
                and {r["course"] for r in rows}==set(range(1,7))
                and {r["finish"] for r in rows}==set(range(1,7))
                and len({r["registrationNo"] for r in rows})==6):
                accepted.extend(rows);seen.add(key)
            else: held+=1
        rows=[]
    for raw in text.splitlines():
        line=unicodedata.normalize("NFKC",raw)
        m=re.fullmatch(r"\s*(\d{2})KBGN\s*",line)
        if m:
            flush();race=None;day=None;venue=int(m[1])
            if not 1<=venue<=24: venue=None
            continue
        m=re.search(r"(\d{4})/\s*(\d{1,2})/\s*(\d{1,2})",line)
        if venue and m and "ボートレース" in line:
            try: day=dt.date(*map(int,m.groups()))
            except ValueError: day=None
        if re.fullmatch(r"\s*(?:\d{2}KEND|ENDK)\s*",line):
            flush();race=None;venue=None;day=None;continue
        m=re.match(r"^\s*(\d{1,2})R\b.*[HＨ]\s*\d{3,4}m",line)
        if venue and day and m:
            flush();race=int(m[1]) if 1<=int(m[1])<=12 else None
            continue
        m=ROW.fullmatch(line)
        if venue and race and day and m:
            finish,frame,reg,_,_,_,_,course,st,_=m.groups()
            if 0<=float(st)<=1:
                rows.append(dict(date=day.isoformat(),venueCode=venue,raceNo=race,frame=int(frame),registrationNo=reg,course=int(course),finish=int(finish),st=st))
    flush()
    return accepted,held

def reconstruct(rows,target_date,registration,frame,venue):
    # This is a sample, not a guarantee of complete last ten or last three meetings.
    eligible=[r for r in rows if r["date"]<target_date and r["registrationNo"]==registration]
    unique={(r["date"],r["venueCode"],r["raceNo"],r["frame"]):r for r in eligible}
    if len(unique)!=len(eligible): raise ValueError("duplicate racer history")
    ordered=sorted(unique.values(),key=lambda r:(r["date"],r["raceNo"]),reverse=True)
    return {"frameSample":[r for r in ordered if r["frame"]==frame][:10],
            "localSample":[r for r in ordered if r["venueCode"]==venue],
            "nationalSample":ordered}
def selftest():
    day=dt.date(2026,12,13)
    header="STARTK\n22KBGN\n第 1日 2026/12/13 ボートレース福岡\n 1R 予選 H1800m\n"
    body="\n".join(f"0{i} {i} {4100+i} テスト 選手 12 34 6.80 {7-i} 0.15 1.50.0" for i in range(1,7))
    rows,held=parse_k(header+body+"\n22KEND\nENDK",day)
    assert len(rows)==6 and held==0 and rows[0]["course"]==6
    assert not parse_k(header+body,day+dt.timedelta(days=1))[0]
    assert not parse_k(header+body.replace("0.15","F.15",1),day)[0]
    assert not reconstruct(rows,"2026-12-13","4101",1,22)["nationalSample"]
    assert reconstruct(rows,"2026-12-14","4101",1,22)["frameSample"][0]["course"]==6
    print("[K FIXTURE PASS] date/frame/course identity; same-day exclusion; incomplete race hold")

def live(target):
    day=target-dt.timedelta(days=1)
    assert target<=dt.datetime.now(JST).date()
    name=day.strftime("k%y%m%d.lzh")
    url="https://www1.mbrace.or.jp/od2/K/"+day.strftime("%Y%m")+"/"+name
    req=urllib.request.Request(url,headers={"User-Agent":"KURARI-DATALAVO archive audit/1.0"})
    with urllib.request.urlopen(req,timeout=15) as response:
        if response.geturl()!=url: raise ValueError("archive URL mismatch")
        blob=response.read(4*1024*1024+1)
    if not blob or len(blob)>4*1024*1024: raise ValueError("archive size invalid")
    at=dt.datetime.now(JST).isoformat()
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/name;path.write_bytes(blob)
        # stdout only: no archive path extraction into workspace.
        raw=subprocess.run(["7z","x","-so",str(path),day.strftime("K%y%m%d.TXT")],capture_output=True,timeout=15,check=False)
        if raw.returncode!=0 or not raw.stdout:
            raw=subprocess.run(["7z","x","-so",str(path)],capture_output=True,timeout=15,check=True)
        if not raw.stdout or len(raw.stdout)>8*1024*1024: raise ValueError("expanded size invalid")
        rows,held=parse_k(raw.stdout.decode("cp932",errors="strict"),day)
    print("[K LIVE]",json.dumps({"date":day.isoformat(),"sourceUrl":url,"fetchedAt":at,"sha256":hashlib.sha256(blob).hexdigest(),"acceptedRows":len(rows),"heldRaces":held,"venues":len({r["venueCode"] for r in rows}),"fukuokaRows":sum(r["venueCode"]==22 for r in rows),"scope":"audit-only; no complete meeting boundary or pre-cutoff proof"},ensure_ascii=False))
    if not rows: raise ValueError("no accepted races")
if __name__=="__main__":
    selftest()
    if len(sys.argv)>1:
        try: live(dt.date.fromisoformat(sys.argv[1]))
        except Exception as e:
            print("[K LIVE HOLD]",type(e).__name__,str(e))
            sys.exit(1)
