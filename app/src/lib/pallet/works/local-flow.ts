import type { ReplayScale } from '../../game/pace';
import { kitFrame } from './grid-cargo';
import type { LocalPasses } from './local-passes';
import type { ProgramReplay } from './roof-program';
import type { Mark } from './types';

interface Visit { mark: Mark; until: number }
interface Transfer { start: number; end: number; frame: number; seated?: boolean }

/** The gallery is the boundary of the whole program. Intake, Filter,
 * Call and Reply can each use the CPU without a new external delivery. */
export function programGallery(program: ProgramReplay, pad: number, marks: readonly Mark[]) {
	const host = program.hosts.find(h => h.pad === pad);
	if (!host) return;
	const inputs: Transfer[] = [], outputs: Transfer[] = [];
	const brakes = new Map<number, Mark>();
	const waiting = new Map<Mark, number>();
	for (const m of marks) {
		if (m.pad === pad && m.op === 'wait' && m.from !== undefined && m.until !== undefined)
			brakes.set(m.until, m);
	}
	for (const trace of host.traces) {
		const first = trace.steps[0], last = trace.steps.at(-1);
		if (!first || !last) continue;
		const send = trace.steps.find(step => step.call)?.call;
		const response = trace.steps.findLast(step => step.call)?.call;
		const terminal = program.grid[last.index]?.kind;
		const delivers = !trace.stop && (terminal === 'reply' || terminal === 'empty');
		if (!first.returnOnly) {
			const frame = kitFrame(trace.initial, false, program.options?.broker, trace.stamp);
			const wait = brakes.get(first.start);
			if (wait) waiting.set(wait, frame);
			const end = send?.depart ?? (delivers ? last.arrive : last.end);
			inputs.push({ start: first.start, end, frame, seated: !!wait });
		}
		if (delivers) {
			const receipt = trace.initial !== undefined && trace.value !== undefined && response?.found !== false;
			outputs.push({ start: response?.liftAt ?? last.arrive, end: last.end, frame: kitFrame(trace.value, receipt, program.options?.broker, trace.stamp) });
		}
	}
	// The inlet and outlet are independent. A following admission can
	// close the first window early while its owner is still processing.
	inputs.sort((a, b) => a.start - b.start);
	outputs.sort((a, b) => a.end - b.end);
	for (let i = 1; i < inputs.length; i++) inputs[i - 1].end = Math.min(inputs[i - 1].end, inputs[i].start);
	for (let i = 1; i < outputs.length; i++) outputs[i].start = Math.max(outputs[i].start, outputs[i - 1].end);
	return { inputs, outputs, waiting };
}

function passing(strokes: readonly Transfer[], now: number) {
	let lo = 0, hi = strokes.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (strokes[mid].end <= now) lo = mid + 1;
		else hi = mid;
	}
	const stroke = strokes[lo];
	return stroke && stroke.start <= now ? stroke : undefined;
}

/** Motion on the two sides of one local CPU. Zero is the working head and
 * one is the sill. A negative value means the parcel is inside the casing. */
export class LocalFlow {
	inlet = -1;
	outlet = -1;
	key = 0;
	version = 1;
	kitPart?: number;
	read = false;
	loaded = false;
	hold = 0;
	below = 0;
	brake = 0;
	waiting?: Mark;
	under?: Mark;
	raise = 0;
	departing = 0;
	inside = false;
	press = -1;
	film = false;
	inFrame?: number;
	outFrame?: number;

	constructor(private readonly pace: ReplayScale, private readonly passes: LocalPasses,
		readonly gallery?: ReturnType<typeof programGallery>) {}

	private approach(wait: Mark, time: number, since: number, ramp: number) {
		// Returning work already travelled to the brake in the previous
		// stroke. A new tray rises even if it starts under another one.
		return ramp > 0 && !(wait.hostVisit && this.passes.previous.has(wait.hostVisit))
			? Math.min(1, (time - since) / ramp) : 1;
	}

	seek(stroke: Visit | undefined, queued: Mark | undefined, now: number, under?: Mark) {
		this.inlet = this.outlet = this.press = -1;
		this.film = false;
		this.waiting = queued;
		this.under = under;
		this.raise = this.below = 0;
		this.departing = 0;
		this.inside = false;
		this.key = 0;
		this.version = 1;
		this.kitPart = undefined;
		this.read = this.loaded = false;
		this.hold = this.brake = 0;
		const time = this.pace.screenAt(now);
		if (queued?.until !== undefined) {
			const since = this.pace.screenAt(queued.at);
			const release = this.pace.screenAt(queued.until);
			const ramp = Math.min(160, (release - since) / 2);
			this.hold = this.approach(queued, time, since, ramp);
			if (under?.until !== undefined) {
				const arrival = this.pace.screenAt(under.at);
				const lift = Math.min(160, (this.pace.screenAt(under.until) - arrival) / 2);
				this.below = this.approach(under, time, arrival, lift);
				this.raise = this.approach(under, time, arrival, Math.min(lift, release - arrival));
			}
			// Retract the gate just before pickup. A host failure never opens it.
			this.brake = (queued.hostVisit?.start === queued.until || this.gallery?.waiting.has(queued)) && ramp > 0
				? Math.min(this.hold, (release - time) / Math.min(100, ramp)) : this.hold;
		}
		if (this.gallery) {
			const entering = passing(this.gallery.inputs, now);
			const leaving = passing(this.gallery.outputs, now);
			this.inFrame = entering?.frame;
			this.outFrame = leaving?.frame;
			if (entering) {
				const start = this.pace.screenAt(entering.start), end = this.pace.screenAt(entering.end);
				this.inlet = (entering.seated ? 0.75 : 1) * (end - time) / (end - start);
				if (entering.seated && queued && queued.at <= entering.start)
					this.departing = Math.max(0, Math.min(1, (this.inlet - 0.33) * 4));
			}
			if (leaving) {
				const start = this.pace.screenAt(leaving.start), end = this.pace.screenAt(leaving.end);
				this.outlet = (time - start) / (end - start);
			}
			return;
		}
		if (!stroke) return;
		const m = stroke.mark;
		if (!m.localWorkKind && !m.hostVisit &&
			(m.until === undefined || (m.op !== 'work' && m.op !== 'read' && m.op !== 'write'))) return;
		const visit = m.hostVisit;
		const start = this.pace.screenAt(visit?.start ?? m.at);
		const end = this.pace.screenAt(visit?.end ?? m.serviceEnd ?? stroke.until);
		if (end <= start || time < start || time >= end) return;
		this.key = Math.abs(m.stockKey ?? m.key);
		this.version = m.version ?? 1;
		this.kitPart = m.kitPart;
		this.read = visit ? visit.action === 'read' : m.op === 'read' || m.waitingFor === 'read';
		// A forwarded lookup still needs its row from storage. Only a
		// completed local lookup or a known revision can fill that pallet.
		this.loaded = !this.read || visit?.action === 'read' || !!m.version;
		// A registration or status read uses the inner well while a local
		// batch owns the stop. It cannot come up through the waiting job.
		this.inside = !visit && !!queued;
		this.film = !!visit && this.passes.prints.has(visit);
		if (visit && m.localWorkKind === 'celery') {
			// One ticket passes under the die. Adjacent batches keep it there.
			// When the CPU yields, the lift backs out to the brake instead of
			// dispatching a finished job and fetching a second one.
			const before = this.passes.previous.get(visit);
			const next = this.passes.next.get(visit);
			const t = (time - start) / (end - start);
			const entry = before && before.end === visit.start ? 0 : 0.24;
			const exit = next && next.start === visit.end ? 1 : 0.76;
			if (t < entry) {
				this.inlet = (visit.arrived < visit.start ? 0.75 : 1) * (1 - t / entry);
				// Feed the oldest off the top. A younger job may have
				// arrived after pickup, in which case no lift was needed.
				if (queued && queued.at <= visit.start && visit.arrived < visit.start)
					this.departing = Math.max(0, Math.min(1, (this.inlet - 0.33) * 4));
			} else if (t >= exit) {
				const distance = (t - exit) / (1 - exit);
				if (next) {
					this.inlet = 0.75 * distance;
					// The older tray rises as the returning one noses
					// under it. Both stay visible during the wait.
					if (queued && (queued.until ?? 0) >= visit.end)
						this.raise = Math.min(1, Math.max(0, (distance - 0.25) * 2.6));
				} else this.outlet = distance;
			} else {
				const run = (t - entry) / (exit - entry);
				const from = entry ? 0 : 0.5;
				const to = !next ? 1 : exit < 1 ? 0 : 0.5;
				this.press = run < 0.5 ? from + (0.5 - from) * run * 2 : 0.5 + (to - 0.5) * (run * 2 - 1);
			}
			return;
		}
		const half = (end - start) * 0.5;
		const travel = Math.min(390, half * 0.73);
		const transfer = Math.min(175, half * 0.27);
		// Leave the load against the inner jaw through a long service. It
		// only disappears while crossing behind the spindle at mid-stroke.
		const incoming = time < start + half;
		const run = incoming ? time - start : end - time;
		const seated = incoming && visit && visit.arrived < visit.start;
		const position = 0.25 + (seated ? 0.5 : 0.75) * Math.max(0, 1 - run / travel)
			- 0.25 * Math.max(0, 1 - (half - run) / transfer);
		if (incoming) this.inlet = position;
		else this.outlet = position;
	}
}
