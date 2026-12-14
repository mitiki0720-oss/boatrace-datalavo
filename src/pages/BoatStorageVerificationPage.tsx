import { useRef, useState } from "react";
import { BOAT_MIGRATION_KEYS, inspectBoatStorageMigration, stageBoatStorageMigration, verifyBoatStagedMigration, type BoatStorageKind } from "../lib/boatIndexedDbMigration";

// S4 staging only. Deliberately distinct from the S2 test database.
// Never activate the record engine or delete legacy data on this page.
export const BOAT_S4_STAGE_DB = "kurari-boatrace-storage-s4-stage-v1";
const kinds = Object.keys(BOAT_MIGRATION_KEYS) as BoatStorageKind[];
const labels: Record<BoatStorageKind, string> = { predictions: "予想", practice: "実践結果", johnson: "Johnson", reviewDrafts: "Review下書き" };
type Raw = Record<BoatStorageKind, string | null>;
type Inspection = ReturnType<typeof inspectBoatStorageMigration>;
type Checked = { raw: Raw; digest: string; inspection: Inspection };
const readRaw = (): Raw => Object.fromEntries(kinds.map(k => [k, localStorage.getItem(BOAT_MIGRATION_KEYS[k])])) as Raw;
const equal = (a: Raw, b: Raw) => kinds.every(k => a[k] === b[k]);
const source = (raw: Raw) => ({ getItem: (key: string) => { const kind = kinds.find(k => BOAT_MIGRATION_KEYS[k] === key); return kind === undefined ? null : raw[kind]; } });
async function digest(raw: Raw) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(raw)));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
function download(data: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export default function BoatStorageVerificationPage() {
  const [checked, setChecked] = useState<Checked>();
  const [backupRequested, setBackupRequested] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("未検査。ボタンを押すまで保存領域を変更しません。");
  const [report, setReport] = useState<object>();
  const lock = useRef(false);
  async function perform(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await fn(); }
    catch { setReport(undefined); setConfirmed(false); setMessage("HOLD：照合または操作に失敗しました。元データは削除・上書きしていません。別タブの変更、既存ステージとの不一致、容量不足などを確認してください。"); }
    finally { lock.current = false; setBusy(false); }
  }
  function requireCurrent(): Checked {
    if (!checked || !equal(checked.raw, readRaw())) throw Error("source changed");
    return checked;
  }
  async function inspect() {
    await perform(async () => {
      setChecked(undefined); setReport(undefined); setBackupRequested(false); setConfirmed(false);
      const raw = readRaw();
      if (kinds.every(k => raw[k] === null)) throw Error("no source");
      const inspection = inspectBoatStorageMigration(source(raw));
      const sha = await digest(raw);
      if (!equal(raw, readRaw())) throw Error("source changed");
      setChecked({ raw, digest: sha, inspection });
      setMessage("旧データの確認完了。保存先は変更していません。");
    });
  }
  async function backup() {
    await perform(async () => {
      const c = requireCurrent();
      download({ format: "kurari-boat-storage-s4-backup-v1", capturedAt: new Date().toISOString(), sourceDigest: c.digest, keys: BOAT_MIGRATION_KEYS, raw: c.raw }, "boat-storage-backup-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json");
      setBackupRequested(true);
      setMessage("バックアップのダウンロードを開始しました。ファイルが保存されたことを自分で確認してください。");
    });
  }
  async function verifyBackupFile(file: File) {
    await perform(async () => {
      setReport(undefined);
      const c = requireCurrent();
      const backup = JSON.parse(await file.text());
      if (backup?.format !== "kurari-boat-storage-s4-backup-v1" ||
          !backup.raw || Object.keys(backup.raw).length !== kinds.length ||
          !kinds.every(k => Object.prototype.hasOwnProperty.call(backup.raw, k) &&
            backup.keys?.[k] === BOAT_MIGRATION_KEYS[k] &&
            backup.raw[k] === c.raw[k]) ||
          backup.sourceDigest !== c.digest ||
          await digest(Object.fromEntries(kinds.map(k => [k, backup.raw[k]])) as Raw) !== c.digest ||
          !equal(c.raw, readRaw())) throw Error("backup mismatch");
      setReport({ state: "BACKUP_FILE_EXACT_NOT_DELETE_AUTHORIZATION", sourceDigest: c.digest, expectedRecords: c.inspection.totalRecords, verifiedRecords: c.inspection.totalRecords, legacyUnchanged: true, active: false });
      setMessage("原本バックアップファイル完全一致。この画面では削除・上書きしません。通常ページの午前2時の日次整理は有効です。");
    });
  }
  async function verifyRecovery(file: File) {
    await perform(async () => {
      setReport(undefined);
      const originalLive = readRaw();
      const backup = JSON.parse(await file.text());
      if (backup?.format !== "kurari-boat-storage-s4-backup-v1" ||
          !backup.raw || Object.keys(backup.raw).length !== kinds.length ||
          !backup.keys || Object.keys(backup.keys).length !== kinds.length ||
          !kinds.every(k => Object.prototype.hasOwnProperty.call(backup.raw, k) &&
            backup.keys[k] === BOAT_MIGRATION_KEYS[k] &&
            (backup.raw[k] === null || typeof backup.raw[k] === "string"))) throw Error("invalid backup");
      const original = Object.fromEntries(kinds.map(k => [k, backup.raw[k]])) as Raw;
      if (await digest(original) !== backup.sourceDigest) throw Error("backup digest differs");
      const expected = inspectBoatStorageMigration(source(original));
      // Restore in an isolated temporary map, preserving raw strings and absent keys.
      // No writes to production LocalStorage or IndexedDB.
      const scratch = new Map<string, string>();
      for (const k of kinds) {
        const value = original[k];
        if (value !== null) scratch.set(BOAT_MIGRATION_KEYS[k], value);
      }
      const reconstructed = Object.fromEntries(kinds.map(k => [k, scratch.get(BOAT_MIGRATION_KEYS[k]) ?? null])) as Raw;
      const actual = inspectBoatStorageMigration(source(reconstructed));
      if (!equal(original, reconstructed) || await digest(reconstructed) !== backup.sourceDigest ||
          JSON.stringify(expected.groups) !== JSON.stringify(actual.groups) || !equal(originalLive, readRaw())) throw Error("recovery mismatch");
      setReport({ state: "BACKUP_RECOVERY_EXACT_DRY_RUN", sourceDigest: backup.sourceDigest,
        expectedRecords: expected.totalRecords, verifiedRecords: actual.totalRecords, groups: actual.groups,
        legacyUnchanged: true, active: false });
      setMessage("バックアップ完全復元検証成功（非破壊・一時領域）。現在の保存データは変更していません。");
    });
  }
  async function verify(copy: boolean) {
    await perform(async () => {
      setReport(undefined);
      const c = requireCurrent();
      if (!confirmed || !backupRequested) throw Error("backup not confirmed");
      if (copy) await stageBoatStorageMigration(localStorage, indexedDB, BOAT_S4_STAGE_DB);
      const result = await verifyBoatStagedMigration(localStorage, indexedDB, BOAT_S4_STAGE_DB);
      if (!equal(c.raw, readRaw()) || result.verifiedRecords !== c.inspection.totalRecords) throw Error("source changed");
      setReport({ state: result.state, verifiedAt: new Date().toISOString(), sourceDigest: c.digest, expectedRecords: c.inspection.totalRecords, verifiedRecords: result.verifiedRecords, groups: result.groups, legacyUnchanged: true, active: false });
      setMessage("完全一致：VERIFIED_COPY_NOT_ACTIVE。コピーは検証済みですが、保存先は切り替えていません。");
    });
  }
  return <main style={{maxWidth:820,margin:"32px auto",padding:24,fontFamily:"system-ui,sans-serif",lineHeight:1.7}}>
    <h1>競艇保存データ S-4 検証</h1>
    <p>このブラウザ内で4種類の保存データを確認します。外部へ原文を送信しません。通常ページの保存機能・自動整理はこの画面で起動しません。</p>
    <p>競艇サイトの他のタブを閉じ、未保存の入力がないことを確認してください。検証中は別タブで保存しないでください。</p>
    <button disabled={busy} onClick={()=>void inspect()}>1. 旧データを確認</button>
    {checked && <>
      <table style={{width:"100%",textAlign:"left",margin:"16px 0"}}><thead><tr><th>種類</th><th>存在</th><th>件数</th><th>UTF-16換算バイト</th></tr></thead><tbody>
      {checked.inspection.groups.map(g=><tr key={g.kind}><td>{labels[g.kind]}</td><td>{g.present?"あり":"なし"}</td><td>{g.count}</td><td>{g.utf16Bytes.toLocaleString()}</td></tr>)}
      </tbody></table>
      <p>合計：{checked.inspection.totalRecords}件。容量はJSON文字列の換算値であり、IndexedDBの物理容量ではありません。</p>
      <button disabled={busy} onClick={()=>void backup()}>2. 原本バックアップをダウンロード</button>
      <p><label>保存したバックアップJSONの完全一致確認：<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const file=e.target.files?.[0]; if(file) void verifyBackupFile(file); e.target.value="";}}/></label></p>
      <p><label><input type="checkbox" checked={confirmed} disabled={busy||!backupRequested} onChange={e=>setConfirmed(e.target.checked)}/> ファイルの保存を確認し、非破壊コピーに同意します</label></p>
      <button disabled={busy||!confirmed||!backupRequested} onClick={()=>void verify(true)}>3. コピーと完全一致検証</button>{" "}
      <button disabled={busy||!confirmed||!backupRequested} onClick={()=>void verify(false)}>既存コピーを再検証</button>
    </>}
    <p><label>バックアップからの完全復元検証（現在の原本がなくても可能・書込みなし）：<input data-s7-recovery type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const file=e.target.files?.[0]; if(file) void verifyRecovery(file); e.target.value="";}}/></label></p>
    <p role="status" data-s4-status>{message}</p>
    {report && <><h2>照合証跡（原文なし）</h2><textarea readOnly rows={14} style={{width:"100%"}} aria-label="照合証跡" value={JSON.stringify(report,null,2)}/></>}
    <p>本番切替・旧localStorage削除はこの画面では行いません。検証後も通常ページを開くと旧保存方式のままです。</p>
  </main>;
}
