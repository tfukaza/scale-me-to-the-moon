import type { ReplayScale } from '../../game/pace';
import { messageHopMs } from '../../game/traffic';
import { DockTrace } from './dock-trace';
import { LocalPasses } from './local-passes';
import { packRack } from './grid-motion';
import type { Mark, Receipt } from './types';

const day = 86_400_000;
const normalRun = 11_000;
const maxRun = 24_000;
export const detail = 80; // A 4 ms fiber crossing gets 320 ms at 1×.
const accessBudget = 4000; // Upper limit borrowed from quiet gaps per access example.
const inspection = 240; // Slow the first short dispatch enough to follow both tools.
const readerDetail = 640; // A half-ms preparation gets 320 ms on the floor.
export const cacheStroke = 640; // Show the carrier, claw and return within the actual reservation.
export const returnStroke = 500; // At 30 fps, five frames each for rise, hold and release.
const wireRate = 100 / messageHopMs; // Three frames for a short hop at 1×.
export const workerStroke = 2_000; // About five display frames with a 24-pose ram fully down.
const proofStroke = 960; // Rise, ten frames with the check upright, then clear the dock.
const settle = 8; // Up to 640 ms of screen time after a handoff.
export const storageVisit = 850; // A store's own service, between its inward and outward hops.
export const batchStroke = 950; // The first trip from a log to its counter.
export const recoveryStroke = 1100; // A crash hold on the measured clock.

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
	wire?: boolean;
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
		if (!m.cacheWork) continue;
		const { start, end } = m.cacheWork;
		const action = m.cacheChange?.action ?? (m.purge ? 'purge' : m.op === 'copy' ? 'fill' :
			m.op === 'read' ? m.version ? 'hit' : 'miss' : undefined);
		if (!action) continue;
		const swap = m.cacheChange?.removed?.reason === 'evicted';
		const target = action === 'purge' ? 850 : swap ? 1100 : cacheStroke;
		if (end <= start || (end - start) * detail >= target) continue;
		count++;
		const kind = (edited ? 'after' : 'before') + (swap ? 'swap' : action);
		if (!shown.has(kind) || count <= 24)
			visits.push({ start, end, target: shown.has(kind) && target === cacheStroke ? 360 : target });
		shown.add(kind);
	}
	if (count <= 8) for (const v of visits) v.target = Math.max(v.target, cacheStroke);
	return count > 24 ? visits.filter((v) => v.target >= cacheStroke) : visits;
}

// The next dispatch can reclaim the stand almost immediately. Use the
// same handoffs as the physical lift, including simultaneous arrivals.
function landingWindows(marks: readonly Mark[], duration: number) {
	const landings: { start: number; end: number; need: number }[] = [];
	const docks = new Map<number, DockTrace>();
	for (const m of marks) {
		if (!m.order?.actual.length || !m.request || m.bufferFull || m.loss ||
			(m.op !== 'reply' && m.op !== 'drop') || m.at >= duration) continue;
		let dock = docks.get(m.pad);
		if (!dock) docks.set(m.pad, dock = new DockTrace(marks, m.pad));
		// An upstream verdict cannot take a turn on a customer's lift.
		if (!dock.departures.has(m.request) || landings.at(-1)?.start === m.at) continue;
		dock.seek(m.at);
		landings.push({ start: m.at, end: Math.min(duration, dock.next), need: returnStroke });
	}
	return landings;
}

// A burst of short producer calls can otherwise use the whole replay
// before the first worker frees up. Count concurrent work only once.
// Follow a delayed pickup, preferring one that waited longer than its
// own service. Match deliveries, since different requests can share a key.
function workerWindows(marks: readonly Mark[], duration: number) {
	const queued = new Map<number, Mark>();
	const consumers = new Set<number>();
	let busy = 0, last = 0;
	let producer: Mark | undefined, pickup: Mark | undefined, write: Mark | undefined;
	let first: Mark | undefined, delayed: Mark | undefined;
	for (const m of marks) {
		if (!write && m.op === 'write' && m.from !== undefined && consumers.has(m.from)) write = m;
		if (m.deliveryId === undefined) continue;
		if (m.op === 'wait') queued.set(m.deliveryId, m);
		if (m.op !== 'work' || m.workerSlot === undefined || m.from === undefined ||
			m.until === undefined || m.until <= m.at || m.stage === 'Blocked') continue;
		const ticket = queued.get(m.deliveryId);
		if (!ticket || ticket.pad !== m.from) continue;
		producer ??= ticket;
		pickup ??= m;
		consumers.add(m.pad);
		const end = Math.min(duration, m.until);
		busy += Math.max(0, end - Math.max(last, m.at));
		last = Math.max(last, end);
		const wait = departure(m) - ticket.at;
		if (wait > 0) first ??= m;
		if (wait >= m.until - m.at) delayed ??= m;
	}
	if (busy * detail <= maxRun) return;
	const sample = delayed ?? first;
	const hops = [];
	for (const m of new Set([producer, pickup, first, sample, write])) {
		if (!m || arrival(m) <= departure(m)) continue;
		hops.push({ start: departure(m), end: arrival(m), target: detail * messageHopMs });
	}
	if (write) hops.push({ start: write.at, end: write.at + settle, target: detail * settle });
	return { busy, hops, sample };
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
		stroke(m.at, m.until, storageVisit);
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
		// A finished assembly can arrive after the last conveyor has
		// stopped. Keep the lift legible even in that quiet tail, and
		// share a single detail rate when deliveries overlap.
		if (m.parcel && m.op === 'reply') stroke(m.at, m.at + settle, settle * detail);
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
		// A scheduled attempt turns in simulated time. Its first pickup can
		// get a long close-up while the entire press stroke flashes past.
		// Keep time for one short attempt, ending early on an interruption.
		if (m.op === 'work' && m.workerSlot !== undefined && m.attempt && m.until !== undefined &&
			m.stage !== 'Blocked' && !example.has('worker')) {
			const span = m.attempt.due - m.at;
			const end = Math.min(m.until, m.attempt.due);
			if (end > m.at && span < workerStroke) {
				stroke(m.at, end, workerStroke * (end - m.at) / span);
				example.add('worker');
			}
		}
		// Show the first pair of crash holds on the measured clock. A
		// provider refusal occupies its socket and has no such queue wait.
		if (recoveries < 2 && m.op === 'drop' && m.workerSlot !== undefined &&
			m.retryAt !== undefined && Number.isFinite(m.retryAt) && m.retryAt > m.at) {
			stroke(m.at, m.retryAt, recoveryStroke);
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

	constructor({ duration, marks, fitted, program, disks }: Pick<Receipt, 'duration' | 'marks' | 'fitted' | 'program' | 'disks'>) {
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
		const short = !program && duration * detail <= maxRun;
		this.passes = new LocalPasses(marks);
		const strokes = duration < day && !short ? strokeWindows(marks, this.passes) : [];
		const workers = program && duration < day ? workerWindows(marks, duration) : undefined;
		if (workers) strokes.push(...workers.hops);
		// Keep the first trip from log to counter legible even on a long shift.
		// Later batches retain their stepped totals at normal replay speed.
		if (!short) for (const station of fitted ?? []) {
			const first = station?.batches?.postings[0];
			if (first && first.at > first.sent && first.at - first.sent < 100)
				strokes.push({ start: first.sent, end: first.at, target: batchStroke });
		}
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
		const quiet = (program ? 3000 : normalRun) - (restricted ? accessBudget : 0) - contrast;
		const extra = cache.reduce((sum, w) => sum + Math.max(0, w.target - (w.end - w.start) * detail), 0);
		const reserve = strokes.reduce((sum, w) => sum + w.target, 0);
		// Keep a floor under the ordinary timeline, even when the same
		// burst includes cache strokes, authorization and a second pass.
		const service = workers ? Math.min(9000, workers.busy * 0.65) : 0;
		const background = Math.max(1800, service, Math.max(3000, quiet - extra) - reserve);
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
		function cover(start: number, end: number, priority: number, wire = false) {
			if (start >= duration || start >= end) return;
			boundaries.push({ at: start, priority, change: 1, wire });
			boundaries.push({ at: Math.min(end, duration), priority, change: -1, wire });
		}
		// Show the stamp entering the first machine, crossing the shared
		// port and leaving the second one. Both successful and blocked
		// attempts get the same time. Concurrent trips stay synchronized.
		if (firstDispatch?.until !== undefined) cover(firstDispatch.at, firstDispatch.until, 3);
		// A disk head completes its stroke at the pace of the incoming
		// packet. Keep quiet time for restarts and remounts between visits.
		// Sample once per dispatch time so parallel calls don't use up
		// every close look before the later read that finds no row.
		if (!short && disks) {
			let sampled = 0, previous: number | undefined;
			for (const { at, start, end } of disks.visits) {
				if (previous === at || start === undefined || end === undefined || end <= start || end - start > 40) continue;
				previous = at;
				cover(start, end, 2);
				if (++sampled === 3) break;
			}
		}
		const targets = [base, detail, detail, inspection];
		let conveyor = 0, filing = 0;
		// Stretch contact with the belts, not time spent on disk. All roofs
		// share this window so simultaneous lift strokes stay synchronized.
		if (program) {
			conveyor = targets.push(320) - 1;
			// Let a whole result stream pass in one continuous burst.
			// A close-up of every lift stroke would separate the cars again.
			const stream = targets.push(detail) - 1;
			const launch = targets.push(detail) - 1;
			filing = targets.push(440) - 1;
			for (const host of program.hosts) {
				const presses = host.grid.flatMap((block, index) => block?.kind === 'pack' ? [index] : []);
				for (const index of presses)
					for (const { start, end } of packRack(index, host.traces, host.grid).filings)
						cover(start, end, filing);
			}
			for (const host of program.hosts) for (const { steps, at, initial } of host.traces) {
				// A loaded launch descends from the crew lift before Intake
				// raises it. Cover the wire, excluding any wait for admission.
				if (at === 0 && initial !== undefined && steps.length)
					cover(at, Math.min(steps[0].arrive, at + messageHopMs), launch);
				for (let i = 0; i < steps.length; i++) {
					const step = steps[i];
					const end = step.blockedAt ?? step.end;
					if (!step.returnOnly) cover(step.start, step.call?.depart ?? end, conveyor);
					if (step.belt && step.call) cover(step.call.liftAt, steps[i + 1]?.end ?? step.end, stream);
					else if (step.call) cover(step.call.resume, end, conveyor);
				}
			}
		}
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
		// A new dispatch can clear the printed check in less than one
		// simulated millisecond. Keep this first proof's real dock interval
		// separate so only that interval needs extra viewing time.
		const proof = marks.find(m => m.stage === 'Save receipt' && m.op === 'reply' && m.order && m.slip?.complete);
		const issued = proof?.at ?? duration;
		const nextVisit = proof && marks.find(m => m.pad === proof.pad && m.at > issued && m.request && !m.bufferFull && !m.loss);
		const reset = Math.min(duration, nextVisit?.at ?? duration);
		cover(issued, reset, 0);
		// A compressed program has a separate allowance for returns.
		// Keep their boundaries even when adjacent belts use the same rate.
		const landings = program ? landingWindows(marks, duration) : [];
		const cuts = new Set([begin, finish, issued, reset]);
		const pickup = workers?.sample?.at ?? duration;
		const release = Math.min(duration, workers?.sample?.until ?? duration);
		if (pickup < release) {
			cuts.add(pickup);
			cuts.add(release);
			cover(pickup, release, 0);
		}
		for (const { start, end } of landings) {
			cuts.add(start);
			cuts.add(end);
			cover(start, end, 0);
		}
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
				// Only the crossing needs a minimum. The wait for the machine,
				// the work inside it and the tail after arrival are separate.
				if (program && end - start <= messageHopMs) cover(start, end, 0, true);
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
		const minimums: number[] = [];
		let prev = 0, wires = 0;
		const interval = (end: number) => {
			if (end <= prev) return;
			let priority = active.length - 1;
			while (priority && !active[priority]) priority--;
			// A repeat can overlap another route's first full-speed crossing.
			if (active[2] && targets[priority] < detail) priority = 2;
			lengths[priority] += end - prev;
			const minimum = filing && active[filing] ? targets[filing]
				: conveyor && active[conveyor] ? detail : wires ? wireRate : 0;
			if (priorities.at(-1) !== priority || cuts.has(prev) || minimums.at(-1) !== minimum) {
				if (prev) this.times.push(prev);
				priorities.push(priority);
				minimums.push(minimum);
			}
			prev = end;
		};
		for (const b of boundaries) {
			interval(b.at);
			active[b.priority] += b.change;
			if (b.wire) wires += b.change;
		}
		interval(duration);
		// Repeated deliveries share a close-up budget. Keep a longer window
		// for large batches without making every new placement a 24 s wait.
		const roofSpan = program ? Math.min(16_000, Math.max(service + 6500, 9_000 + program.hosts.reduce(
			(n, host) => n + 420 * host.traces.length, 0))) : maxRun;
		let budget = roofSpan - background - stretch * (finish - begin);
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
		// Preserve existing motion outside the print. A sufficiently long
		// handoff already has room for both strokes and a readable check.
		const visible = (start: number, end: number) => {
			let span = 0;
			for (let i = this.index(start, this.times); i < this.times.length && this.times[i] < end; i++)
				span += this.rates[i] * ((this.times[i + 1] ?? duration) - this.times[i]);
			return span;
		};
		const extend = (start: number, end: number, extra: number) => {
			if (extra <= 0) return;
			const gain = extra / (end - start);
			for (let i = this.index(start, this.times); i < this.times.length && this.times[i] < end; i++)
				this.rates[i] += gain;
		};
		let spare = Math.max(0, maxRun - roofSpan + budget);
		if (issued < reset) {
			const extra = Math.max(0, Math.min(proofStroke - visible(issued, reset), spare));
			extend(issued, reset, extra);
			spare -= extra;
		}
		if (pickup < release) {
			const extra = Math.max(0, Math.min(950 - visible(pickup, release), spare));
			extend(pickup, release, extra);
			spare -= extra;
		}
		// Share at most five extra strokes across the whole wave. A longer
		// run still shows every delivery without taxing cache or belt time.
		let need = 0;
		for (const visit of landings) {
			visit.need = Math.max(0, returnStroke - visible(visit.start, visit.end));
			need += visit.need;
		}
		if (need) {
			const share = Math.min(1, Math.min(spare, 5 * returnStroke) / need);
			for (const visit of landings) extend(visit.start, visit.end, visit.need * share);
			spare -= need * share;
		}
		// Use one floor across simultaneous contacts. Repeated movements
		// share up to four more seconds, leaving longer runs unchanged.
		if (program) {
			const allowance = Math.min(4000, Math.max(0, 19_000 - (maxRun - spare)));
			let cost = 0;
			for (let i = 0; i < this.rates.length; i++)
				cost += Math.max(0, minimums[i] - this.rates[i]) * ((this.times[i + 1] ?? duration) - this.times[i]);
			if (cost > 0) {
				const share = Math.min(1, allowance / cost);
				for (let i = 0; i < this.rates.length; i++)
					this.rates[i] += Math.max(0, minimums[i] - this.rates[i]) * share;
			}
		}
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
