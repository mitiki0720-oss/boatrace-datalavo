// The workflow uses UTC cron. Infer the most recent matching slot, then use its JST date.
// This prevents a delayed evening slot from being treated as the next day's race update.
const range = (a,b) => Array.from({length:b-a+1},(_,i)=>a+i);
export const BOAT_UPDATE_SCHEDULES = Object.freeze({
  "5 17 * * *": { mode:"initial", minutes:[5], hours:[17] },
  "5 21 * * *": { mode:"initial", minutes:[5], hours:[21] },
  "0 23 * * *": { mode:"initial", minutes:[0], hours:[23] },
  "13 0-14,22-23 * * *": { mode:"delta", minutes:[13], hours:[...range(0,14),22,23] },
  "43 0-2,4-11,13,22-23 * * *": { mode:"delta", minutes:[43], hours:[...range(0,2),...range(4,11),13,22,23] },
  "43 3,12 * * *": { mode:"results", minutes:[43], hours:[3,12] },
  "30 14 * * *": { mode:"final", minutes:[30], hours:[14] },
});

export function resolveScheduledBoatSlot(schedule, now = new Date()) {
  const spec = BOAT_UPDATE_SCHEDULES[schedule];
  if (!spec) return null;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("now must be a valid Date");
  const midnight = Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  const offsets = spec.hours.flatMap(h=>spec.minutes.map(m=>(h*60+m)*60000));
  const candidates = offsets.flatMap(offset=>[midnight+offset,midnight-86400000+offset]);
  const at = Math.max(...candidates.filter(t=>t<=now.getTime()));
  return {mode:spec.mode,targetDate:new Date(at+9*3600000).toISOString().slice(0,10),scheduledAt:new Date(at).toISOString()};
}

export function resolveScheduledBoatTargetDate(schedule, now = new Date()) {
  return resolveScheduledBoatSlot(schedule,now)?.targetDate ?? null;
}

function valueAfter(flag, argv) {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

if (process.argv[1]?.endsWith("boatUpdateScheduleDate.mjs")) {
  const argv=process.argv.slice(2);
  const schedule = valueAfter("--schedule", argv) ?? "";
  const nowText = valueAfter("--now", argv);
  const now = nowText ? new Date(nowText) : new Date();
  const resolved = resolveScheduledBoatSlot(schedule, now);
  if (!resolved) throw new Error(`Unsupported scheduled update: ${schedule || "<empty>"}`);
  process.stdout.write((argv.includes("--slot") ? resolved.mode+" "+resolved.targetDate+" "+resolved.scheduledAt : resolved.targetDate)+"\n");
}
