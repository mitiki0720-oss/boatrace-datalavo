#!/usr/bin/env python3
"""Read-only B/K archive audit. No production feed, database or persistent cache writes."""
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.request
from collections import Counter
from pathlib import Path

JST=dt.timezone(dt.timedelta(hours=9))
STATUS={"F","L0","L1","K0","K1","S0","S1","S2"}
PREFIX=re.compile(r"^\s*(0?[1-6]|F|L[01]|K[01]|S[012])\s+([1-6])\s+(\d{4})\s+(.+)$")
TAIL=re.compile(r"\s+(\d{1,3})\s+(\d{1,3})\s+(\d\.\d{2})\s+([1-6])\s+([Ff]?(?:\d?\.\d{2}))\s+(?:\d\.\d{2}\.\d|\.\s*\.)\s*$")
def norm(s):
    return unicodedata.normalize("NFKC",s)
def header(line,kind):
    day_no=re.search(r"第\s*(\d{1,2})\s*日",line)
    if kind=="K":
        date=re.search(r"(\d{4})/\s*(\d{1,2})/\s*(\d{1,2})",line)
    else:
        date=re.search(r"(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日",line)
    if not day_no or not date or "ボートレース" not in line: return None
    try: return (dt.date(*map(int,date.groups())),int(day_no[1]))
    except ValueError: return None

def parse_k_row(line,day,venue,race):
    m=PREFIX.fullmatch(line)
    if not m:return None
    status,frame,reg,tail=m.groups()
    finish=int(status) if status.isdigit() else None
    t=TAIL.search(tail)
    course=None;st=None
    if t:
        course=int(t[4]); raw=t[5]
        if 0<=float(raw.lstrip("Ff"))<=1:st=raw.upper()
    # Never interpret an accident as a numeric rank; missing metrics remain null.
    # A normal row requires explicit course and ST, not just an identity prefix.
    if finish is not None and (course is None or st is None or st.startswith("F")):return None
    # Accident identities are retained for audit even if remaining columns are
    # unfamiliar. No numbers are inferred from names or other fields.
    if status.startswith("K"):course=None;st=None
    return dict(date=day.isoformat(),venueCode=venue,raceNo=race,frame=int(frame),registrationNo=reg,
                finish=finish,status="NORMAL" if finish is not None else status,course=course,st=st)

def parse_k_detail(text,expected_date):
    venue=None;race=None;day=None;day_no=None;rows=[];accepted=[];seen=set();held=Counter()
    meetings={};race_keys=set();unknown_prefix=Counter();duplicate_keys=set();unknown_context=Counter()
    def flush():
        nonlocal rows
        if race is not None:
            key=(venue,race)
            frames={r["frame"] for r in rows};ids={r["registrationNo"] for r in rows}
            normal=[r for r in rows if r["finish"] is not None]
            courses=[r["course"] for r in rows if r["course"] is not None]
            ranks=[r["finish"] for r in normal]
            if key in race_keys:
                held["duplicate_race"]+=1;duplicate_keys.add(key)
            elif day!=expected_date:held["date_mismatch"]+=1
            elif len(rows)!=6 or frames!=set(range(1,7)) or len(ids)!=6:held["missing_or_duplicate_identity"]+=1
            elif len(courses)!=len(set(courses)) or len(ranks)!=len(set(ranks)):held["duplicate_course_or_rank"]+=1
            elif len(normal)==6 and (set(courses)!=set(range(1,7)) or set(ranks)!=set(range(1,7))):held["incomplete_normal_race"]+=1
            else:accepted.extend(rows);seen.add(key)
            race_keys.add(key)
        rows=[]
    for raw in text.splitlines():
        line=norm(raw)
        m=re.fullmatch(r"\s*(\d{2})KBGN\s*",line)
        if m:
            flush();race=None;day=None;day_no=None;venue=int(m[1])
            if not 1<=venue<=24:venue=None
            continue
        h=header(line,"K")
        if venue and h:
            day,day_no=h
            if day==expected_date:meetings[venue]=day_no
        if re.fullmatch(r"\s*(?:\d{2}KEND|ENDK|FINALK)\s*",line):
            flush();race=None;venue=None;day=None;continue
        m=re.match(r"^\s*(\d{1,2})R\b.*H\s*\d{3,4}m",line)
        if venue and day and m:
            flush();race=int(m[1]) if 1<=int(m[1])<=12 else None;continue
        if venue and race and day:
            row=parse_k_row(line,day,venue,race)
            if row:rows.append(row)
            elif re.match(r"^\s*\S{1,3}\s+[1-6]\s+\d{4}\b",line):
                # Token only: no names, odds or payout data in logs.
                token=line.strip().split()[0]
                unknown_prefix[token if re.fullmatch(r"[A-Z0-9]{1,3}",token) else "OTHER"]+=1
                # Only allow-listed labels and structural counts; never log result text.
                label=next((v for v in ("単勝","複勝","2連単","2連複","3連単","3連複","拡連複","決まり手","返還","中止","不成立") if token==v),"UNCLASSIFIED")
                unknown_context[label]+=1
    flush()
    accepted=[r for r in accepted if (r["venueCode"],r["raceNo"]) not in duplicate_keys]
    seen-=duplicate_keys
    return {"rows":accepted,"held":dict(held),"raceKeys":race_keys,"acceptedKeys":seen,
            "meetings":meetings,"unknownPrefix":dict(unknown_prefix),"unknownContext":dict(unknown_context)}

def parse_k(text,expected_date):
    d=parse_k_detail(text,expected_date)
    return d["rows"],sum(d["held"].values())

def parse_b(text,expected_date):
    """Extract only explicit date/day number and roster identity; no odds or metrics."""
    venue=None;day=None;race=None;rows=[];rosters={};meetings={};bad=set();seen=set()
    def flush():
        nonlocal rows
        if venue and race:
            key=(venue,race)
            if key in seen or day!=expected_date or len(rows)!=6 or {f for f,_ in rows}!=set(range(1,7)) or len({r for _,r in rows})!=6:
                bad.add(key);rosters.pop(key,None)
            elif key not in bad:rosters[key]=dict(rows)
            seen.add(key)
        rows=[]
    for raw in text.splitlines():
        line=norm(raw)
        m=re.fullmatch(r"\s*(\d{2})BBGN\s*",line)
        if m:
            flush();venue=int(m[1]);day=None;race=None
            if not 1<=venue<=24:venue=None
            continue
        h=header(line,"B")
        if venue and h:
            day,day_no=h
            if day==expected_date:meetings[venue]=day_no
        if re.fullmatch(r"\s*(?:\d{2}BEND|ENDB|FINALB)\s*",line):
            flush();venue=None;day=None;race=None;continue
        m=re.match(r"^\s*(\d{1,2})R\b.*H\s*\d{3,4}m.*締切予定",line)
        if venue and day and m:
            flush();race=int(m[1]) if 1<=int(m[1])<=12 else None;continue
        m=re.match(r"^\s*([1-6])\s+(\d{4})(?!\d)",line)
        if venue and day and race and m:rows.append((int(m[1]),m[2]))
    flush()
    return {"rosters":rosters,"meetings":meetings,"bad":bad}

def join_bk(b,k):
    good=[];mismatches=Counter()
    for key in k["acceptedKeys"]:
        venue,race=key
        rows=[r for r in k["rows"] if (r["venueCode"],r["raceNo"])==key]
        if b["meetings"].get(venue)!=k["meetings"].get(venue) or venue not in b["meetings"]:
            mismatches["meeting_day"]+=1
        elif b["rosters"].get(key)!={r["frame"]:r["registrationNo"] for r in rows}:
            mismatches["roster"]+=1
        else:good.extend(rows)
    return good,dict(mismatches)

def meeting_candidates(day_records,target):
    """A conservative candidate boundary, not proof of official completed series.
    Every calendar day must be supplied, and next first day must be explicit.
    Interruptions/cancellations/gaps remain HOLD; never infer from absence."""
    if not day_records:return []
    days=sorted(day_records)
    if days[-1]>=target:raise ValueError("future or target-day archive")
    if any((b-a).days!=1 for a,b in zip(days,days[1:])):raise ValueError("archive date gap")
    out=[]
    for venue in range(1,25):
        start=None;previous=None
        for day in days:
            n=day_records[day].get(venue)
            if n==1:
                if start is not None and previous is not None and previous[0]==day-dt.timedelta(days=1):
                    out.append({"venueCode":venue,"start":start.isoformat(),"end":previous[0].isoformat(),"days":previous[1],"status":"CANDIDATE_NEXT_FIRST_DAY"})
                start=day;previous=(day,1)
            elif start is not None and previous and n==previous[1]+1 and day==previous[0]+dt.timedelta(days=1):
                previous=(day,n)
            else:start=None;previous=None
    return out

def reconstruct(rows,target_date,registration,frame,venue):
    eligible=[r for r in rows if r["date"]<target_date and r["registrationNo"]==registration]
    unique={(r["date"],r["venueCode"],r["raceNo"],r["frame"]):r for r in eligible}
    if len(unique)!=len(eligible):raise ValueError("duplicate racer history")
    ordered=sorted(unique.values(),key=lambda r:(r["date"],r["raceNo"]),reverse=True)
    return {"frameSample":[r for r in ordered if r["frame"]==frame][:10],
            "localSample":[r for r in ordered if r["venueCode"]==venue],"nationalSample":ordered,
            "complete":False}

def selftest():
    day=dt.date(2026,12,13)
    kh="STARTK\n22KBGN\n第 1日 2026/12/13 ボートレース福岡\n 1R 予選 H1800m\n"
    body="\n".join(f"0{i} {i} {4100+i} テスト 選手 12 34 6.80 {7-i} 0.15 "+("1.50.0" if i==1 else ".  .") for i in range(1,7))
    kd=parse_k_detail(kh+body+"\n22KEND\nFINALK",day)
    assert len(kd["rows"])==6 and not kd["held"] and kd["rows"][0]["course"]==6
    assert not parse_k(kh+body,day+dt.timedelta(days=1))[0]
    accident=body.replace("06 6 4106 テスト 選手 12 34 6.80 1 0.15 .  .","K1 6 4106 テスト 選手",1)
    ar=parse_k(kh+accident,day)[0]
    assert len(ar)==6 and ar[-1]["status"]=="K1" and ar[-1]["finish"] is None and ar[-1]["course"] is None
    for code in ("F","L0","L1","S0","S1","S2"):
        a=parse_k_row(f"{code} 6 4106 テスト 選手 12 34 6.80 1 F.05 . .",day,22,1)
        assert a["status"]==code and a["finish"] is None
    assert not parse_k(kh+body.replace("0.15","F.15",1),day)[0]
    assert not parse_k(kh+body+"\n 1R 予選 H1800m\n"+body,day)[0]
    assert not reconstruct(kd["rows"],"2026-12-13","4101",1,22)["nationalSample"]
    bh="STARTB\n22BBGN\n第 1日 2026年12月13日 ボートレース福岡\n1R 予選 H1800m 電話投票締切予定10:30\n"
    bb="\n".join(f"{i} {4100+i}テスト選手" for i in range(1,7))
    bd=parse_b(bh+bb+"\n22BEND\nFINALB",day)
    assert len(join_bk(bd,kd)[0])==6
    assert not join_bk(parse_b(bh+bb.replace("4101","9999"),day),kd)[0]
    days={day:{22:1},day+dt.timedelta(days=1):{22:2},day+dt.timedelta(days=2):{22:1}}
    assert meeting_candidates(days,day+dt.timedelta(days=3))[0]["days"]==2
    assert not meeting_candidates({day:{22:2},day+dt.timedelta(days=1):{22:1}},day+dt.timedelta(days=2))
    print("[BK FIXTURE PASS] missing race time; accident identity; duplicate/date hold; B/K roster; conservative meeting candidate")

def download(kind,day):
    name=kind.lower()+day.strftime("%y%m%d")+".lzh"
    url=f"https://www1.mbrace.or.jp/od2/{kind}/{day:%Y%m}/{name}"
    req=urllib.request.Request(url,headers={"User-Agent":"KURARI-DATALAVO archive audit/1.0"})
    with urllib.request.urlopen(req,timeout=15) as response:
        if response.geturl()!=url:raise ValueError("archive URL mismatch")
        blob=response.read(4*1024*1024+1)
    if not blob or len(blob)>4*1024*1024:raise ValueError("archive size invalid")
    at=dt.datetime.now(JST).isoformat()
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/name;path.write_bytes(blob)
        raw=subprocess.run(["7z","x","-so",str(path),kind+day.strftime("%y%m%d")+".TXT"],capture_output=True,timeout=15,check=False)
        if raw.returncode!=0 or not raw.stdout:
            raw=subprocess.run(["7z","x","-so",str(path)],capture_output=True,timeout=15,check=True)
        if not raw.stdout or len(raw.stdout)>8*1024*1024:raise ValueError("expanded size invalid")
        text=raw.stdout.decode("cp932",errors="strict")
    return text,{"date":day.isoformat(),"sourceUrl":url,"fetchedAt":at,"sha256":hashlib.sha256(blob).hexdigest(),"bytes":len(blob)}

def live(target):
    day=target-dt.timedelta(days=1)
    if target>dt.datetime.now(JST).date():raise ValueError("future date")
    kt,km=download("K",day)
    k=parse_k_detail(kt,day)
    print("[K LIVE]",json.dumps({**km,"acceptedRows":len(k["rows"]),"acceptedRaces":len(k["acceptedKeys"]),"distinctRaceKeys":len(k["raceKeys"]),"heldReasons":k["held"],"venues":sorted(k["meetings"]),"acceptedVenues":sorted({r["venueCode"] for r in k["rows"]}),"fukuokaRows":sum(r["venueCode"]==22 for r in k["rows"]),"statusCounts":dict(Counter(r["status"] for r in k["rows"])),"unknownPrefix":k["unknownPrefix"],"scope":"audit only; no complete-series or pre-cutoff proof"},ensure_ascii=False))
    time.sleep(1)
    bt,bm=download("B",day)
    b=parse_b(bt,day)
    good,bad=join_bk(b,k)
    print("[BK LIVE]",json.dumps({**bm,"B_rosters":len(b["rosters"]),"B_meetingDays":b["meetings"],"K_meetingDays":k["meetings"],"matchedRows":len(good),"matchedRaces":len(good)//6,"mismatches":bad,"statusCounts":dict(Counter(r["status"] for r in good)),"scope":"one historical day; no full meeting"},ensure_ascii=False))
    if not good:raise ValueError("no B/K matched rows")
if __name__=="__main__":
    selftest()
    if len(sys.argv)>1:
        try:live(dt.date.fromisoformat(sys.argv[1]))
        except Exception as e:
            print("[BK LIVE HOLD]",type(e).__name__,str(e));sys.exit(1)
