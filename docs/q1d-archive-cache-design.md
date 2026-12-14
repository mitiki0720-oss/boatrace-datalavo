# Q-1-D: historical archive cache design (draft; not enabled)

## Scope and safety
Official B/K daily LZH files, separate from current DB, saved predictions, results and production JSON. Only past days (< target date) can be reconstructed; never expose target-day K, odds or payout to prediction material. Retrieval time does not establish pre-cutoff acquisition or independent fixation. Historic replay after cutoff is separately labelled. No DB or scheduler changes in this PR.

## Layers
1. Immutable raw archives keyed by kind/date/SHA-256. Manifest records exact URL, UTC acquisition timestamp, file length, parser version, status and replacement lineage. HTTP errors or invalid responses never overwrite a valid archive. On 403/429/503 stop further requests in the run.
2. Versioned parsed rows keyed by date/venue/race/frame, registration number, status, course and ST; no inferred values. B/K roster comparison and date/day validation. Distinguish identity-only accident rows from metric-verified rows. Unknown tokens, duplicate identities/races, canceled races, missing dates are HOLD.
3. Coverage ledger for calendar days and venue days, including no-event proof, missing file and partial parsing. Separate full meeting identity from a candidate boundary; require authoritative final-day/schedule evidence and all participating days, including cancellations/rescheduling. Never infer closure from a gap or a race title alone.
4. Racer index on registration number, date and venue; query only eligible past days. Nationwide and local last-three meetings separate; frame and course separate. Compute last ten only when contiguous coverage and eligibility rules are proven. National/local samples cannot be promoted to complete sets. Distinguish official-derived aggregates from venue-published aggregate definitions.
5. Store only bounded, explicitly allowed historic fields in the prediction material, with source date range, coverage counts and manifest references; no raw results archive in the public frontend. If HOLD, retain last independently valid snapshot, not a stale unlabelled value.

## Initial operational proposal, not activated
- Single daily incremental update of B and K once available, 1 request at a time, >=1s spacing; 2 new requests/day normal. Backfill a separately approved small batch, maximum 14 files per run initially, stop on throttling. No per-racer repeated archive downloads.
- Local/runner persistent store or private object storage to be selected after measuring sizes; GitHub Actions cache is evictable and cannot be canonical. SQLite index is a candidate, **not** the current spreadsheet DB.
- Size estimate is raw measured compressed daily bytes × retention days plus index/manifest overhead; measure 7 days and 30 days before choosing retention. No unapproved cleanup of saved predictions or raw archive.
- Before any production integration: full format/accident/cancellation validation, official meeting ID/boundary validation, multi-day coverage, exact parity against venue history on known dates, no future leak, integration tests and CI, review of storage and acquisition permissions. All existing HOLD conditions remain.

## Seven-day validation (Q-1-D⑤)
The draft CI downloads at most 14 files (B/K for each of the seven calendar days strictly before the target), sequentially, and stops on 403/429/503. No persistent cache is created. It tests B-only/K-only races, roster mismatches, accident metrics separately from identity, and full recognized race sets. It uses a disposable SQLite index with manifest/coverage tables and checks query parity with the raw reconstructed samples, then deletes the temporary directory. Seven-day raw compressed size and SQLite file size are measured; 30-day size is a linear projection only. Official final-day evidence, complete last ten and complete last three, and all-venue provenance remain separate gates. No raw race histories are printed or deployed.
