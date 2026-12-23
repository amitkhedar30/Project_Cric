import { points } from '../public/scoring.js';
import { CHANCES } from '../public/match-rules.js';

export const CRICSHEET = 'https://cricsheet.org/downloads/recently_added_7_json.zip';

const cleanTeam = (name) => String(name).replace(/\[.*?\]/g, '').replace(/\bwomen\b/gi, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const isWomen = (m) => /\bwomen\b/i.test(`${m.t1} ${m.t2}`);

// Does a Cricsheet file describe this match?
export function sameMatch(info, match) {
  if (!['T20', 'IT20'].includes(info.match_type) || (info.gender === 'female') !== isWomen(match)) return false;
  const teams = info.teams.map(cleanTeam).sort().join();
  if (teams !== [match.t1, match.t2].map(cleanTeam).sort().join()) return false;
  const start = new Date(match.start);
  const day = (offset) => new Date(match.start + offset * 86_400_000).toISOString().slice(0, 10);
  // Cricsheet uses the local date, which is a day earlier for late evening games in the Americas.
  return info.dates[0] === day(0) || (start.getUTCHours() < 8 && info.dates[0] === day(-1));
}

// Maps "innings-over-ball" to what happened. Wides and no-balls don't count as balls.
export function ballResults(data) {
  const results = new Map();
  (data.innings ?? []).filter((inning) => !inning.super_over).slice(0, 2).forEach((inning, i) => {
    for (const over of inning.overs ?? []) {
      let ball = 0;
      for (const d of over.deliveries) {
        if (d.extras?.wides !== undefined || d.extras?.noballs !== undefined) continue;
        ball++;
        const wicket = d.wickets?.some((w) => !w.kind.startsWith('retired'));
        const runs = d.runs.batter + (d.extras?.byes ?? 0) + (d.extras?.legbyes ?? 0);
        results.set(`${i + 1}-${over.over + 1}-${ball}`, wicket ? 'W' : String(runs));
      }
    }
  });
  return results;
}

// A ball that was never bowled is void and scores nothing.
export function scorePick(slot, pick, results) {
  const outcome = results.get(slot);
  if (outcome === undefined) return { outcome: 'void', gained: 0 };
  return { outcome, gained: points(CHANCES[pick], pick === outcome) };
}

// Reads the .json files of a zip archive one at a time.
export async function* zipJson(buffer) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a zip file');
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!name.endsWith('.json')) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    let body = new Blob([new Uint8Array(buffer, start, size)]).stream();
    if (method === 8) body = body.pipeThrough(new DecompressionStream('deflate-raw'));
    yield await new Response(body).json();
  }
}
