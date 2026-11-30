import assert from "node:assert/strict";
import { loadOfficialResultFixture } from "./fixtures/official-results-20261122/load.mjs";
import test from "node:test";
import { load } from "cheerio";
import {
  mergeRaceResult,
  parseDetailedResultPage,
  parseResultListPage,
  shouldSkipRaceUpdate,
} from "./updateBoatTodayRaceDetails.mjs";

const fixture = loadOfficialResultFixture();
const feed = fixture.initial;
const cases = [
  { name: "naruto", code: "14", race: 1, boats: [1, 2, 3, 4, 5, 6], st: [".20", ".23", ".25", ".32", ".45", ".46"], order: ["1", "2", "4"], names: ["向後 龍一", "武田 信一", "重富 伸也", "本村 大", "熊本 英一", "一宮 めい"] },
  { name: "suminoe", code: "12", race: 3, boats: [1, 5, 2, 3, 4, 6], st: [".07", ".15", ".08", ".16", ".11", ".14"], order: ["1", "2", "5"] },
  { name: "omura", code: "24", race: 3, boats: [1, 2, 3, 6, 4, 5], st: [".27", ".24", ".25", ".15", ".12", ".19"], order: ["4", "6", "3"] },
  { name: "toda", code: "02", race: 1, boats: [1, 2, 3, 4, 5, 6], st: [".11", ".15", ".18", ".25", ".29", ".23"], order: ["1", "4", "2"] },
  { name: "tsu", code: "09", race: 1, boats: [1, 2, 3, 4, 5, 6], st: [".15", ".22", ".19", ".22", ".21", ".33"], order: ["1", "2", "4"] },
];
const detailHtml = (item) => fixture.details[`${item.name}-${item.race}`];
const listHtml = (item) => fixture.lists[item.name];
const detailUrl = (item) => `https://www.boatrace.jp/owpc/pc/race/raceresult?rno=${item.race}&jcd=${item.code}&hd=20261122`;
const listUrl = (item) => `https://www.boatrace.jp/owpc/pc/race/resultlist?jcd=${item.code}&hd=20261122`;
const timestamp = "2026-11-22T20:00:00+09:00";

for (const item of cases) {
  test(`${item.name} ${item.race}R: 公式DOMの6艇・ST・着順が一致`, () => {
    const parsed = parseDetailedResultPage(detailHtml(item));
    assert.deepEqual(parsed.finishOrder, item.order);
    assert.deepEqual(parsed.startInfos.map((row) => row.frameNo), item.boats);
    assert.deepEqual(parsed.startInfos.map((row) => row.st), item.st);
    assert.deepEqual(parsed.startInfos.map((row) => Number(row.course)), [1, 2, 3, 4, 5, 6]);
    assert.ok(parsed.startInfos.every((row) => row.courseEvidence === "OFFICIAL_DOM_VERIFIED_6_BOATS"));
    for (const finisher of parsed.finishers) {
      const start = parsed.startInfos.find((row) => row.frameNo === finisher.frameNo);
      assert.equal(finisher.st, start.st);
      assert.equal(finisher.course, Number(start.course));
      if (item.names) assert.equal(finisher.name, item.names[finisher.frameNo - 1]);
    }
  });
}

test("鳴門の旧誤STを再取得し、一覧・個別・既存値の結合後も6艇を保持", () => {
  const item = cases[0];
  const old = feed.venues.find((venue) => venue.venueCode === item.code).races.find((race) => race.raceNo === item.race);
  assert.equal(old.result.finishers.find((row) => row.frameNo === 2).st, ".25");
  assert.equal(shouldSkipRaceUpdate(old, "results"), false);
  const listed = parseResultListPage(listHtml(item), { sourceUrl: listUrl(item), fetchedAt: timestamp }).find((race) => race.raceNo === item.race).result;
  const detailed = { ...parseDetailedResultPage(detailHtml(item)), status: "confirmed", source: "official:owpc-html+raceresult", sourceUrl: detailUrl(item), fetchedAt: timestamp };
  const merged = mergeRaceResult(old.result, mergeRaceResult(listed, detailed, { expectedRaceNo: item.race }));
  assert.equal(merged.status, "confirmed");
  assert.equal(merged.startInfos.length, 6);
  assert.equal(merged.finishers.find((row) => row.frameNo === 2).st, ".23");
  assert.deepEqual(merged.startInfos.map((row) => row.st), item.st);
});

for (const item of cases.slice(1, 3)) {
  test(`${item.name} 3R: 旧pending+払戻は公式の着順確認後にconfirmedへ進む`, () => {
    const old = feed.venues.find((venue) => venue.venueCode === item.code).races.find((race) => race.raceNo === item.race);
    assert.equal(old.result.status, "pending");
    assert.ok(old.result.payout3tan);
    const listed = parseResultListPage(listHtml(item), { sourceUrl: listUrl(item), fetchedAt: timestamp }).find((race) => race.raceNo === item.race).result;
    const detailed = { ...parseDetailedResultPage(detailHtml(item)), status: "confirmed", source: "official:owpc-html+raceresult", sourceUrl: detailUrl(item), fetchedAt: timestamp };
    const merged = mergeRaceResult(old.result, mergeRaceResult(listed, detailed, { expectedRaceNo: item.race }));
    assert.equal(merged.status, "confirmed");
    assert.deepEqual(merged.finishOrder, item.order);
    assert.equal(merged.startInfos.length, 6);
  });
}

test("払戻だけではpendingをconfirmedへ昇格させない", () => {
  const result = mergeRaceResult({ status: "pending", finishOrder: [] }, { status: "pending", finishOrder: [], payout3tan: { combination: "1-2-3", payout: "900円" } });
  assert.equal(result.status, "pending");
  assert.deepEqual(result.finishOrder, []);
  assert.equal(result.payout3tan.payout, "900円");
});

test("6艇欠損・重複・艇色不一致・ST欠損ではコースとSTを確定しない", () => {
  const source = detailHtml(cases[0]);
  for (const mutate of [
    ($) => $(".table1_boatImage1").last().remove(),
    ($) => $(".table1_boatImage1Number").eq(1).text("1"),
    ($) => $(".table1_boatImage1Number").eq(1).attr("class", "table1_boatImage1Number is-type3"),
    ($) => $(".table1_boatImage1TimeInner").eq(1).text("未取得"),
  ]) {
    const $ = load(source);
    mutate($);
    const parsed = parseDetailedResultPage($.html());
    assert.equal(parsed.startInfo, undefined);
    assert.ok(parsed.finishers.every((row) => !Object.hasOwn(row, "course") && row.st === ""));
  }
});

test("F/LのSTと注記を行内に保持し、他艇のSTを流用しない", () => {
  const $ = load(detailHtml(cases[0]));
  $(".table1_boatImage1TimeInner").eq(1).text("F.02");
  $(".table1_boatImage1TimeInner").eq(2).text("L.05");
  const parsed = parseDetailedResultPage($.html());
  assert.equal(parsed.startInfos[1].flag, "F");
  assert.equal(parsed.startInfos[1].st, ".02");
  assert.equal(parsed.startInfos[2].flag, "L");
  assert.equal(parsed.startInfos[2].st, ".05");
});

test("STを取得できない再取得では旧誤STをfinishersへ引き継がない", () => {
  const item = cases[0];
  const old = feed.venues.find((venue) => venue.venueCode === item.code).races.find((race) => race.raceNo === item.race).result;
  const $ = load(detailHtml(item));
  $(".table1_boatImage1TimeInner").eq(1).text("未取得");
  const candidate = { ...parseDetailedResultPage($.html()), status: "confirmed", source: "official:owpc-html+raceresult", sourceUrl: detailUrl(item), fetchedAt: timestamp };
  const merged = mergeRaceResult(old, candidate);
  assert.equal(merged.startInfos.length, 0);
  assert.ok(merged.finishers.every((row) => row.st === "" && !Object.hasOwn(row, "course")));
});

test("別レースURLのST訂正は検証済みの既存6艇STを変えない", () => {
  const item = cases[0];
  const parsed = parseDetailedResultPage(detailHtml(item));
  const base = { ...parsed, status: "confirmed", source: "official:owpc-html+raceresult", sourceUrl: detailUrl(item), fetchedAt: "2026-11-22T19:00:00+09:00" };
  const changed = { ...parsed, finishers: parsed.finishers.map((row) => ({ ...row, st: ".99" })),
    source: "official:owpc-html+raceresult", sourceUrl: detailUrl({ ...item, race: 2 }), fetchedAt: timestamp };
  const merged = mergeRaceResult(base, changed);
  assert.deepEqual(merged.startInfos, base.startInfos);
  assert.deepEqual(merged.finishers.map((row) => row.st), base.finishers.map((row) => row.st));
});

test("結果一覧と個別結果のR番号が違えば6艇STを採用しない", () => {
  const item = cases[0];
  const listed = parseResultListPage(listHtml(item), { sourceUrl: listUrl(item), fetchedAt: timestamp }).find((race) => race.raceNo === item.race).result;
  const detailed = { ...parseDetailedResultPage(detailHtml(item)), status: "confirmed", source: "official:owpc-html+raceresult",
    sourceUrl: detailUrl({ ...item, race: 2 }), fetchedAt: timestamp };
  const merged = mergeRaceResult(listed, detailed, { expectedRaceNo: 1 });
  assert.deepEqual(merged.startInfos, []);
  assert.ok(merged.finishers.every((row) => row.st === "" && !Object.hasOwn(row, "course")));
});
