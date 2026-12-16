import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

interface Visit { mark: Mark; until: number }

/** Motion on the two sides of one local CPU. Zero is the working head and
 * one is the sill. A negative value means the parcel is inside the casing. */
export class LocalFlow {
	inlet = -1;
	outlet = -1;
	key = 0;
	version = 1;
	read = false;
	loaded = false;
	hold = 0;
	brake = 0;
	waiting?: Mark;

	constructor(private readonly pace: ReplayScale) {}

	seek(stroke: Visit | undefined, queued: Mark | undefined, now: number) {
		this.inlet = this.outlet = -1;
		this.waiting = queued;
		this.key = 0;
		this.version = 1;
		this.read = this.loaded = false;
		this.hold = this.brake = 0;
		const time = this.pace.screenAt(now);
		if (queued?.until !== undefined) {
			const since = this.pace.screenAt(queued.at);
			const release = this.pace.screenAt(queued.until);
			const ramp = Math.min(160, (release - since) / 2);
			this.hold = ramp > 0 ? Math.min(1, (time - since) / ramp) : 1;
			// Retract the gate just before pickup. A host failure never opens it.
			this.brake = queued.hostVisit?.start === queued.until && ramp > 0
				? Math.min(this.hold, (release - time) / Math.min(100, ramp)) : this.hold;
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
		this.read = visit ? visit.action === 'read' : m.op === 'read' || m.waitingFor === 'read';
		// A forwarded lookup still needs its row from storage. Only a
		// completed local lookup or a known revision can fill that pallet.
		this.loaded = !this.read || visit?.action === 'read' || !!m.version;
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
