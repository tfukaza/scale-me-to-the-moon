import type { ReplayScale } from '../../game/pace';
import { messageHopMs } from '../../game/traffic';
import { LocalPasses } from './local-passes';
import type { Mark, Receipt } from './types';

const day = 86_400_000;
const normalRun = 11_000;
const maxRun = 24_000;
const detail = 80; // A 4 ms fiber crossing gets 320 ms at 1×.
const accessBudget = 4000; // Upper limit borrowed from quiet gaps per access example.
const inspection = 240; // Slow the first short dispatch enough to follow both tools.
const readerDetail = 640; // A half-ms preparation gets 320 ms on the floor.
const cacheStroke = 640; // Show the carrier, claw and return within the actual reservation.
const settle = 8; // Up to 640 ms of screen time after a handoff.

export function arrival(m: Mark) {
	return m.arrived ?? m.at;
}
export function departure(m: Mark) {
	// Some observations are simultaneous, including jobs already on the
	// floor at zero. Never show a packet before its recorded dispatch.
	const end = arrival(m);
	return Math.min(end, Math.max(0, m.departed ?? Math.max(end - messageHopMs, m.request?.at ?? 0)));
}

interface Boundary {
	at: number;
	priority: number;
	change: number;
}

// Both readers can prepare the same visit. Overlapping arrivals share
// one close look, including tickets queued behind the first one. A full
// wave already has 320 ms at the normal detail rate.
function readerWindows(marks: readonly Mark[]) {
	const windows: { start: number; end: number }[] = [];
	let start = 0, end = 0;
	function close() {
		if (end > start && end - start < messageHopMs) windows.push({ start, end });
	}
	for (const m of marks) {
		if (!m.readerWork) continue;
		let finish = m.at;
		for (const work of m.readerWork)
			if (work.phase === 'prep' && work.arrive === m.at) finish = Math.max(finish, work.end);
		if (finish <= m.at) continue;
		if (m.at >= end) {
			close();
			if (windows.length === 3) return windows;
			start = m.at;
		}
		end = Math.max(end, finish);
	}
	close();
	return windows;
}

// Show the first hit and miss either side of an edit. Short runs have
// room for the other visits too. A long burst shares a few close looks.
function cacheWindows(marks: readonly Mark[]) {
	const visits: { start: number; end: number; target: number }[] = [];
	const shown = new Set<string>();
	let edited = false;
	let count = 0;
	for (const m of marks) {
		if (m.purge) edited = true;
		if (!m.cacheWork || m.purge || (m.op !== 'read' && m.op !== 'copy')) continue;
		const { start, end } = m.cacheWork;
		if (end <= start || (end - start) * detail >= cacheStroke) continue;
		count++;
		const kind = (edited ? 'after' : 'before') + (m.op === 'copy' ? 'fill' : m.version ? 'hit' : 'miss');
		if (!shown.has(kind) || count <= 24)
			visits.push({ start, end, target: shown.has(kind) ? 360 : cacheStroke });
		shown.add(kind);
	}
	if (count <= 8) for (const v of visits) v.target = cacheStroke;
	return count > 24 ? visits.filter((v) => v.target === cacheStroke) : visits;
}

// Detail belongs to observed intervals. A queue at a local brake
// gets its own window, separate from processing inside the tool.
function strokeWindows(marks: readonly Mark[], passes: LocalPasses) {
	const windows: { start: number; end: number; target: number }[] = [];
	const example = new Set<string>();
	const featured = new Set<NonNullable<Mark['hostVisit']>>();
	const occupied = new Map<string, number>();
	const stroke = (start: number, end: number, target = 320) => {
		if (end > start) windows.push({ start, end, target: Math.min(target, readerDetail * (end - start)) });
	};
	const storageStroke = (m: Mark) => {
		if (m.until === undefined) return;
		if (m.from !== undefined) stroke(departure(m), arrival(m));
		stroke(m.at, m.until, 850);
		const ack = marks.find((r) => r.op === 'reply' && r.from === m.pad && r.key === m.key && r.departed === m.until);
		if (ack) stroke(m.until, arrival(ack));
	};
	let firstChain: number | undefined, firstReturn: number | undefined;
	let recoveries = 0;
	let filmWaves = 0, lastFilm = -Infinity;
	let outage: Mark | undefined;
	for (const m of marks) {
		// The other host can complete a job only a few milliseconds
		// after a power loss. Keep both its last stroke and the actual
		// handoff visible before the next customer occupies the lift.
		if (m.op === 'off' && !example.has('survivor')) outage = m;
		if (outage && m.op === 'reply' && m.slip?.complete && m.deliveryId !== undefined &&
			m.departed === m.at && m.from !== undefined && m.from !== outage.pad &&
			m.request && m.request.at < outage.at && m.at > outage.at && m.at - outage.at <= 2 * settle) {
			stroke(outage.at, m.at, 850);
			stroke(m.at, m.at + settle, 880);
			example.add('survivor');
			outage = undefined;
		}
		// Web replies can take the lift immediately after a long render.
		// Show the first few actual prints rising and clearing, once per
		// timestamp even when several Pods finish together.
		if (filmWaves < 3 && m.at > lastFilm && m.op === 'reply' && m.product === 'rendered' && m.slip?.complete) {
			stroke(m.at, m.at + settle, 960);
			lastFilm = m.at;
			filmWaves++;
		}
		// A commit and a withdrawal can be only a round trip apart.
		// Show the actual inward and outward strokes of the same fork.
		if (m.completesService && m.stage === 'Stored' && m.stockKey !== undefined && !example.has('commit')) {
			example.add('commit');
			const write = marks.find((r) => r.pad === m.pad && r.stockKey === m.stockKey &&
				r.op === 'write' && r.until === m.at && !r.withdrawal);
			if (write && m.at - write.at < messageHopMs) storageStroke(write);
		}
		if (m.withdrawal && m.until !== undefined && !example.has('withdrawal')) {
			example.add('withdrawal');
			storageStroke(m);
		}
		// Show the first pair of crash holds on the measured clock. A
		// provider refusal occupies its socket and has no such queue wait.
		if (recoveries < 2 && m.op === 'drop' && m.workerSlot !== undefined &&
			m.retryAt !== undefined && Number.isFinite(m.retryAt) && m.retryAt > m.at) {
			stroke(m.at, m.retryAt, 1100);
			recoveries++;
		}
		// Keep the short lookups legible when they follow a much longer
		// job. The wait, intake and work all refer to the same reservation.
		const visit = m.hostVisit;
		// Give the first actual two-tray stack time to register at 1×.
		// Waiting on an independent floor does not raise this brake.
		if (visit && m.op === 'wait' && m.until !== undefined && !example.has('stack')) {
			const stop = m.pad + '/' + visit.lane;
			const release = occupied.get(stop);
			if (release !== undefined && release > m.at && m.until > m.at) {
				example.add('stack');
				stroke(m.at, Math.min(release, m.until), 650);
			}
			occupied.set(stop, m.until);
		}
		// Let a viewer follow one interrupted and one uninterrupted pass
		// through a tool. The queue occupies its own measured interval.
		const next = visit && passes.next.get(visit);
		if (visit && next && m.localWorkKind) {
			const sample = m.localWorkKind + (next.start > visit.end ? '-wait' : '-continue');
			if (!example.has(sample)) {
				example.add(sample);
				featured.add(visit);
				featured.add(next);
				stroke(visit.end, next.start, 750);
			}
		}
		if (m.localWorkKind && m.until !== undefined &&
			(!example.has(m.localWorkKind) || (visit && featured.has(visit)))) {
			example.add(m.localWorkKind);
			stroke(m.at, m.until, 1000);
		} else if (visit && m.at === visit.start && visit.end - visit.start <= 40) {
			stroke(visit.start, visit.end, 600);
		}
		if (m.localWork && m.localWork.length > 1 && !example.has('chain')) {
			if (firstChain === undefined) firstChain = m.localWork[0].start;
			else if (m.localWork[0].start > firstChain) {
				example.add('chain');
				if (m.from !== undefined) stroke(departure(m), arrival(m));
				for (const work of m.localWork) stroke(work.start, work.end);
			}
		}
		if (m.op === 'reply' && m.request && m.from !== undefined && m.from !== m.pad && !example.has('return')) {
			const at = arrival(m);
			if (at <= departure(m)) continue;
			if (firstReturn === undefined) firstReturn = at;
			else if (at > firstReturn) {
				example.add('return');
				const begin = departure(m);
				const upstream = marks.find((r) => r.op === 'reply' && r.pad === m.from && r.key === m.key &&
					r.from !== undefined && r.from !== r.pad && arrival(r) === begin);
				if (upstream) stroke(departure(upstream), begin);
				stroke(begin, at);
			}
		}
		if (!example.has('reader') && m.readerWork?.some((w) => w.phase === 'pack')) {
			example.add('reader');
			// Preparation on a second reader already shares the crossing.
			for (const work of m.readerWork)
				if (work.phase === 'pack') stroke(work.start, work.end, 240);
		}
		if ((m.op === 'read' || m.op === 'write') && !m.cacheWork && m.until !== undefined &&
			m.until > m.at && m.until - m.at < messageHopMs && !example.has(m.op)) {
			example.add(m.op);
			stroke(m.at, m.until);
		}
	}
	return windows;
}

/** Build one reversible mapping of simulated time to screen time. Adjacent
 * arrivals share the same interval, so eight simultaneous copies still
 * appear together. Never inspect a goal, scenario, verdict or grade. */
export class ReplayPace implements ReplayScale {
	private readonly times = [0];
	private readonly screens = [0];
	private readonly rates: number[];
	private readonly detailRate: number;
	readonly length: number;
	readonly passes: LocalPasses;

	constructor({ duration, marks, fitted }: Pick<Receipt, 'duration' | 'marks' | 'fitted'>) {
		// Compare an actual refusal with the next tray that crosses the
		// same platform. A cache bypass or an independent reader has no
		// handoff to show. Borrow from quiet gaps, keeping both scans legible.
		const restricted = marks.find((m) => m.accessPath?.restricted);
		const refused = marks.find((m) => m.accessPath?.refused && m.until !== undefined);
		const allowed =
			refused &&
			marks.find(
				(m) =>
					m.pad === refused.pad &&
					m.at >= refused.until! &&
					m.accessPath?.next &&
					!m.accessPath.refused &&
					!m.accessPath.restricted &&
					m.until !== undefined &&
					m.until > m.at &&
					m.until - m.at <= 100,
			);
		const contrast = allowed ? Math.min(accessBudget, (allowed.until! - departure(allowed)) * detail) : 0;
		const cache = duration < day ? cacheWindows(marks) : [];
		const short = duration * detail <= maxRun;
		this.passes = new LocalPasses(marks);
		const strokes = duration < day && !short ? strokeWindows(marks, this.passes) : [];
		// A short read after a long wait can disappear between two frames.
		// Give its actual service interval a turn on the transfer head. Keep
		// parallel work synchronized and leave the wait outside this window.
		if (duration < day && !short && fitted) for (const { host } of fitted) {
			if (!host?.reads) continue;
			for (const { start, end } of host.reads)
				if (end > start && end - start <= 40)
					strokes.push({ start, end, target: Math.min(1200, readerDetail * (end - start)) });
		}
		// Pay for the close look out of quiet time. Do not collapse the
		// four-ms fiber hops that explain where the load came from.
		const quiet = normalRun - (restricted ? accessBudget : 0) - contrast;
		const extra = cache.reduce((sum, w) => sum + Math.max(0, w.target - (w.end - w.start) * detail), 0);
		const reserve = strokes.reduce((sum, w) => sum + w.target, 0);
		// Keep a floor under the ordinary timeline, even when the same
		// burst includes cache strokes, authorization and a second pass.
		const background = Math.max(1800, Math.max(3000, quiet - extra) - reserve);
		const base = Math.min(128, background / duration);
		const firstDispatch =
			duration >= day
				? undefined
				: marks.find((m) => m.routeVia && m.until !== undefined && m.until > m.at && m.until - m.at <= 5);
		const readers = duration < day ? readerWindows(marks) : [];
		// The replica travels just as far as the primary even when replay
		// takes only 3 ms. Each end of its stroke needs a visible eighth.
		const copies = [];
		if (duration < day) for (const mark of marks) {
			if (mark.op !== 'copy' || mark.diskLane === undefined || mark.until === undefined) continue;
			if (mark.until <= mark.at || (mark.until - mark.at) * detail >= 1200) continue;
			copies.push({ start: mark.at, end: mark.until });
			if (copies.length === 3) break;
		}
		if (duration >= day || (short && !firstDispatch && !readers.length && !cache.length && !copies.length)) {
			const connected = marks.some((m) => m.from !== undefined && m.from !== m.pad);
			const rate = duration >= day ? 250 / day : connected ? Math.max(base, detail) : base;
			this.rates = [rate];
			this.detailRate = rate;
			this.length = duration * rate;
			return;
		}

		// An opening trip gets first claim on the time budget. Repeated
		// trips share what remains. Long work and quiet spans keep advancing.
		const boundaries: Boundary[] = [];
		const seen = new Set<string>();
		let firstReply = true;
		let firstTransfer = true;
		let firstBypass = true;
		let firstAccess = true;
		let firstReuse = true;
		let firstSplit = true;
		let edit: number | undefined;
		let afterEdit = true;
		function cover(start: number, end: number, priority: number) {
			if (start >= duration || start >= end) return;
			boundaries.push({ at: start, priority, change: 1 });
			boundaries.push({ at: Math.min(end, duration), priority, change: -1 });
		}
		// Show the stamp entering the first machine, crossing the shared
		// port and leaving the second one. Both successful and blocked
		// attempts get the same time. Concurrent trips stay synchronized.
		if (firstDispatch?.until !== undefined) cover(firstDispatch.at, firstDispatch.until, 3);
		const targets = [base, detail, detail, inspection];
		for (const { start, end, target } of strokes) {
			cover(start, end, targets.length);
			targets.push(target / (end - start));
		}
		for (const { start, end } of copies) {
			cover(start, end, targets.length);
			targets.push(1200 / (end - start));
		}
		if (cache.length) {
			const first = marks.find((m) => m.from !== undefined && m.from !== m.pad &&
				arrival(m) - departure(m) >= messageHopMs);
			if (first) {
				cover(departure(first), arrival(first), targets.length);
				targets.push(detail);
			}
		}
		for (const { start, end, target } of cache) {
			cover(start, end, targets.length);
			targets.push(Math.max(detail, target / (end - start)));
		}
		for (const { start, end } of readers) {
			cover(start, end, targets.length);
			targets.push(Math.min(readerDetail, (messageHopMs * detail) / (end - start)));
		}
		// A half-ms pack can otherwise fit between two frames just before
		// a handoff. Follow the first return from storage right up to the
		// seam without expanding the intervening storage queue.
		const visit = marks.find((m) => m.readerWork)?.readerWork;
		if (visit)
			for (const work of visit)
				if (work.phase === 'pack') cover(Math.max(0, work.start - messageHopMs), work.end, 2);
		if (allowed) cover(departure(allowed), allowed.until!, 2);
		if (short) cover(0, duration, 1);
		// Let the first asynchronous write reach the shutter before showing
		// a saved master. Reserve a little of the replay budget across the
		// whole observed write without slowing every later copy.
		const write =
			!short && duration < day
				? marks.find(
						(m) =>
							m.op === 'wait' &&
							m.waitingFor === 'write' &&
							m.stage === 'Held' &&
							m.until !== undefined &&
							m.until > m.at,
					)
				: undefined;
		const begin = write?.at ?? 0,
			finish = Math.min(duration, write?.until ?? 0);
		const stretch = finish > begin ? Math.min(800 / (finish - begin), detail - base) : 0;
		if (stretch > 0) cover(begin, finish, 0);
		// The first invalidation sends the next caller back to storage.
		// Protect the observed miss and refill even on a familiar route.
		const purge = marks.find((m) => m.purge);
		if (purge) {
			const same = (m: Mark) =>
				m.pad === purge.pad && (m.stockKey ?? m.key) === (purge.stockKey ?? purge.key);
			const probe = marks.find((m) => m.at > purge.at && m.op === 'read' && same(m));
			const refill = probe && marks.find((m) => m.at >= probe.at && m.op === 'copy' && !m.purge && same(m));
			if (probe && refill && refill.at - probe.at <= 100) cover(departure(probe), refill.at + settle, 2);
		}
		for (const m of marks) {
			// An intermediate product can stay in the press for the next
			// stroke. Follow the first of each kind even without a fiber hop.
			if (m.assembly && m.until !== undefined && !seen.has(m.assembly)) {
				seen.add(m.assembly);
				cover(m.at, m.until, 2);
			}
			// A blocked lookup may have no downstream hop. Spend the same
			// window on the restricted read when it bypasses the Filter.
			if (m.accessPath && m.until !== undefined) {
				if (firstAccess) {
					cover(m.at, m.until, 2);
					firstAccess = false;
				}
				if (m === restricted) {
					const response = marks.find((r) => r.request === m.request && r.slip);
					cover(departure(m), Math.min(m.at + 100, response?.at ?? m.until), 2);
				}
			}
			if (m.from !== undefined && m.from !== m.pad) {
				const route = m.from + '/' + m.pad + '/' + m.op;
				const start = departure(m);
				// A preloaded tray or a simultaneous observation has no
				// complete flight to follow. Save the close look for one that does.
				const end = arrival(m);
				const fresh = end - start >= messageHopMs - 1e-7 && !seen.has(route);
				if (fresh) seen.add(route);
				cover(start, end + settle, fresh ? 2 : 1);
			}
			// Give each observed path a close look. A full tray takes the
			// local exit, so follow it from packing until the receipt settles.
			if (firstBypass && m.handoff?.full) {
				const lookup = m.request && marks.find((q) => q.request === m.request && q.op === 'read' && q.readVia);
				cover(Math.max(m.at - 100, lookup?.at ?? departure(m)), m.handoff.by + settle, 2);
				firstBypass = false;
			} else if (firstTransfer && m.handoff && !m.handoff.full) {
				// A split lookup can wait behind a whole queue of callers.
				cover(m.at, Math.min(m.at + 100, m.handoff.by), 2);
				firstTransfer = false;
			}
			if (firstReply && m.request && m.slip) {
				// Follow a short query all the way through service. A multi-
				// second job already has visible work between its handoffs.
				if (m.at - m.request.at <= 100) cover(Math.max(0, m.request.at), m.at + settle, 2);
				firstReply = false;
			}
			// On a cold split the direct query can follow a whole wave
			// of saved reads. Show the first service on each side without
			// stretching all the intervening queue time.
			if (firstSplit && m.readProbe && m.readVia === 'both' && m.request) {
				for (const q of marks) {
					if (q.request !== m.request || q.op !== 'read' || !q.readVia || q.until === undefined) continue;
					cover(q.at, Math.min(q.until, q.at + 40), 2);
				}
				firstSplit = false;
			}
			// A warm lookup can take exactly the same return path as a fill.
			// Let one reuse play all the way back to the dock, and one more
			// after an edit. A stale hit gets the same time as a fresh hit.
			if (m.request?.operation === 'Update' && m.slip && edit === undefined) edit = m.at;
			if (
				m.request?.operation === 'Read' &&
				m.slip &&
				m.at - m.request.at <= 100 &&
				m.order?.actual.some((piece) => piece.via === 'cache')
			) {
				const later = edit !== undefined && m.request.at >= edit;
				if (firstReuse || (later && afterEdit)) {
					cover(m.request.at, m.at + settle, 2);
					firstReuse = false;
					if (later) afterEdit = false;
				}
			}
		}
		boundaries.sort((a, b) => a.at - b.at);
		const active = targets.map(() => 0);
		const lengths = targets.map(() => 0);
		const priorities: number[] = [];
		let prev = 0;
		const interval = (end: number) => {
			if (end <= prev) return;
			let priority = active.length - 1;
			while (priority && !active[priority]) priority--;
			// A repeat can overlap another route's first full-speed crossing.
			if (active[2] && targets[priority] < detail) priority = 2;
			lengths[priority] += end - prev;
			// Only the write itself receives the extra dwell, even when the
			// intervals before and after it have the same priority.
			if (priorities.at(-1) !== priority || prev === begin || prev === finish) {
				if (prev) this.times.push(prev);
				priorities.push(priority);
			}
			prev = end;
		};
		for (const b of boundaries) {
			interval(b.at);
			active[b.priority] += b.change;
		}
		interval(duration);
		let budget = maxRun - background - stretch * (finish - begin);
		const rates = targets.map(() => base);
		for (let priority = targets.length - 1; priority > 0; priority--) {
			if (!lengths[priority]) continue;
			const extra = Math.min(
				Math.max(0, targets[priority] - base),
				Math.max(0, budget) / lengths[priority],
			);
			rates[priority] += extra;
			budget -= extra * lengths[priority];
		}
		this.rates = priorities.map(
			(p, i) => rates[p] + (this.times[i] >= begin && this.times[i] < finish ? stretch : 0),
		);
		this.detailRate = Math.max(rates[1], rates[2]);
		for (let i = 1; i < this.times.length; i++)
			this.screens.push(this.screens[i - 1] + (this.times[i] - this.times[i - 1]) * this.rates[i - 1]);
		this.length = this.screenAt(duration);
	}

	private index(at: number, starts: readonly number[]) {
		let lo = 0,
			hi = starts.length;
		while (hi - lo > 1) {
			const mid = (lo + hi) >>> 1;
			if (starts[mid] <= at) lo = mid;
			else hi = mid;
		}
		return lo;
	}

	screenAt(at: number) {
		const i = this.index(at, this.times);
		return this.screens[i] + (at - this.times[i]) * this.rates[i];
	}

	compressed(at: number) {
		return this.rates[this.index(at, this.times)] * 1.5 < this.detailRate;
	}

	simulatedAt(screenMs: number) {
		const i = this.index(screenMs, this.screens);
		const time = this.times[i] + (screenMs - this.screens[i]) / this.rates[i];
		// Inverting a compressed segment can move an exact service boundary
		// a few floating-point units past its handoff. Preserve sub-ms motion
		// between boundaries and never quantize the simulation itself.
		const boundary = Math.round(time * 2) / 2;
		return Math.abs(time - boundary) < 1e-9 ? boundary : time;
	}
}
