import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const require = createRequire(import.meta.url);
const modules = new Map();
function load(file) {
  if (file === "src/lib/assetPath.ts") return { withBasePath: (p) => p };
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const js = ts.transpileModule(read(file), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  new Function("exports", "module", "require", js)(module.exports, module, (name) => {
    if (!name.startsWith(".")) return require(name);
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
    const found = [base, base + ".ts", base + ".tsx"].find(p => fs.existsSync(path.join(root, p)));
    if (!found) throw Error("Missing test module " + name);
    return load(found);
  });
  return module.exports;
}
const parser = load("src/lib/boatPredictionParser.ts");
const bets = load("src/lib/boatBetParser.ts");
const storage = load("src/lib/boatPredictionStorage.ts");
const johnson = load("src/lib/boatJohnsonPredictionStorage.ts");
const monthly = load("src/lib/boatPredictionMonthlyReviewContext.ts");
const review = load("src/lib/boatReviewSummaryBuilder.ts");
const { BoatPredictionTicketPreview: Preview } = load("src/components/boatrace/BoatPredictionTicketPreview.tsx");
const { BoatPredictionPastePanel: PastePanel } = load("src/components/boatrace/BoatPredictionPastePanel.tsx");
const labels = ["厚め", "厚め", "本線", "本線", "本線", "中穴", "中穴", "中穴", "大穴", "大穴"];
const combinations = ["1-2-3", "1-3-2", "1-2-4", "1-4-2", "2-1-3", "2-3-1", "3-1-2", "3-2-1", "4-1-2", "4-2-1"];
const countGroups = (tickets) => tickets.reduce((out, t) => ({ ...out, [t.group]: (out[t.group] ?? 0) + 1 }), {});
const expected = { 厚め: 2, 本線: 3, 中穴: 3, 大穴: 2 };
const fixture = (date = "2032-02-29", raceNo = 1) => [
  "【" + date + " 戸田 " + raceNo + "R】", "date: " + date, "venue: 戸田", "race: " + raceNo + "R",
  "purchasePoints: 10", "investmentYen: 1000", "", "【出走表】", "テスト用の模擬予想",
  "【進入想定】", "123/456", "【展示】", "未取得", "【水面】", "未取得", "【展開】", "テスト",
  "【買い目】", ...combinations.map((v, i) => String(i + 1).padStart(2, "0") + " | 3連単 | " + v + " | " + labels[i]),
  "【設計メモ】", "区分保持テスト",
].join("\n");
const text = fixture();
function record(raw = text) {
  const summary = bets.parseBoatBets(raw);
  return { raceKey: "boat-prediction:test-race", raceId: "test-race", date: "2032-02-29", venueName: "戸田", venueCode: "02", raceNo: 1,
    predictionText: raw, rawPredictionText: raw, tickets: parser.parseBoatPredictionTickets(raw),
    parsedBets: summary.bets, betSummary: summary, parserVersion: summary.parserVersion, parseStatus: summary.parseStatus,
    savedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
}
function fakeStorage(t) {
  const old = globalThis.window, map = new Map();
  globalThis.window = { localStorage: { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) } };
  t.after(() => { if (old === undefined) delete globalThis.window; else globalThis.window = old; });
  return map;
}
const pageAst = ts.createSourceFile("PredictionPage.tsx", read("src/pages/PredictionPage.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function pageFunction(name, scope) {
  let init;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(pageAst) === name) init = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(pageAst); assert.ok(init, "Missing production handler " + name);
  const js = ts.transpileModule("const value = " + init.getText(pageAst) + ";", {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(scope), js + "\nreturn value;")(...Object.values(scope));
}
function nodes(node) {
  if (!node || typeof node !== "object") return [];
  return [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];
}

test("canonical 2/3/3/2 labels and ten trifectas are preserved", () => {
  const tickets = parser.parseBoatPredictionTickets(text);
  assert.deepEqual(countGroups(tickets), expected);
  assert.deepEqual(parser.countBoatPredictionTicketsByType(tickets), { total: 10, trifecta: 10, exacta: 0, other: 0 });
  assert.deepEqual(tickets.map(t => t.index), Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, "0")));
  assert.deepEqual(tickets.map(t => t.combination), combinations);
  assert.deepEqual(tickets.map(t => t.note), bets.parseBoatBets(text).bets.map(t => t.sourceLine));
});
for (const group of ["中穴", "大穴", "穴狙い", "穴", "厚め", "本線", "その他"]) {
  test("label normalization keeps compatibility: " + group, () => {
    const bet = { type: "trifecta", label: group, normalized: "1-2-3", numbers: [1, 2, 3], sourceLine: "fixture " + group };
    assert.equal(parser.predictionTicketFromParsedBet(bet, 0).group, group === "穴" ? "穴狙い" : group);
  });
}
test("legacy section headings also retain medium and long odds labels", () => {
  const raw = "【買い目】\n3連単（中穴1点）\n01 1-2-3\n3連単（大穴1点）\n02 2-1-3";
  assert.deepEqual(parser.parseBoatPredictionTickets(raw).map(t => t.group), ["中穴", "大穴"]);
});
test("preview displays all four labels and ten articles", () => {
  const html = renderToStaticMarkup(React.createElement(Preview, { tickets: parser.parseBoatPredictionTickets(text) }));
  assert.equal((html.match(/<article/g) ?? []).length, 10);
  for (const [label, count] of Object.entries(expected)) assert.equal((html.match(new RegExp(">" + label + "<", "g")) ?? []).length, count);
  assert.ok(!html.includes("穴狙い"));
  assert.match(html, /買い目数 10/); assert.match(html, /3連単 10/); assert.match(html, /2連単 0/);
});
for (const [group, background, color] of [
  ["厚め", "rgba(33, 58, 103, 0.92)", "#ffffff"],
  ["本線", "rgba(219, 244, 247, 0.96)", "#12324a"],
  ["中穴", "rgba(255, 239, 221, 0.96)", "#7a4a1f"],
  ["大穴", "rgba(238, 232, 252, 0.96)", "#62468c"],
  ["穴狙い", "rgba(255, 239, 221, 0.96)", "#7a4a1f"],
]) {
  test("preview color and label: " + group, () => {
    const html = renderToStaticMarkup(React.createElement(Preview, { tickets: [{ index: "01", betType: "3連単", combination: "1-2-3", group }] }));
    assert.ok(html.includes("background:" + background)); assert.ok(html.includes("color:" + color)); assert.ok(html.includes(">" + group + "<"));
  });
}
test("local save and reload preserve labels and source text", t => {
  fakeStorage(t); const original = record();
  storage.upsertBoatPredictionRecord(original);
  const after = storage.loadBoatPredictionRecords()[original.raceKey];
  assert.deepEqual(countGroups(after.tickets), expected);
  assert.equal(after.predictionText, original.predictionText); assert.equal(after.rawPredictionText, original.rawPredictionText);
  assert.equal(after.savedAt, original.savedAt);
});
test("Johnson conversion, save, reload and JSON payload retain all labels", t => {
  fakeStorage(t); const original = record();
  const converted = johnson.buildBoatJohnsonRecordFromPredictionRecord(original);
  assert.deepEqual(countGroups(converted.tickets), expected);
  assert.equal(converted.johnsonText, original.predictionText);
  assert.equal(converted.sourceRecordSavedAt, original.savedAt);
  assert.equal(johnson.upsertBoatJohnsonPredictionRecord(converted).ok, true);
  const loaded = johnson.loadBoatJohnsonPredictionRecords()[original.raceKey];
  assert.deepEqual(countGroups(loaded.tickets), expected);
  const payload = JSON.parse(JSON.stringify(johnson.buildBoatJohnsonGeneratedPayload({ [loaded.raceKey]: loaded })));
  assert.deepEqual(countGroups(payload.records[0].tickets), expected);
  assert.deepEqual(parser.parseBoatPredictionTickets(payload.records[0].johnsonText).map(t => t.group), labels);
});
test("existing prediction TXT serializer preserves the raw labels", () => {
  const original = record();
  const txt = review.buildBoatPredictionSummaryText({ date: original.date, venueName: original.venueName,
    races: [{ raceNo: 1, race: { raceNo: 1, racers: [] }, prediction: original }] });
  const decoded = new TextDecoder().decode(new TextEncoder().encode(txt));
  assert.ok(decoded.includes(original.predictionText));
  assert.deepEqual(countGroups(parser.parseBoatPredictionTickets(decoded)), expected);
});
test("old collapsed tickets are not bulk changed; original text can recover labels", t => {
  fakeStorage(t); const old = record();
  old.tickets = old.tickets.map(ticket => ({ ...ticket, group: ["中穴", "大穴"].includes(ticket.group) ? "穴狙い" : ticket.group }));
  const before = JSON.stringify(old);
  storage.upsertBoatPredictionRecord(old);
  const loaded = storage.loadBoatPredictionRecords()[old.raceKey];
  assert.equal(loaded.tickets.filter(ticket => ticket.group === "穴狙い").length, 5);
  assert.deepEqual(countGroups(parser.parseBoatPredictionTickets(loaded.rawPredictionText)), expected);
  assert.equal(JSON.stringify(old), before);
  assert.equal(loaded.savedAt, old.savedAt);
});
test("raw text with only generic odds labels cannot be invented into medium or long labels", () => {
  const generic = "【買い目】\n3連単（穴狙い2点）\n01 1-2-3\n02 2-1-3";
  assert.deepEqual(parser.parseBoatPredictionTickets(generic).map(t => t.group), ["穴狙い", "穴狙い"]);
});
test("repeated parse, hydrate and Johnson conversion preserve category counts", () => {
  const first = storage.hydrateBoatPredictionRecord(record());
  const second = storage.hydrateBoatPredictionRecord(first);
  assert.deepEqual(second.tickets, first.tickets);
  assert.deepEqual(parser.parseBoatPredictionTickets(text), parser.parseBoatPredictionTickets(text));
  assert.deepEqual(countGroups(johnson.buildBoatJohnsonRecordFromPredictionRecord(second).tickets), expected);
});

for (const [stage, deadlineOffset, startOffset, confirmed, legacy] of [
  ["締切前", 30, 35, false], ["締切後", -5, 5, false], ["発走後", -20, -10, false], ["結果確定後", -40, -30, true],
  ["旧保存予想の明示的な再保存", -40, -30, true, true],
]) {
  test("production save handler accepts selected valid reference prediction: " + stage, t => {
    fakeStorage(t);
    const actualNow = new Date(), date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(actualNow);
    const timeAt = offset => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" }).format(new Date(actualNow.getTime() + offset * 60_000));
    const race = { raceNo: 1, raceId: "synthetic-reference-race", deadlineTime: timeAt(deadlineOffset), startTime: timeAt(startOffset),
      result: confirmed ? { status: "confirmed", finishOrder: ["1", "2", "3"] } : { status: "pending" } };
    const raw = fixture(date), venue = { venueName: "戸田", venueCode: "02" }, scope = {
      parseBoatPredictionTickets: parser.parseBoatPredictionTickets, parseBoatBets: bets.parseBoatBets,
      toPredictionTickets: parsed => parsed.map(parser.predictionTicketFromParsedBet), buildParsedBetSummaryFromTickets: () => { throw Error("Valid raw text should parse"); },
      resolveLegacyPredictionTicketGroups: parser.resolveLegacyPredictionTicketGroups, resolveLegacyPredictionBetGroups: parser.resolveLegacyPredictionBetGroups,
      setPredictionTickets: () => {}, setParsedBetSummary: () => {}, setInvestmentAmount: () => {}, setIsBetAutoApplied: () => {},
    };
    const sync = pageFunction("syncPredictionTicketsFromText", scope);
    const old = legacy ? { ...record(raw), date, raceKey: "boat-prediction:" + race.raceId, raceId: race.raceId } : undefined;
    if (old) {
      old.tickets = old.tickets.map(ticket => ({ ...ticket, group: ["中穴", "大穴"].includes(ticket.group) ? "穴狙い" : ticket.group }));
      storage.upsertBoatPredictionRecord(old);
      assert.equal(storage.loadBoatPredictionRecords()[old.raceKey].tickets.filter(ticket => ticket.group === "穴狙い").length, 5);
    }
    const validation = pageFunction("getCanonicalPredictionValidationIssue", { selectedVenue: venue, selectedRace: race,
      activePredictionDate: date, validateBoatPredictionCanonicalSelection: bets.validateBoatPredictionCanonicalSelection });
    let saved, message;
    const save = pageFunction("handleSavePrediction", { selectedVenue: venue, selectedRace: race,
      selectedRaceKey: "boat-prediction:" + race.raceId, activePredictionDate: date, predictionText: raw,
      savedPracticeResultRecord: null, isInvestmentAmountManual: false, savedPredictionRecord: old,
      syncPredictionTicketsFromText: sync, getCanonicalPredictionValidationIssue: validation,
      preserveBoatPredictionMonthlyReviewSnapshot: monthly.preserveBoatPredictionMonthlyReviewSnapshot,
      monthlyReviewSnapshot: { referenceMonth: null, referenceStatus: "UNAVAILABLE" },
      upsertBoatPredictionRecord: storage.upsertBoatPredictionRecord,
      setSavedPredictionRecord: value => { saved = value; }, setPredictionRecordsVersion: () => {},
      setInvestmentAmount: () => {}, setIsBetAutoApplied: () => {}, setSavedMessage: value => { message = value; },
    });
    const panel = PastePanel({ value: raw, raceLabel: "戸田 1R", tickets: parser.parseBoatPredictionTickets(raw), onSave: save, onChange: () => {} });
    const button = nodes(panel).find(n => n.type === "button" && n.props.children === "保存");
    assert.ok(button); assert.ok(!button.props.disabled);
    const beforeSave = Date.now(); button.props.onClick(); const afterSave = Date.now();
    assert.equal(message, "予想を保存しました"); assert.ok(saved);
    assert.ok(Date.parse(saved.savedAt) >= beforeSave && Date.parse(saved.savedAt) <= afterSave, "Saved time must be actual save time, never backdated");
    assert.deepEqual(countGroups(saved.tickets), expected);
    assert.equal(saved.predictionText, raw); assert.equal(saved.rawPredictionText, raw);
    const reloaded = storage.loadBoatPredictionRecords()[saved.raceKey];
    assert.equal(reloaded.savedAt, saved.savedAt); assert.deepEqual(countGroups(reloaded.tickets), expected);
  });
}

// G-7-A-4: saved-state reproduction (no real browser data).
const legacyFixtureRecord = () => {
  const old = record();
  const collapse = value => ["中穴", "大穴"].includes(value) ? "穴狙い" : value;
  old.tickets = old.tickets.map(ticket => ({ ...ticket, group: collapse(ticket.group) }));
  old.parsedBets = old.parsedBets.map(bet => ({ ...bet, label: collapse(bet.label) }));
  old.betSummary = { ...old.betSummary, bets: old.parsedBets };
  return old;
};

test("A4: old stored 10 tickets no longer mask the explicit raw groups", () => {
  const old = legacyFixtureRecord(), before = JSON.stringify(old);
  const sync = pageFunction("syncPredictionTicketsFromText", {
    parseBoatPredictionTickets: parser.parseBoatPredictionTickets, parseBoatBets: bets.parseBoatBets,
    toPredictionTickets: parsed => parsed.map(parser.predictionTicketFromParsedBet),
    resolveLegacyPredictionTicketGroups: parser.resolveLegacyPredictionTicketGroups,
    resolveLegacyPredictionBetGroups: parser.resolveLegacyPredictionBetGroups,
    buildParsedBetSummaryFromTickets: () => { throw Error("Valid raw text should parse"); },
    setPredictionTickets: () => {}, setParsedBetSummary: () => {}, setInvestmentAmount: () => {}, setIsBetAutoApplied: () => {},
  });
  const actual = sync(old.predictionText, { preferredTickets: old.tickets, preferredBetSummary: old.betSummary });
  assert.deepEqual(countGroups(actual.tickets), expected);
  assert.deepEqual(actual.betSummary.bets.map(bet => bet.label), labels);
  assert.equal(JSON.stringify(old), before);
  const html = renderToStaticMarkup(React.createElement(Preview, { tickets: actual.tickets }));
  assert.equal((html.match(/>大穴</g) ?? []).length, 2);
  assert.equal((html.match(/>中穴</g) ?? []).length, 3);
  assert.ok(!html.includes("穴狙い"));
});

test("A4: Johnson resolves groups without mutating prediction original or source savedAt", () => {
  const old = legacyFixtureRecord(), before = JSON.stringify(old);
  const converted = johnson.buildBoatJohnsonRecordFromPredictionRecord(old);
  assert.ok(converted);
  assert.deepEqual(countGroups(converted.tickets), expected);
  assert.deepEqual(converted.parsedBets.map(bet => bet.label), labels);
  assert.deepEqual(converted.betSummary.bets.map(bet => bet.label), labels);
  assert.equal(converted.sourceRecordSavedAt, old.savedAt);
  assert.equal(converted.predictionText, old.predictionText);
  assert.equal(JSON.stringify(old), before);
});

test("A4: reading legacy localStorage is byte-preserving, even if hydration adds fields", t => {
  const map = fakeStorage(t), old = legacyFixtureRecord();
  delete old.updatedAt;
  const raw = JSON.stringify({ [old.raceKey]: old });
  map.set(storage.BOAT_PREDICTION_STORAGE_KEY, raw);
  storage.loadBoatPredictionRecords();
  assert.equal(map.get(storage.BOAT_PREDICTION_STORAGE_KEY), raw);
});

for (const [name, alter] of [
  ["combination mismatch", (old, src) => { old.tickets[5].combination = "6-5-4"; }],
  ["index mismatch", (old, src) => { old.tickets[5].index = "11"; }],
  ["bet type mismatch", (old, src) => { old.tickets[5].betType = "2連単"; }],
  ["duplicate key", (old, src) => { old.tickets[5] = { ...old.tickets[6] }; }],
  ["missing original number", (old, src) => { src.bets[5].index = undefined; }],
  ["warning parse", (old, src) => { src.parseStatus = "warning"; }],
  ["invalid rows", (old, src) => { src.invalidRows = ["bad row"]; }],
  ["duplicate rows", (old, src) => { src.duplicateRows = ["duplicate"]; }],
  ["no explicit source class", (old, src) => { src.bets = src.bets.map(b => ({ ...b, label: ["中穴", "大穴"].includes(b.label) ? "穴狙い" : b.label })); }],
]) {
  test("A4: cannot infer a class from " + name, () => {
    const old = legacyFixtureRecord(), src = bets.parseBoatBets(old.predictionText);
    alter(old, src);
    assert.deepEqual(parser.resolveLegacyPredictionTicketGroups(old.tickets, src), old.tickets);
  });
}

test("A4: explicit stored class is not overwritten; reordered tickets match by identity", () => {
  const old = legacyFixtureRecord(), src = bets.parseBoatBets(old.predictionText);
  old.tickets[5].group = "大穴";
  old.tickets.reverse();
  const resolved = parser.resolveLegacyPredictionTicketGroups(old.tickets, src);
  assert.equal(resolved.find(t => t.index === "06").group, "大穴");
  assert.equal(resolved.find(t => t.index === "07").group, "中穴");
  assert.equal(resolved.find(t => t.index === "10").group, "大穴");
});

for (const [changed, legacyKey] of [[false, false], [true, false], [false, true]]) {
  test("A4: Johnson current draft saves only when changed: " + changed + "; legacy key: " + legacyKey, () => {
    const old = legacyFixtureRecord();
    if (legacyKey) old.raceKey = storage.buildBoatPredictionRaceKey({ date: old.date, venueName: old.venueName, raceNo: old.raceNo });
    const draft = changed ? old.predictionText + "\n編集済み" : old.predictionText;
    let writes = 0, exported;
    const summary = bets.parseBoatBets(draft);
    const sync = () => ({ tickets: parser.parseBoatPredictionTickets(draft), betSummary: summary });
    const handler = pageFunction("saveJohnsonPrediction", {
      loadBoatPredictionRecords: () => ({ [old.raceKey]: old }), selectedVenue: { venueName: old.venueName, venueCode: old.venueCode },
      selectedRace: { raceNo: old.raceNo, raceId: old.raceId }, selectedRaceKey: legacyKey ? "boat-prediction:current-key" : old.raceKey, predictionText: draft,
      buildBoatPredictionRaceKey: storage.buildBoatPredictionRaceKey,
      activePredictionDate: old.date, setSavedMessage: () => {}, getBoatJohnsonTextIntegrityIssue: () => null,
      syncPredictionTicketsFromText: sync, savedPracticeResultRecord: null, isInvestmentAmountManual: false,
      getCanonicalPredictionValidationIssue: () => null, preserveBoatPredictionMonthlyReviewSnapshot: () => undefined,
      monthlyReviewSnapshot: undefined, upsertBoatPredictionRecord: next => { writes++; assert.equal(next.predictionText, draft); return { [old.raceKey]: next }; },
      setSavedPredictionRecord: () => {}, setInvestmentAmount: () => {}, setIsBetAutoApplied: () => {},
      getSavedBoatJohnsonTextIntegrityIssue: () => null, loadBoatJohnsonPredictionRecords: () => ({}), loadBoatPracticeResultRecords: () => ({}),
      buildBoatJohnsonRecordsFromPredictionRecords: johnson.buildBoatJohnsonRecordsFromPredictionRecords,
      pruneBoatJohnsonPredictionRecordsByDate: johnson.pruneBoatJohnsonPredictionRecordsByDate,
      saveBoatJohnsonPredictionRecords: records => ({ ok: true, records }), buildBoatJohnsonGeneratedPayload: johnson.buildBoatJohnsonGeneratedPayload,
      buildDownloadableJohnsonPayloadText: payload => { exported = payload; return JSON.stringify(payload); }, setPredictionRecordsVersion: () => {},
    });
    handler({ includeCurrentDraft: true });
    assert.equal(writes, changed ? 1 : 0);
    assert.deepEqual(countGroups(exported.records[0].tickets), expected);
    if (!changed) assert.equal(exported.records[0].sourceRecordSavedAt, old.savedAt);
  });
}

// G-7-A-6: two preview patterns from the screenshots, reconstructed as test data.
const screenshotPatterns = [
  ["1-3-4", "1-4-3", "1-2-3", "1-3-2", "1-4-5", "4-1-3", "3-1-4", "1-5-4", "4-5-1", "4-5-6"],
  ["3-2-4", "2-3-4", "3-4-2", "2-4-3", "3-2-1", "4-3-2", "3-4-1", "2-3-5", "4-2-5", "4-1-6"],
];
const previewGroupCounts = html => Object.fromEntries(Object.keys(expected).map(g => [g, (html.match(new RegExp(">" + g + "<", "g")) ?? []).length]));
for (const [n, pattern] of screenshotPatterns.entries()) {
  for (const headingStyle of [false, true]) {
    test("A6: mixed new/old preview pattern " + n + ", heading=" + headingStyle, () => {
      const raw = headingStyle
        ? ["【買い目】", ...["厚め","本線","中穴","大穴"].flatMap((g, j) => {
            const rows = pattern.flatMap((c,i) => labels[i] === g ? [String(i+1).padStart(2,"0") + " " + c] : []);
            return ["3連単（" + g + rows.length + "点）", ...rows];
          }), "【設計メモ】", "synthetic"].join("\n")
        : ["【買い目】", ...pattern.map((c,i) => String(i+1).padStart(2,"0") + " | 3連単 | " + c + " | " + labels[i]), "【設計メモ】", "synthetic"].join("\n");
      const parsed = bets.parseBoatBets(raw);
      assert.equal(parsed.parseStatus, "ready");
      const newTickets = parser.parseBoatPredictionTickets(raw);
      assert.deepEqual(countGroups(newTickets), expected);
      const oldTickets = newTickets.map(t => ({ ...t, group: ["中穴","大穴"].includes(t.group) ? "穴狙い" : t.group }));
      const oldBets = parsed.bets.map((b,i) => ({ ...b, label: i >= 5 ? (headingStyle ? "3連単（穴狙い5点）" : "穴狙い") : b.label }));
      const before = JSON.stringify([oldTickets, oldBets]);
      const fixed = parser.resolveLegacyPredictionTicketGroups(oldTickets, parsed);
      const fixedBets = parser.resolveLegacyPredictionBetGroups(oldBets, parsed);
      assert.deepEqual(countGroups(fixed), expected);
      assert.deepEqual(fixed.map(t => t.combination), pattern);
      assert.deepEqual(fixedBets.slice(5).map(b => b.label), labels.slice(5));
      assert.deepEqual(previewGroupCounts(renderToStaticMarkup(React.createElement(Preview, { tickets: fixed }))), expected);
      assert.deepEqual(previewGroupCounts(renderToStaticMarkup(React.createElement(Preview, { tickets: newTickets }))), expected);
      assert.equal(JSON.stringify([oldTickets,oldBets]), before);
    });
  }
}
test("A6: ambiguous legacy source heading cannot invent a group", () => {
  const old = legacyFixtureRecord(), source = bets.parseBoatBets(old.predictionText);
  source.bets = source.bets.map((b,i) => i >= 5 ? { ...b, label: "3連単（中穴・大穴5点）" } : b);
  assert.deepEqual(parser.resolveLegacyPredictionTicketGroups(old.tickets, source), old.tickets);
});
