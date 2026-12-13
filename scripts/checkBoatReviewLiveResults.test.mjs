import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { loadOfficialResultFixture } from "./fixtures/official-results-20261122/load.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("historical post-fetch Review keeps 149 results separate from zero predictions", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-after-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const { buildBoatReviewPagePerformance } = await server.ssrLoadModule("/src/lib/boatReviewPerformanceMetrics.ts");
	const feed = loadOfficialResultFixture().reviewAfter;
	const groups = buildLiveBoatReviewVenueGroups({ date: "2026-11-22", feed, predictions: [], practiceResults: [] });
	const metrics = buildBoatReviewPagePerformance(groups);
	assert.equal(metrics.officialResultCount, 149);
	assert.equal(metrics.missingResultRaceCount, 19);
	assert.equal(metrics.predictionRaceCount, 0);
	for (const [code, raceNo, order, payout] of [["14", 1, "1-2-4", "930円"], ["12", 3, "1-2-5", "1,090円"], ["24", 3, "4-6-3", "24,570円"]]) {
		const text = buildBoatResultSummaryText(groups.find((g) => g.venueCode === code));
		assert.match(text, new RegExp(`${raceNo}R[\\s\\S]*?着順: ${order}`));
		assert.ok(text.includes(payout));
	}
});

test("today's official results and prediction outcomes remain separate in Review", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-results-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText, buildBoatPredictionSummaryText } =
		await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const { buildBoatReviewPagePerformance } = await server.ssrLoadModule("/src/lib/boatReviewPerformanceMetrics.ts");
	const date = "2026-11-22";
	const actualFeed = loadOfficialResultFixture().review;
	assert.equal(actualFeed.date, date);
	const groups = buildLiveBoatReviewVenueGroups({ date, feed: actualFeed, predictions: [], practiceResults: [] });
	const metrics = buildBoatReviewPagePerformance(groups);
	assert.equal(metrics.venueCount, 14);
	assert.equal(metrics.targetRaceCount, 168);
	assert.equal(metrics.officialResultCount, 129);
	assert.equal(metrics.predictionRaceCount, 0);
	assert.equal(metrics.evaluatedRaceCount, 0);
	assert.equal(metrics.roi, null);
	const naruto = groups.find((group) => group.venueCode === "14");
	assert.ok(naruto);
	const resultText = buildBoatResultSummaryText(naruto);
	const predictionText = buildBoatPredictionSummaryText(naruto);
	assert.match(resultText, /鳴門.*2026.*11.*22.*結果照合用/);
	assert.match(resultText, /■ 鳴門 1R[\s\S]*?着順: 1-2-4/);
	assert.match(resultText, /930円/);
	assert.match(predictionText, /資料日付：2026-11-22/);
	assert.doesNotMatch(resultText + predictionText, /2026-11-21|2026-11-23/);
	assert.equal(buildLiveBoatReviewVenueGroups({ date: "2026-11-23", feed: actualFeed, predictions: [], practiceResults: [] }).length, 0);
});

test("a saved prediction is evaluated against its matching official race, while cancellation and pending stay out of financial metrics", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-fixture-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const { buildBoatReviewPagePerformance, buildBoatReviewVenuePerformance } = await server.ssrLoadModule("/src/lib/boatReviewPerformanceMetrics.ts");
	const date = "2026-11-22";
	const bets = [{ type: "trifecta", label: "3連単", numbers: [1, 2, 4], normalized: "1-2-4", amountYen: 100, sourceLine: "1-2-4 100円" }];
	const prediction = (raceNo, predictionDate = date) => ({ raceKey: `${predictionDate}:14:${raceNo}`, raceId: `20261122-venue-14-${String(raceNo).padStart(2, "0")}`, venueCode: "14", venueName: "鳴門", date: predictionDate, raceNo, predictionText: "3連単 1-2-4 100円", parsedBets: bets, parseStatus: "ready", totalStakeYen: 100, savedAt: `${predictionDate}T08:00:00+09:00` });
	const feed = { date, venues: [{ venueCode: "14", venueName: "鳴門", date, races: [
		{ raceNo: 1, raceId: prediction(1).raceId, result: { status: "confirmed", finishOrder: ["1", "2", "4"], payout3tan: { betType: "3連単", combination: "1-2-4", payout: "930円" }, payouts: [{ betType: "3連単", combination: "1-2-4", payout: "930円" }] } },
		{ raceNo: 2, raceId: prediction(2).raceId, result: { status: "cancelled", finishOrder: [], refunds: [{ betType: "返還", combination: "全艇", payout: "100円" }] } },
		{ raceNo: 3, raceId: prediction(3).raceId, result: { status: "pending", finishOrder: [] } },
	] }] };
	const groups = buildLiveBoatReviewVenueGroups({ date, feed, predictions: [prediction(1), prediction(2), prediction(3), prediction(1, "2026-11-21")], practiceResults: [] });
	const metrics = buildBoatReviewPagePerformance(groups);
	assert.equal(metrics.predictionRaceCount, 3);
	assert.equal(metrics.officialResultCount, 2);
	assert.equal(metrics.hitCount, 1);
	assert.equal(metrics.evaluatedRaceCount, 1);
	assert.equal(metrics.pendingRaceCount, 1);
	assert.equal(metrics.investment, 100);
	assert.equal(metrics.payout, 930);
	assert.equal(metrics.profit, 830);
	assert.ok(Math.abs(metrics.roi - 930) < 1e-9);
	const raceMetrics = buildBoatReviewVenuePerformance(groups[0]).races;
	assert.equal(raceMetrics.find((race) => race.raceNo === 2)?.status, "cancelled");
	assert.equal(raceMetrics.find((race) => race.raceNo === 3)?.status, "pending");
});


test("result summary retains all six official exhibition times without legacy EX or a saved prediction", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-exhibition-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const date = "2026-11-22";
	const times = ["6.71", "6.72", "6.73", "6.74", "6.75", "6.76"];
	const race = { raceNo: 1, raceId: "20261122-venue-14-01", exhibitions: times.map((exhibitionTime, i) => ({ frameNo: i + 1, exhibitionTime })), result: { status: "confirmed", finishOrder: ["1", "2", "4"] } };
	const feed = { date, venues: [{ venueCode: "14", venueName: "鳴門", date, races: [race] }] };
	const groups = buildLiveBoatReviewVenueGroups({ date, feed, predictions: [], practiceResults: [] });
	assert.equal(groups.length, 1);
	const summary = buildBoatResultSummaryText(groups[0]);
	assert.match(summary, /展示タイム: 6\/6/);
	for (const [i, time] of times.entries()) {
		assert.ok(summary.split("\n").some((line) => line.startsWith(`${i + 1}号艇 `) && line.includes(`展示 ${time} /`)), `missing exhibition for boat ${i + 1}`);
	}
});

test("summary ignores placeholder exhibition times and uses the valid same-race fallback", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-placeholder-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const date = "2026-11-22";
	const race = { raceNo: 1, raceId: "20261122-venue-14-01", result: { status: "confirmed", finishOrder: ["1","2","4"] }, exhibitions: ["未取得","-","0","確認中","6.75","未公開"].map((exhibitionTime,i) => ({frameNo:i+1,exhibitionTime})) };
	const feed = { date, venues: [{ venueCode:"14", venueName:"鳴門", date, races:[race] }] };
	const [group] = buildLiveBoatReviewVenueGroups({date,feed,predictions:[],practiceResults:[]});
	const partial = buildBoatResultSummaryText(group);
	assert.match(partial, /展示タイム: 1\/6/);
	const venueExtra = { venueCode:"14", races:[{raceNo:1,officialBeforeInfo:{exhibitionRows:["6.71","6.72","6.73","6.74","6.99","6.76"].map((exhibitionTime,i)=>({frameNo:i+1,exhibitionTime}))}}] };
	const summary = buildBoatResultSummaryText(group,{venueExtra});
	assert.match(summary, /展示タイム: 6\/6/);
	for (const [i,time] of ["6.71","6.72","6.73","6.74","6.75","6.76"].entries()) assert.ok(summary.split("\n").some(line=>line.startsWith(`${i+1}号艇 `) && line.includes(`展示 ${time} /`)));
	assert.equal(buildBoatResultSummaryText({...group,resultFileText:"saved summary remains unchanged"}), "saved summary remains unchanged");
});

test("summary never converts accident or missing rank into a normal finish and retains exhibition F/L/zero", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-b7-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const date = "2026-11-22";
	const st = ["F.01","L.02",".00",".11",".12",".13"];
	const order = [2,1,3,4,6,5];
	const starts = order.map((frameNo,i)=>({frameNo,course:i+1,startTiming:st[frameNo-1]}));
	const race = {raceNo:1,raceId:"20261122-venue-14-01",exhibitions:starts.map(row=>({...row,exhibitionTime:"6.70"})),startExhibition:starts,
		result:{status:"confirmed",finishOrder:["1","2","3"],finishers:[{rank:"1",frameNo:1},{rank:"2",frameNo:2},{rank:"3",frameNo:3},{rank:"4",frameNo:4},{rank:"妨",frameNo:6,name:"事故例"}]}};
	const feed = {date,venues:[{venueCode:"14",venueName:"鳴門",date,races:[race]}]};
	const [group] = buildLiveBoatReviewVenueGroups({date,feed,predictions:[],practiceResults:[]});
	const summary = buildBoatResultSummaryText(group);
	const ranks = summary.split("【全着順】\n")[1].split("\n\n【払戻】")[0];
	assert.equal(ranks,"1着: 1\n2着: 2\n3着: 3\n4着: 4\n5着: 未取得\n6着: 未取得\n着順区分: 6 事故例 (妨)");
	const startLine = summary.split("\n").find(line=>line.startsWith("展示進入: "));
	for(const row of starts) assert.ok(startLine.includes(`${row.course}コース:${row.frameNo}号艇 ST${row.startTiming}`));
	assert.equal(buildBoatResultSummaryText({...group,resultFileText:"保存済み原文"}),"保存済み原文");
});

test("actual committed daily feeds render the same six-boat exhibition times in result summaries", async (t) => {
	const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-review-daily-"));
	const server = await createServer({ root, cacheDir, server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
	t.after(async () => { await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); });
	const { buildLiveBoatReviewVenueGroups, buildBoatResultSummaryText } = await server.ssrLoadModule("/src/lib/boatReviewSummaryBuilder.ts");
	const read = name => JSON.parse(fs.readFileSync(path.join(root,"public/data/boatrace",name),"utf8").replace(/^\uFEFF/,""));
	const feed=read("today-race-details.generated.json"), today=read("today.generated.json"), extras=read("venue-extras.generated.json");
	assert.deepEqual(today,feed);
	assert.equal(extras.date,feed.date);
	const groups=buildLiveBoatReviewVenueGroups({date:feed.date,feed,predictions:[],practiceResults:[]});
	assert.equal(groups.length,feed.venues.length);
	let races=0, confirmed=0, complete=0, boats=0, startRows=0, fullRankRows=0, incompleteRankRows=0, F=0,L=0,zero=0;
	const frame=row=>Number(row.frameNo??row.frame??row.lane??row.boatNumber??row.boatNo??row.teiban??row.waku);
	const validTime=row=>{
		for(const key of ["exhibitionTime","displayTime","tenjiTime","exhibition","展示","展示タイム"]){
			const v=String(row[key]??"").normalize("NFKC").replace(/\s*秒$/u,"").trim();
			if(/^\d+(?:\.\d+)?$/.test(v)&&Number(v)>0)return v;
		}
		return "";
	};
	for(const group of groups){
		const venueExtra=extras.venues.find(v=>String(v.venueCode)===String(group.venueCode));
		const summary=buildBoatResultSummaryText(group,{venueExtra});
		const sections=summary.split(/\n■ /u).slice(1);
		assert.equal(sections.length,12,group.venueName);
		for(const entry of group.races){
			if(!entry.race)continue;
			races++;
			const race=entry.race;
			const e=venueExtra?.races?.find(r=>Number(r.raceNo)===entry.raceNo);
			const sources=[race.exhibitions,race.startExhibition,e?.officialBeforeInfo?.exhibitionRows,e?.officialBeforeInfo?.beforeInfo,e?.officialBeforeInfo?.startExhibition,e?.beforeInfo,e?.startExhibition,e?.originalExhibition];
			const expected=new Map();
			for(const rows of sources)for(const row of Array.isArray(rows)?rows:[]){
				const n=frame(row),time=validTime(row);
				if(Number.isInteger(n)&&n>=1&&n<=6&&time&&!expected.has(n))expected.set(n,time);
			}
			const section=sections[entry.raceNo-1];
			assert.ok(section.startsWith(`${group.venueName} ${entry.raceNo}R\n`));
			assert.ok(section.includes(`展示タイム: ${expected.size}/6`),`${group.venueName} ${entry.raceNo}R coverage`);
			const exhibition=section.split("【展示詳細】\n")[1]?.split("\n\n【進入・ST】")[0]??"";
			for(const [n,time] of expected)assert.ok(exhibition.split("\n").some(line=>line.startsWith(`${n}号艇 `)&&line.includes(`展示 ${time} /`)),`${group.venueName} ${entry.raceNo}R boat ${n}`);
			const startLine=section.split("\n").find(line=>line.startsWith("展示進入: "))??"";
			for(const row of race.startExhibition??[]){
				const n=frame(row), course=Number(row.course??row.entryCourse??row.approachCourse);
				const st=String(row.stDisplay??row.startTiming??row.st??"");
				if(n>=1&&n<=6&&course>=1&&course<=6&&/^[FL]?0?\.\d{2}$/.test(st)){
					assert.ok(startLine.includes(`${course}コース:${n}号艇 ST${st}`),`${group.venueName} ${entry.raceNo}R start boat ${n}`);
					startRows++;if(st.startsWith("F"))F++;if(st.startsWith("L"))L++;if(/^0?\.00$/.test(st))zero++;
				}
			}
			if(["confirmed","finished"].includes(race.result?.status)){
				confirmed++;if(expected.size===6)complete++;
				const rows=race.result?.finishers??[];
				const ranks=section.split("【全着順】\n")[1]?.split("\n\n【払戻】")[0]??"";
				for(let n=1;n<=6;n++){
					const matches=rows.filter(row=>String(row.rank).trim()===String(n));
					const actual=ranks.split("\n").find(line=>line.startsWith(`${n}着: `));
					if(!matches.length)assert.equal(actual,`${n}着: 未取得`);
					else for(const row of matches)assert.ok(actual.includes(String(frame(row))),`${group.venueName} ${entry.raceNo}R rank ${n}`);
				}
				if(new Set(rows.map(frame)).size===6)fullRankRows++;else incompleteRankRows++;
			}
			boats+=expected.size;
		}
	}
	assert.ok(races>0);
	console.log("[B4-6 actual result summary audit]",JSON.stringify({date:feed.date,generatedAt:feed.generatedAt,venues:groups.length,races,confirmed,confirmedComplete:complete,boats,startRows,F,L,zero,fullRankRows,incompleteRankRows}));
});
