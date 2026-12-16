import { cargoColumn } from '../cargo';
import { queueParcel } from './module-cargo';
import { emptyBay, type Bay, type ModuleFrame, type ReturnStroke } from './module-trace';
import { departure, type ReplayPace } from './replay-pace';
import type { Fitted, Mark, Socket } from './types';

type Bank = NonNullable<Fitted['cores']>;
export const intakeSpillMs = 850;
interface Pass {
	readonly bay: ReturnType<typeof emptyBay>;
	readonly cargo: NonNullable<Bay['cargo']>;
	readonly wait: boolean;
}

/** The stepper, a tap on an empty well and moving a module all use
 * the same saved socket. A transfer preserves capacity and cost.
 * Four CPUs are two complete floors. Move the upper copy as a pair. */
export function moveCores(sockets: readonly Socket[], pins: readonly number[], from: number, to: number) {
	const a = sockets[from]?.coreSizes,
		b = sockets[to]?.coreSizes;
	if (!a || !b || from === to || !pins[from]) return;
	const amount = a[pins[from]] - a[pins[from] - 1];
	const setting = b.indexOf(b[pins[to]] + amount);
	if (!amount || setting < 0) return;
	const next = [...pins];
	next[from]--;
	next[to] = setting;
	return next;
}

/** A processing reservation belongs to a single module. Requests wait on
 * that module's inlet. The host can print a return while all its CPUs work. */
export class CoreTrace {
	readonly sockets: Bay[] = [emptyBay(), emptyBay()];
	readonly host = {
		working: false, returning: false, returnPhase: 0, offline: false, refused: false,
		returns: new Array<ReturnStroke | undefined>(2),
	};
	readonly frame: ModuleFrame;
	/** One rack is shared by all CPUs, including the lower floor. */
	waiting = 0;
	readonly spills: Mark[] = [];
	private readonly jobs: Pass[] = [];
	private readonly incidents: Mark[] = [];
	private readonly replies: ReturnStroke[] = [];
	private first = 0;
	private last = -1;

	constructor(
		readonly pad: number,
		readonly bank: Bank,
		marks: readonly Mark[],
		private readonly pace: ReplayPace,
	) {
		const hosts = [];
		hosts[pad] = this.host;
		this.frame = { sockets: this.sockets, hosts };
		const width = bank.stackOnly ? 1 : 2;
		if (bank.count > width) for (const socket of this.sockets) socket.lower = emptyBay();
		const pending = new Set<string>();
		const free = [0, 0];
		for (const m of marks) {
			if (m.from === pad && m.pad !== pad && (m.op === 'reply' || (m.op === 'drop' && m.version !== undefined))) {
				// A read returns the actual copy, even a stale one. A save
				// sends a receipt. Nothing allocates another CPU for either.
				const read = m.request ? m.request.operation === 'Read' : bank.tool === 'clone';
				const start = pace.screenAt(departure(m)), end = pace.screenAt(m.at);
				const column = cargoColumn(m.stockKey ?? m.key, read && !!m.version, m.version);
				// Two sight glasses sample simultaneous returns. Additional
				// replies still light the printer without jumping into view.
				const side = start >= free[0] ? 0 : start >= free[1] ? 1 : undefined;
				if (side !== undefined) free[side] = end;
				this.replies.push({ start, end, column, side });
			}
			if (m.pad !== pad) continue;
			if (m.op === 'off' || m.op === 'drop') this.incidents.push(m);
			if (m.workerSlot === undefined || m.until === undefined) continue;
			const bay = this.sockets[m.workerSlot % width];
			const wait = m.op === 'wait';
			const write = wait ? m.waitingFor === 'write' : m.op === 'write';
			const fromStack = !wait && pending.delete(m.workerSlot + '/' + m.at);
			if (wait) pending.add(m.workerSlot + '/' + m.until);
			const cargo = {
				column: cargoColumn(m.stockKey ?? m.key, write, m.version),
				start: pace.screenAt(m.at),
				end: pace.screenAt(m.until),
				from: -0.5,
				to: 0.5,
				fromStack,
			};
			this.jobs.push({ bay: m.workerSlot < width ? bay : bay.lower!, wait, cargo });
		}
	}
	seek(now: number) {
		const screen = this.pace.screenAt(now);
		if (screen < this.last) this.first = 0;
		this.last = screen;
		for (const b of this.sockets) {
			clear(b);
			if (b.lower) clear(b.lower);
		}
		const host = this.host;
		this.waiting = this.spills.length = 0;
		host.offline = host.refused = host.returning = host.working = false;
		host.returnPhase = 0;
		host.returns.fill(undefined);
		for (const m of this.incidents) {
			if (m.at > now) break;
			if (m.op === 'off' && (m.until ?? Infinity) > now) host.offline = true;
			if (m.op !== 'drop') continue;
			const age = screen - this.pace.screenAt(m.at);
			if (m.bufferFull === 'intake' && this.bank.rack !== undefined) {
				// The rack trips its own relief latch. CPU work continues.
				if (age < intakeSpillMs && this.spills.length < 6) this.spills.push(m);
			} else if (age < 480) host.refused = true;
		}
		if (host.offline) return;
		while (this.first < this.jobs.length && this.jobs[this.first].cargo.end <= screen) this.first++;
		for (let i = this.first; i < this.jobs.length; i++) {
			const { cargo, wait, bay } = this.jobs[i];
			if (cargo.start > screen) break;
			if (cargo.end <= screen) continue;
			if (wait) {
				this.waiting++;
				bay.queued++;
				queueParcel(bay, cargo.column, cargo);
			} else {
				bay.cargo = cargo;
				bay.motor = cargo;
				bay.phase = 1 + Math.min(4, Math.floor((5 * (screen - cargo.start)) / (cargo.end - cargo.start)));
				host.working = true;
			}
		}
		for (const reply of this.replies) {
			if (reply.start > screen) break;
			if (reply.end <= screen) continue;
			host.returning = true;
			if (reply.side !== undefined) host.returns[reply.side] = reply;
			host.returnPhase = 1 + Math.min(4, Math.floor((5 * (screen - reply.start)) / (reply.end - reply.start)));
		}
	}
	spillAge(mark: Mark) {
		return this.last - this.pace.screenAt(mark.at);
	}
}
function clear(bay: ReturnType<typeof emptyBay>) {
	bay.phase = bay.queued = bay.parcels.length = 0;
	bay.cargo = undefined;
	bay.motor = undefined;
	bay.stackLifts.length = 0;
}
