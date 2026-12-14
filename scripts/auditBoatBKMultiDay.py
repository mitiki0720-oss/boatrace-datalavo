#!/usr/bin/env python3
"""Bounded seven-day official B/K audit; temporary SQLite only, never production output."""
import datetime as dt
import json
import sqlite3
import sys
import tempfile
import time
import urllib.error
from collections import Counter, defaultdict
from pathlib import Path
from auditBoatKArchive import download, parse_b, parse_k_detail, join_bk, meeting_candidates, reconstruct, selftest, JST

DAYS=7
def emit(tag,value):
    print(tag,json.dumps(value,ensure_ascii=False,sort_keys=True),flush=True)

def day_audit(day,bt,kt):
    b=parse_b(bt,day);k=parse_k_detail(kt,day)
    rows,mismatch=join_bk(b,k)
    bk=set(b["rosters"]);kk=k["raceKeys"];matched={(r["venueCode"],r["raceNo"]) for r in rows}
    valid={v:n for v,n in b["meetings"].items()
           if k["meetings"].get(v)==n and
           {key for key in bk if key[0]==v}=={key for key in matched if key[0]==v}=={(v,r) for r in range(1,13)}
           and not any(key[0]==v for key in b["bad"])}
    summary={"date":day.isoformat(),"bRaces":len(bk),"kRaces":len(kk),
             "acceptedRaces":len(k["acceptedKeys"]),"matchedRaces":len(matched),
             "matchedRows":len(rows),"bOnly":len(bk-kk),"kOnly":len(kk-bk),
             "bBad":len(b["bad"]),"heldReasons":k["held"],"mismatches":mismatch,
             "statusCounts":dict(Counter(r["status"] for r in rows)),
             "normalCourseStRows":sum(r["status"]=="NORMAL" and r["course"] is not None and r["st"] is not None for r in rows),
             "accidentCourseRows":sum(r["status"]!="NORMAL" and r["course"] is not None for r in rows),
             "accidentStRows":sum(r["status"]!="NORMAL" and r["st"] is not None for r in rows),
             "unknownPrefix":k["unknownPrefix"],"unknownContext":k["unknownContext"],
             "bMeetingDays":b["meetings"],"kMeetingDays":k["meetings"],
             "completeVenueDays":valid,"fukuokaRows":sum(r["venueCode"]==22 for r in rows)}
    summary["allRecognizedRacesMatched"]=bool(bk) and bk==kk==matched and not b["bad"] and not mismatch and not k["held"] and b["meetings"]==k["meetings"]
    return rows,valid,summary

def db_init(db):
    db.executescript("""
    CREATE TABLE manifest(kind TEXT NOT NULL, date TEXT NOT NULL, sha256 TEXT NOT NULL,
      source_url TEXT NOT NULL, fetched_at TEXT NOT NULL, bytes INTEGER NOT NULL,
      PRIMARY KEY(kind,date));
    CREATE TABLE race_history(date TEXT NOT NULL, venue INTEGER NOT NULL, race INTEGER NOT NULL,
      frame INTEGER NOT NULL, registration TEXT NOT NULL, finish INTEGER, status TEXT NOT NULL,
      course INTEGER, st TEXT, PRIMARY KEY(date,venue,race,frame));
    CREATE INDEX racer_history ON race_history(registration,date DESC,race DESC);
    CREATE INDEX racer_local ON race_history(registration,venue,date DESC,race DESC);
    CREATE TABLE coverage(date TEXT PRIMARY KEY, audit_json TEXT NOT NULL);
    """)
def db_add(db,day,rows,summary,manifests):
    with db:
        for kind,m in manifests:
            if m["date"]!=day.isoformat():raise ValueError("manifest date mismatch")
            db.execute("INSERT INTO manifest VALUES(?,?,?,?,?,?)",(kind,m["date"],m["sha256"],m["sourceUrl"],m["fetchedAt"],m["bytes"]))
        db.executemany("INSERT INTO race_history VALUES(?,?,?,?,?,?,?,?,?)",[
            (r["date"],r["venueCode"],r["raceNo"],r["frame"],r["registrationNo"],r["finish"],r["status"],r["course"],r["st"]) for r in rows if r["date"]==day.isoformat()])
        if any(r["date"]!=day.isoformat() for r in rows):raise ValueError("row date mismatch")
        db.execute("INSERT INTO coverage VALUES(?,?)",(day.isoformat(),json.dumps(summary,ensure_ascii=False,sort_keys=True)))

def sample_audit(db,target,feed,rows,candidates):
    """Target roster is read only for IDs, never target results. Samples only."""
    if feed.get("date")!=target.isoformat():raise ValueError("target roster date mismatch")
    for v in feed.get("venues",[]):
        code=int(v.get("venueCode",0))
        if code not in (20,22):continue
        count=Counter();frame_counts=[];national_counts=[];local_counts=[]
        for race in v.get("races",[]):
            for racer in race.get("racers",[]):
                reg=str(racer.get("registrationNo",""));frame=int(racer.get("frameNo",0))
                if not reg.isdigit() or len(reg)!=4 or not 1<=frame<=6:continue
                count["rosterSlots"]+=1
                s=reconstruct(rows,target.isoformat(),reg,frame,code)
                sql=db.execute("SELECT date,venue,race,frame,finish,status,course,st FROM race_history WHERE registration=? AND date<? AND frame=? ORDER BY date DESC,race DESC LIMIT 10",(reg,target.isoformat(),frame)).fetchall()
                expected=[(r["date"],r["venueCode"],r["raceNo"],r["frame"],r["finish"],r["status"],r["course"],r["st"]) for r in s["frameSample"]]
                if sql!=expected:raise ValueError("index parity failure")
                if any(r["date"]>=target.isoformat() for r in s["nationalSample"]):raise ValueError("future leak")
                frame_counts.append(len(sql));national_counts.append(len(s["nationalSample"]));local_counts.append(len(s["localSample"]))
                count["slotsWithNationalSample"]+=bool(s["nationalSample"])
                count["slotsWithLocalSample"]+=bool(s["localSample"])
                count["slotsWithFrameSample"]+=bool(sql)
                count["slotsWithTenFrameRows"]+=len(sql)==10
                meeting_hits=[m for m in candidates if any(r["venueCode"]==m["venueCode"] and m["start"]<=r["date"]<=m["end"] for r in s["nationalSample"])]
                count["slotsWithMeetingCandidate"]+=bool(meeting_hits)
                count["slotsWithLocalMeetingCandidate"]+=any(m["venueCode"]==code for m in meeting_hits)
        emit("[BK SAMPLE]",{"venue":code,**count,"nationalSampleRowsAcrossSlots":sum(national_counts),"localSampleRowsAcrossSlots":sum(local_counts),"frameSampleRowsAcrossSlots":sum(frame_counts),"maxFrameSample":max(frame_counts,default=0),"completeLastTen":False,"completeLastThree":False,"scope":"7-day sample only; not prediction material"})

def live(target,feed_path):
    if target>dt.datetime.now(JST).date():raise ValueError("future date")
    feed=json.loads(Path(feed_path).read_text(encoding="utf-8"))
    days=[target-dt.timedelta(days=n) for n in range(DAYS,0,-1)]
    total=Counter();statuses=Counter();unknown=Counter();allrows=[];records={};daily=[];attempted=0;errors=[]
    with tempfile.TemporaryDirectory() as tmp:
        index=Path(tmp)/"history-audit.sqlite"
        db=sqlite3.connect(index);db_init(db)
        try:
            for day in days:
                try:
                    acquired={}
                    for kind in ("K","B"):
                        if attempted:time.sleep(1)
                        if attempted>=DAYS*2:raise ValueError("request budget exhausted")
                        attempted+=1
                        acquired[kind]=download(kind,day)
                    rows,valid,summary=day_audit(day,acquired["B"][0],acquired["K"][0])
                    manifests=[(kind,acquired[kind][1]) for kind in ("K","B")]
                    db_add(db,day,rows,summary,manifests)
                    summary["rawBytes"]=sum(m["bytes"] for _,m in manifests)
                    summary["manifest"]=[{"kind":kind,**m} for kind,m in manifests]
                    emit("[BK DAY]",summary)
                    allrows.extend(rows);records[day]=valid;daily.append(summary)
                    for key in ("bRaces","kRaces","acceptedRaces","matchedRaces","matchedRows","bOnly","kOnly","bBad","rawBytes","fukuokaRows","normalCourseStRows","accidentCourseRows","accidentStRows"):total[key]+=summary[key]
                    statuses.update(summary["statusCounts"]);unknown.update(summary["unknownContext"])
                except urllib.error.HTTPError as e:
                    errors.append({"date":day.isoformat(),"http":e.code})
                    emit("[BK DAY HOLD]",errors[-1])
                    if e.code in (403,429,503):break
                except Exception as e:
                    errors.append({"date":day.isoformat(),"error":type(e).__name__})
                    emit("[BK DAY HOLD]",errors[-1])
                    break
            full=len(daily)==DAYS and all(d["allRecognizedRacesMatched"] for d in daily)
            candidates=meeting_candidates(records,target) if len(records)==DAYS else []
            emit("[BK MEETINGS]",{"candidateCount":len(candidates),"candidates":candidates,"confirmedCompleteMeetings":0,"scope":"consecutive complete 12-race venue days plus next first day only; official final-day evidence missing"})
            sample_audit(db,target,feed,allrows,candidates)
            db.commit()
            integrity=db.execute("PRAGMA integrity_check").fetchone()[0]
            if integrity!="ok":raise ValueError("SQLite integrity")
        finally:db.close()
        idx=index.stat().st_size
        raw=total["rawBytes"]
        emit("[BK MULTIDAY]",{"target":target.isoformat(),"requestedDays":DAYS,"downloadedPairs":len(daily),"requests":attempted,**total,"statusCounts":dict(statuses),"unknownContext":dict(unknown),"allRecognizedRacesMatched":full,"errors":errors,"storage":{"rawCompressedBytes":raw,"temporarySqliteBytes":idx,"combinedBytes":raw+idx,"projected30DayRawBytes":round(raw*30/len(daily)) if daily else None,"projected30DaySqliteBytes":round(idx*30/len(daily)) if daily else None,"estimateOnly":True},"scope":"temporary audit; no publication or independent pre-cutoff proof"})
    if not full:raise ValueError("7-day coverage not complete")

if __name__=="__main__":
    selftest()
    if len(sys.argv)!=3:raise SystemExit("usage: auditBoatBKMultiDay.py YYYY-MM-DD target-feed.json")
    try:live(dt.date.fromisoformat(sys.argv[1]),sys.argv[2])
    except Exception as e:
        emit("[BK MULTIDAY HOLD]",{"error":type(e).__name__,"detail":str(e)[:180]})
        sys.exit(1)
