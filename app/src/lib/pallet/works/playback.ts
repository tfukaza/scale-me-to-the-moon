import { isDispatch } from './platform';
import { wirePairs } from './construction';
import { cableKey } from './cable-key';
import { BucketTrace } from './bucket-trace';
import { ScheduleTrace } from './schedule-trace';
import { MySQLTrace } from './mysql-trace';
import { LocalFlow } from './local-flow';
import { localBays } from './local-bay';
import { modulePins } from './modules';
import type { Joint } from '../../game/packet-mark';
import type { Shift } from './catalog';
import { ReplayPace } from './replay-pace';
import { EncoderTrace } from './encoder';
import { ModuleTrace, type ModuleFrame } from './module-trace';
import type { Receipt, Mark, Check, Machine, Fitted, PodState } from './types';
import { Intake, spillDuration, type IntakeStay } from '../progress';
import { DockTrace } from './dock-trace';
import { SenderTrace } from './sender-trace';
import { LogTrace } from './log-trace';
import { BrokerTrace } from './broker-trace';
import { CoreTrace } from './cores';
import { WorkerTrace } from './worker-trace';
import { FlightTrace, trafficMarks } from './flight-trace';
import { QueueLine } from '../../game/resources/broker';
import type { Tray, Item } from '../yard';
import type { EdgeRelease } from '../edge';
import { live } from '../../game/resources/cache';

export const missed = (m: Mark) =>
	m.op === 'drop' || m.op === 'off' || (!!m.slip && (!m.slip.complete || m.slip.late));
export const passes = (check: Check) =>
	Number.isFinite(check.value) && (check.max ? check.value <= check.target : check.value >= check.target);
export const amount = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(2))) : '—');
/** Keep the full event in the log. Only shorten a failure when its cause is known from the delivery. */
export function evidence(mark: Mark): string {
	if (mark.diagnosis) return mark.diagnosis.summary;
	const { request, slip, order, text } = mark;
	if (!request?.recipient || !slip || mark.op !== 'reply' || (slip.complete && !slip.late)) return text;
	let reason = request.recipient;
	if (!slip.complete) {
		if (mark.contents !== 'receipts' || !order || (mark.routeFault && !mark.routeFault.source)) return text;
		// A missing receipt shifts the whole page. A misplaced or stale receipt is still present.
		const missing = order.wanted.find((p) => !order.actual.some((a) => p.part === a.part && p.key === a.key));
		if (!missing) return text;
		reason += ' · Missing #' + missing.key;
		if (mark.routeFault?.kind === 'skipped' && mark.routeFault.source)
			reason += ' · Full tray skipped ' + (mark.routeFault.source === 'filter' ? 'Filter' : 'Clone');
	}
	if (slip.late) {
		const ms = slip.lateByMs;
		if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return text;
		reason += ' · ' + (ms < 0.01 ? '<0.01' : amount(ms)) + ' ms late';
	}
	return reason;
}
export function measure(check: Check, value = check.value) {
	const { unit } = check;
	if (!unit || !Number.isFinite(value)) return amount(value);
	if (unit === '$') return '$' + amount(value);
	return amount(value) + (unit === '%' ? '%' : ' ' + unit);
}
export const goalText = (check: Check) =>
	check.name + (check.max ? ' ≤ ' : ' ≥ ') + measure(check, check.target);
export function outcome(check: Check) {
	if (!Number.isFinite(check.value)) return goalText(check) + ' · —';
	const relation = passes(check) ? (check.max ? ' ≤ ' : ' ≥ ') : check.max ? ' > ' : ' < ';
	return check.name + ' · ' + measure(check) + relation + measure(check, check.target);
}
const day = 86400000;
export const timestamp = (n: number) =>
	n >= 3600000
		? Math.floor(n / day) + ' d ' + Math.floor((n % day) / 3600000) + ' h elapsed'
		: amount(n) + ' ms';
const shape = (m: Mark) => Math.abs(Math.floor(m.stockKey ?? m.key)) % 3;
export function connections(
	receipt: Receipt,
	shift: Shift,
	pins: readonly number[],
	traffic = trafficMarks(receipt),
) {
	const pairs = new Map<number, [number, number]>();
	function connect(a: number, b: number) {
		const key = cableKey(a, b);
		if (!pairs.has(key)) pairs.set(key, a < b ? [a, b] : [b, a]);
	}
	for (const m of traffic) {
		const { pad } = m;
		const from = m.cutFrom ?? m.from;
		if (
			from === undefined ||
			from === pad ||
			receipt.fitted?.[from]?.offline ||
			receipt.fitted?.[pad]?.offline
		)
			continue;
		connect(from, pad);
	}
	// A stopped reader still has physical links. Only its observed
	// deliveries can light them.
	for (const [from, to] of shift.card.links ?? []) {
		if (receipt.fitted?.[from]?.offline || receipt.fitted?.[to]?.offline) continue;
		connect(from, to);
	}
	for (const [pad, equipment] of (receipt.fitted ?? []).entries()) {
		const source = equipment.subscribedTo;
		if (source === undefined) continue;
		connect(source, pad);
	}
	// A connected but idle Router still has a physical fiber.
	for (const [index, { jack, pad, module }] of shift.card.sockets.entries()) {
		if (module?.outputs && isDispatch(module.input)) {
			for (const [host, target] of module.outputs.entries()) {
				if (pins[index] !== 2 && pins[index] !== host) continue;
				connect(pad, target);
			}
		}
		// Switching off a host or unplugging a different input cannot
		// remove this cable. Only measured traffic animates the strand.
		if (jack === undefined || !pins[index]) continue;
		for (const [a, b] of wirePairs(shift.card, index, receipt.fitted)) connect(a, b);
	}
	return [...pairs.values()];
}

function crate(m: Mark, span: number): Tray {
	return {
		id: m.key,
		side: 0,
		landing: 0,
		order: {
			at: m.at,
			key: m.stockKey ?? shape(m),
			version: m.version ?? 1,
			// A delete writes to SQL, but the fork starts with an empty
			// tray. Both the floor and its hit target use this direction.
			write: m.op === 'write' && !m.withdrawal,
			limit: 0,
		},
		stage: 'service',
		start: m.at,
		end: Math.max(m.at + 1, m.until ?? m.at + span),
		actual: 0,
		reason: '',
		turn: 0,
		queued: 0,
		fetched: false,
		dispatched: m.at,
	};
}
interface Stroke {
	mark: Mark;
	until: number;
	tray: Tray;
	item: Item;
	removed?: EdgeRelease;
	dispatchAt?: number;
	bank?: { start: number; period: number };
}
export class StationView {
	readonly intake = new Intake();
	readonly line: QueueLine;
	readonly broker?: BrokerTrace;
	readonly log?: LogTrace;
	readonly worker?: WorkerTrace;
	readonly bucket?: BucketTrace;
	readonly schedule?: ScheduleTrace;
	private readonly controller?: readonly PodState[];
	private position = -1;
	private readonly rack?: Fitted['host'];
	private placement = -1;
	reservation?: NonNullable<Fitted['host']>['placements'][number];
	pods?: PodState;
	readonly mysql?: MySQLTrace;
	readonly cores?: CoreTrace;
	readonly pickup: readonly number[];
	private readonly stays: IntakeStay[] = [];
	private readonly strokes: Stroke[] = [];
	private readonly fills: Stroke[] = [];
	private fillIndex = 0;
	private index = 0;
	private time = -Infinity;
	last?: Mark;
	work?: Stroke;
	/** A simultaneous API read cannot clear an occupied local machine. */
	local?: Stroke;
	localProgress = -1;
	readonly localCpus: (Stroke | undefined)[] = [];
	readonly laneProgress: number[] = [];
	readonly feeds: LocalFlow[] = [];
	batchPhase?: number;
	reject?: Mark;
	loss?: Mark;
	private readonly initialShelf: readonly Item[];
	readonly shelf: Item[] = [];
	readonly waiting: Mark[] = [];
	hasOutbox = false;
	outgoing?: Stroke;
	/** The front hoist is lane zero. Subsequent drives have independent drawers. */
	readonly drives: (Mark | undefined)[] = [];
	/** A side lane may commit during the front reader's stroke. A tag
	 * identifies the record actually on display, including that snapshot. */
	get exposedShelf() {
		return this.drives[0]?.shelf ?? this.shelf;
	}
	exposedRow(key: number) {
		const rows = this.exposedShelf;
		for (let i = 0; i < rows.length; i++) if (rows[i].key === key) return i;
		return -1;
	}
	/** A repeating cam may coast between rapid identical hits. Work and
	 * the shelf still refer to the exact reservation under the playhead. */
	cachePose?: Stroke;
	cacheProgress = 0;
	constructor(
		readonly kind: Machine,
		readonly indexOnDeck: number,
		readonly span: number,
		marks: readonly Mark[],
		private readonly pace?: ReplayPace,
		readonly encoder?: EncoderTrace,
		fitted?: Fitted,
		localBay = false,
	) {
		this.localCpus.length = this.laneProgress.length = fitted?.localCpus ?? 0;
		if (localBay && pace) {
			for (let i = 0; i < Math.max(1, this.localCpus.length); i++) this.feeds.push(new LocalFlow(pace, pace.passes));
		}
		if (fitted?.bucketSources && pace) this.bucket = new BucketTrace(indexOnDeck, marks, pace, fitted.bucketSources);
		this.controller = fitted?.controller;
		this.rack = fitted?.host;
		this.reservation = this.rack?.placements[0]?.at === 0 ? this.rack.placements[0] : undefined;
		if (fitted && pace) this.schedule = ScheduleTrace.from(fitted, marks, pace);
		if (kind === 'store' && pace && marks.some(m => m.pad === indexOnDeck && m.stock))
			this.mysql = new MySQLTrace(indexOnDeck, marks, pace);
		this.initialShelf = fitted?.initialShelf ?? [];
		this.drives.length = fitted?.diskLanes ?? 0;
		this.drives.fill(undefined);
		this.shelf.push(...this.initialShelf);
		if (kind === 'queue') {
			if (fitted?.retainedLog || marks.some((m) => m.pad === indexOnDeck && m.log?.action === 'append'))
				this.log = new LogTrace(marks);
			else this.broker = new BrokerTrace(indexOnDeck, marks, fitted);
		}
		this.line = this.broker?.lines[0] ?? new QueueLine();
		if ((kind === 'worker' || fitted?.host) && !encoder) {
			const trace = new WorkerTrace(indexOnDeck, marks, pace);
			if (trace.measured) this.worker = trace;
		} else if (kind === 'app' && fitted?.cores && pace)
			this.cores = new CoreTrace(indexOnDeck, fitted.cores, marks, pace);
		this.pickup = this.worker?.pickup ?? [];
		let previousWrite: Stroke | undefined;
		let dispatched = 0;
		for (const receipt of marks) {
			if (receipt.pad !== indexOnDeck || receipt.cutFrom !== undefined || receipt.cutAt !== undefined) continue;
			const m = receipt;
			// A measured service always occupies its real interval. Brief
			// acknowledgement strokes should finish before the next handoff.
			const dwell = kind === 'cache' && m.purge ? 720 : 400;
			// A cache fill is journalled at commit. The loader travels during
			// the preceding reservation, never a second time after publication.
			const fill = kind === 'cache' && m.op === 'copy' && !m.purge ? m.cacheWork : undefined;
			const until = fill?.end ??
				m.until ?? (pace && m.op !== 'wait' ? pace.simulatedAt(pace.screenAt(m.at) + dwell) : m.at + span);
			const stroke: Stroke = {
				mark: m,
				until,
				tray: crate(m, until - m.at),
				item: { key: m.stockKey ?? shape(m), version: m.version ?? 1 },
			};
			const prior = this.strokes.at(-1);
			this.strokes.push(stroke);
			if (fill) {
				stroke.tray.start = fill.start;
				stroke.tray.end = fill.end;
				this.fills.push(stroke);
			}
			if (pace && m.cacheWork && m.op === 'read') {
				// One representative stroke per burst of identical hits.
				// Never bridge a mutation, different slot, expiry or idle gap.
				const start = pace.screenAt(m.at), end = pace.screenAt(until);
				if (end - start < 300 && m.version !== undefined) {
					const same = prior?.bank && prior.mark.op === 'read' && prior.item.key === stroke.item.key &&
						prior.mark.cacheSlot === m.cacheSlot && prior.mark.version === m.version &&
						start - pace.screenAt(prior.until) < 300 &&
						!prior.mark.shelf?.some((row) => row.key === stroke.item.key && (row.expires ?? Infinity) <= m.at);
					const bank = (same && prior?.bank) || { start, period: 0 };
					const span = end - bank.start;
					bank.period = span / Math.max(1, Math.round(span / 640));
					stroke.bank = bank;
				}
			}
			// One visible dispatch jaw. Further committed rows wait inside
			// the writer until the previous copy has left on the fiber.
			if (m.waitingFor === 'replication') {
				this.hasOutbox = true;
				stroke.dispatchAt = Math.max(m.at, dispatched);
				dispatched = until;
			}
			if (pace && m.batch && m.batch.total > 1) {
				// One lift handles a run of consecutive row writes. Divide the
				// measured run into whole trips close to 800 ms on screen. A
				// queue gap or an intervening read returns the empty lift home.
				const same = previousWrite && previousWrite.until === m.at &&
					previousWrite.mark.batch!.index + 1 === m.batch.index &&
					previousWrite.mark.diskLane === m.diskLane && previousWrite.mark.stockKey === m.stockKey;
				const bank = (same && previousWrite?.bank) || { start: pace.screenAt(m.at), period: 0 };
				const span = pace.screenAt(until) - bank.start;
				bank.period = span / Math.max(1, Math.round(span / 800));
				previousWrite = stroke;
				previousWrite.bank = bank;
			}
			// A controller waiting to place a Pod has no customer carton on its intake.
			if (kind === 'app' && !m.loss && (!this.controller || m.waitingFor || m.request) &&
				(m.op === 'wait' || m.op === 'drop'))
				this.stays.push({
					id: this.stays.length,
					node: 'api',
					key: 1 + shape(m),
					kind: m.waitingFor === 'read' || (!m.waitingFor && m.request?.operation === 'Read') ? 'read' : 'edit',
					version: m.version ?? m.request?.order.actual[0]?.revision,
					refusedAtIntake: m.bufferFull === 'intake',
					arrive: m.at,
					start: until,
					end: until,
					rejected: m.op === 'drop',
					lost: false,
				});
		}
	}
	// An eviction can have the wire opcode of a write or a copy. Never
	// stock that command. Only a previously visible, removed record
	// belongs in the release jaw, including when the rack shifts left.
	private evict(s: Stroke) {
		const slot = this.shelf.findIndex((row) => row.key === s.item.key);
		s.removed = undefined;
		if (slot < 0) return;
		const item = this.shelf[slot];
		if (s.mark.shelf?.some((row) => row.key === item.key && row.version === item.version)) return;
		s.removed = { slot, item };
		if (!s.mark.shelf) {
			this.shelf.copyWithin(slot, slot + 1);
			this.shelf.length--;
		}
	}
	// Hardware travels smoothly through changes in playback speed while
	// the underlying CPU is released at its exact simulated completion.
	private pose(stroke: Stroke | undefined, now: number) {
		if (!stroke) return -1;
		const start = stroke.mark.at;
		const end = stroke.mark.serviceEnd ?? stroke.until;
		const from = this.pace?.screenAt(start) ?? start;
		const length = (this.pace?.screenAt(end) ?? end) - from;
		return length > 0 ? ((this.pace?.screenAt(now) ?? now) - from) / length : -1;
	}
	private expire(now: number) {
		let kept = 0;
		for (const item of this.shelf)
			if (item.expires === undefined || live(item.expires, now)) this.shelf[kept++] = item;
		this.shelf.length = kept;
	}
	private stock(s: Stroke) {
		// Two exposed positions show the most recently handled record shapes.
		const i = this.shelf.findIndex((row) => row.key === s.item.key);
		if (i >= 0) this.shelf[i] = s.item;
		else {
			if (this.shelf.length === 2) {
				const removed = this.shelf.shift();
				if (!s.mark.completesService && removed?.key === this.work?.tray.order.key) this.work = s;
			}
			this.shelf.push(s.item);
		}
	}
	seek(now: number) {
		this.encoder?.seek(now);
		this.bucket?.seek(now);
		this.schedule?.seek(now);
		if (this.rack) {
			// The preflight view hides traffic, but the fitted rack already
			// carries the reservations shown on the zero-time deck.
			const at = Math.max(0, now);
			const history = this.rack.placements;
			while (this.placement >= 0 && history[this.placement].at > at) this.placement--;
			while (this.placement + 1 < history.length && history[this.placement + 1].at <= at) this.placement++;
			this.reservation = history[this.placement];
		}
		if (this.controller) {
			const states = this.controller;
			while (this.position >= 0 && states[this.position].at > now) this.position--;
			while (this.position + 1 < states.length && states[this.position + 1].at <= now) this.position++;
			this.pods = states[this.position];
		}
		this.mysql?.seek(now);
		this.worker?.seek(now);
		this.cores?.seek(now);
		this.broker?.seek(now);
		this.log?.seek(now);
		if (now < this.time) {
			this.fillIndex = this.index = this.shelf.length = 0;
			this.drives.fill(undefined);
			this.shelf.push(...this.initialShelf);
			this.local = this.work = this.reject = this.last = this.loss = undefined;
			this.localCpus.fill(undefined);
		}
		this.time = now;
		while (this.index < this.strokes.length && this.strokes[this.index].mark.at <= now) {
			const s = this.strokes[this.index++],
				m = s.mark;
			this.last = m;
			if (this.localCpus.length) {
				if (m.wipe || m.op === 'off') this.localCpus.fill(undefined);
				else if (m.cpu !== undefined && m.until !== undefined) this.localCpus[m.cpu] = s;
			}
			if (m.wipe || m.op === 'off') this.local = undefined;
			else if (m.localWorkKind && m.until !== undefined) this.local = s;
			if (m.wipe) {
				this.shelf.length = 0;
				this.work = undefined;
				this.drives.fill(undefined);
			}
			if (m.op === 'off') {
				this.loss = m;
				this.work = undefined;
				this.drives.fill(undefined);
			} else if (m.op === 'drop') {
				// A later timeout report must not eject another physical box.
				// A press interruption is visible on its socket. A requeued
				// delivery already belongs to the broker at this instant.
				if (!m.loss && !this.worker?.reports(m)) this.reject = m;
			} else if (m.op !== 'wait') {
				if (this.loss && this.loss.until === undefined) this.loss = undefined;
				if (m.diskLane !== undefined) this.drives[m.diskLane] = m;
				if (
					(m.diskLane === undefined || m.diskLane === 0) &&
					!m.completesService &&
					(!this.work ||
						this.work.until <= m.at ||
						(m.component !== undefined && this.work.mark.op === 'read' && m.op === 'work') ||
						m.until !== undefined ||
						m.purge ||
						m.op === 'write' ||
						m.op === 'copy')
				)
					this.work = s;
				if (this.kind === 'store' || this.kind === 'replica' || this.kind === 'cache') {
					if (m.purge) {
						this.expire(m.at);
						this.evict(s);
					}
					if (m.diskLane) {
						// A separate drawer has its own stock window. Do not move
						// the row already on the front fork out from under it.
						continue;
					}
					if (m.shelf) {
						this.shelf.length = 0;
						for (const item of m.shelf) this.shelf.push(item);
					} else if (
						!m.purge &&
						!m.withdrawal &&
						!m.batch &&
						!m.wipe &&
						(m.op === 'copy' || m.op === 'write' || (m.op === 'read' && (this.kind !== 'cache' || m.version)))
					)
						this.stock(s);
				}
			}
		}
		if (this.loss && (this.loss.until ?? Infinity) <= now) this.loss = undefined;
		if (this.reject && this.reject.at + this.span <= now) this.reject = undefined;
		if (this.work && this.work.until <= now) this.work = undefined;
		if (this.local && this.local.until <= now) this.local = undefined;
		this.localProgress = this.pose(this.local, now);
		for (let i = 0; i < this.localCpus.length; i++) {
			const slot = this.localCpus[i];
			if (slot && slot.until <= now) this.localCpus[i] = undefined;
			this.laneProgress[i] = this.pose(this.localCpus[i], now);
		}
		while (this.fillIndex < this.fills.length && this.fills[this.fillIndex].until <= now) this.fillIndex++;
		const fill = this.fills[this.fillIndex];
		if (fill && fill.tray.start <= now && !this.loss) this.work = fill;
		if (this.kind === 'cache') {
			const prev = this.strokes[this.index - 1];
			this.cachePose = this.work ??
				(prev?.bank && prev.bank === this.strokes[this.index]?.bank ? prev : undefined);
		}
		const bank = (this.work ?? this.cachePose)?.bank;
		this.batchPhase = bank?.period && this.pace
			? ((this.pace.screenAt(now) - bank.start) / bank.period) % 1
			: undefined;
		for (let i = 0; i < this.drives.length; i++) {
			const job = this.drives[i];
			if (job && (job.until ?? job.at) <= now) this.drives[i] = undefined;
		}
		if (this.kind === 'cache') {
			this.expire(now);
			this.cacheProgress = 0;
			if (this.cachePose) {
				// A cam on a momentary action moves evenly across replay pace
				// boundaries. Measured work still follows the service interval.
				const { mark, until } = this.cachePose;
				const scale = mark.until === undefined ? this.pace : undefined;
				const at = this.cachePose.tray.start;
				const start = scale ? scale.screenAt(at) : at;
				const end = scale ? scale.screenAt(until) : until;
				this.cacheProgress = this.batchPhase ??
					(end > start ? ((scale ? scale.screenAt(now) : now) - start) / (end - start) : 0);
			}
		}
		this.waiting.length = 0;
		this.outgoing = undefined;
		for (let i = 0; i < this.index; i++) {
			const s = this.strokes[i];
			if (s.mark.op !== 'wait' || s.until <= now) continue;
			// The active upload belongs to its drum window. Only work that
			// has not acquired that lane still occupies the intake rack.
			if (this.bucket && s.mark.waitingFor === 'write' && s.mark.queue &&
				now >= s.mark.at + s.mark.queue.processor) continue;
			if (s.dispatchAt === undefined) this.waiting.push(s.mark);
			else if (s.dispatchAt <= now) this.outgoing = s;
		}
		if (this.kind === 'app') this.intake.read(this.stays, now);
		for (let i = 0; i < this.feeds.length; i++) {
			const stroke = this.localCpus.length ? this.localCpus[i] : this.local ?? this.work;
			let held: Mark | undefined, under: Mark | undefined;
			if (!this.loss) for (const wait of this.waiting) {
				if ((wait.hostVisit?.lane ?? 0) !== i) continue;
				if (held) {
					under = wait;
					break;
				}
				held = wait;
			}
			this.feeds[i].seek(this.loss ? undefined : stroke, held, now, under);
		}
	}
	get rejectionTime() {
		return this.reject ? this.reject.at + spillDuration : 0;
	}
}

const blockedOrder = (m: Mark) => !m.slip && m.op === 'drop' && m.stage === 'Blocked' && !!m.request && !!m.order;

/** Keep the order identity on the ticket. A stored copy can arrive late even
 * when the local work met its deadline. Leave the measured receipt intact. */
function orderCaptions(receipt: Receipt): Receipt {
	let marks: Mark[] | undefined;
	let review = receipt.review;
	for (const [i, m] of receipt.marks.entries()) {
		if (m.deliverySummary || !m.order) continue;
		if (!blockedOrder(m) && !(m.op === 'write' && m.stage === 'Stored' && m.slip)) continue;
		const late = m.slip?.lateByMs;
		const text = late && late > 0 ? m.text + ' · ' + amount(late) + ' ms late' : m.text;
		marks ??= receipt.marks.slice();
		marks[i] = { ...m, text, deliverySummary: text };
		if (review?.box === m) review = { ...review, box: marks[i] };
	}
	return marks ? { ...receipt, marks, review } : receipt;
}

/** The floor only plays a completed measurement. Rewinding reconstructs the
 * sampled racks from the same finite log. No gameplay or grading runs here. */
export class Playback {
	readonly pins: readonly number[];
	readonly receipt: Receipt;
	readonly span: number;
	readonly pace: ReplayPace;
	readonly flights: FlightTrace;
	readonly dock?: DockTrace;
	readonly moduleTrace?: ModuleTrace;
	modules?: ModuleFrame;
	readonly passed: boolean;
	readonly stations: StationView[];
	readonly wires: [number, number][];
	readonly bays: ReturnType<typeof localBays>;
	readonly pinsByPad: number[][];
	readonly problem: number;
	readonly resultBox: number;
	readonly pages: boolean;
	/** Reserve the same space while stepping between orders, inputs and results. */
	readonly drawerRows: 1 | 2;
	readonly inspect: number;
	readonly preview?: Mark;
	readonly comparisons: Joint[] = [];
	readonly steps: number[] = [];
	readonly boxes: number[] = [];
	private readonly clientReplies: number[] = [];
	private readonly dispatches: Mark[] = [];
	private readonly byRequest = new Map<NonNullable<Mark['request']>, Mark>();
	/** Most recent input on the lift. The order slip never exposes its future response. */
	dispatched?: Mark;
	box?: Mark;
	/** The client can only display a shipment that has reached it. */
	delivered?: Mark;
	/** Last delivered box still on the lift, cleared by the next dispatch. */
	liftReply?: Mark;
	/** A newer dispatch supersedes the case's previous stop. Show only its request slip. */
	pendingOrder?: Mark;
	currentPair?: Mark;
	chosen?: Mark;
	edit?: Mark;
	/** A comparison can show a real earlier observation. Trace that exact
	 * tray even if another row committed in the same millisecond. */
	resultStep(input?: Mark['input']) {
		if (input?.at !== undefined) {
			const index = this.receipt.marks.findIndex((m) => m.at === input.at && m.order === input.order);
			if (index >= 0) return index;
		}
		return this.resultBox;
	}
	constructor(
		readonly shift: Shift,
		saved: readonly number[],
	) {
		const pins = (this.pins = modulePins(shift.card.sockets, saved));
		const r = (this.receipt = orderCaptions(shift.measure(pins)));
		this.span = Math.max(12, r.duration / 32);
		this.pace = new ReplayPace(r);
		if (shift.card.sockets.some((s) => s.module))
			this.moduleTrace = new ModuleTrace(shift.card, r, pins, this.pace);
		this.passed = r.checks.every(passes);
		const traffic = trafficMarks(r);
		this.wires = connections(r, shift, pins, traffic);
		this.bays = localBays(shift.card, pins);
		this.flights = new FlightTrace(traffic, this.pace);
		this.pinsByPad = shift.card.pads.map((pad, i) =>
			shift.card.sockets.flatMap((s, j) => (s.pad === (pad.settingsFrom ?? i) ? [j] : [])),
		);
		this.stations = shift.card.pads.map(({ kind }, i) => {
			const fitted = r.fitted?.[i];
			const fitting = fitted?.encoder;
			const log = fitted?.activity ?? r.marks;
			// A sampled transfer and the CPU queue are distinct. Keep the
			// shared cable journal intact when a station has additional waits.
			const events = fitted?.admissions?.events;
			const activity = events?.length ? [...log, ...events].sort((a, b) => a.at - b.at) : log;
			const encoder = fitting && new EncoderTrace(fitting, i, activity, r.duration);
			return new StationView(kind, i, this.span, activity, this.pace, encoder, fitted, !!this.bays[i]);
		});
		const gap = r.marks.findIndex((m) => m.slip && !m.slip.complete);
		const late = r.marks.findIndex((m) => m.slip?.late);
		// A refused request or a scheduled outage can be entirely expected.
		// Trace the actual broken delivery, never blame a fault for an over-budget lease.
		const failed = r.checks.find((c) => !passes(c));
		this.problem = failed?.bill
			? -1
			: (failed?.focus ?? (gap >= 0 ? gap : shift.level ? late : r.marks.findIndex(missed)));
		const review = this.passed && r.review ? r.marks.indexOf(r.review.box) : -1;
		this.resultBox =
			!this.passed && shift.card.cargo === 'order' && r.marks[this.problem]?.order ? this.problem : review;
		if (shift.card.cargo === 'assemblies') {
			for (const [index, m] of r.marks.entries()) {
				if (m.comparison) this.comparisons.push(m.comparison);
				// Stop once per pair, at the press verdict or the skipped comparison.
				if (m.pair || (m.comparison && !m.comparison.matches)) this.steps.push(index);
			}
		}
		// A packing verdict can belong to storage or a worker. Conversely, an
		// ID and its status lookups reach the client without a grading slip.
		const client = shift.card.pads.findIndex((p) => p.kind === 'client');
		if (client >= 0 && shift.card.cargo === 'order') {
			const slots = r.fitted?.[client]?.sendSlots;
			const sender = slots ? new SenderTrace(slots, r.marks, client, this.pace) : undefined;
			this.dock = new DockTrace(r.marks, client, sender);
		}
		this.drawerRows = shift.card.cargo === 'order' ? 1 : 2;
		for (const [i, m] of r.marks.entries()) {
			// A blocked submission is inspectable even if it never reached a
			// worker and therefore has no packing slip or client reply.
			if (m.slip || blockedOrder(m)) this.boxes.push(i);
			if (
				(m.order?.wells.length ?? 0) > 3 ||
				(m.request?.order.wells.length ?? 0) > 3 ||
				(m.input?.order.wells.length ?? 0) > 3
			)
				this.drawerRows = 2;
			if (
				m.pad === client &&
				!m.bufferFull &&
				!m.loss &&
				m.order &&
				(m.slip || m.contents === 'receipts') &&
				(m.op === 'reply' || m.op === 'drop')
			)
				this.clientReplies.push(i);
		}
		if (shift.card.cargo === 'order') {
			// A one-way submission can end at a ledger. Keep its input but
			// never send a downstream save or a worker's result back out.
			for (const i of r.stops ?? this.boxes) {
				const m = r.marks[i];
				if (!m.request) continue;
				const offer =
					m.stage === 'Ledger' &&
					m.op === 'write' &&
					m.request.operation === 'Create' &&
					m.order === m.request.order;
				// Some append-only updates carry the original input on the
				// index commit. A worker-only board also has no return leg.
				const update = m.op === 'write' && m.request.operation === 'Update';
				const original = m.slip && (m.from === client || !this.clientReplies.length || update);
				if (m.pad === client || original || offer) this.dispatches.push(m);
			}
			// A platform or broker accepts simultaneous calls. Follow the
			// first admission through redelivery even if a neighbour finishes
			// sooner. The receipt list stays in measured completion order.
			const queueInput = (m: Mark) => m.op === 'wait' && m.inFlight?.at === m.at &&
				m.retryAt === undefined && shift.card.pads[m.pad]?.kind === 'queue';
			if (shift.card.sockets.some((s) => s.patch) || r.marks.some(queueInput)) {
				const arrivals = new Map<Mark['request'], number>();
				for (const m of r.marks) {
					const input = m.stage === 'Incoming' ? m.request : queueInput(m) ? m.inFlight : undefined;
					if (input && !arrivals.has(input)) arrivals.set(input, arrivals.size);
				}
				this.dispatches.sort(
					(a, b) =>
						a.request!.at - b.request!.at ||
						(arrivals.get(a.request) ?? arrivals.size) - (arrivals.get(b.request) ?? arrivals.size),
				);
				let n = 0;
				for (const m of this.dispatches) {
					if (!n || this.dispatches[n - 1].request!.at !== m.request!.at) this.dispatches[n++] = m;
				}
				this.dispatches.length = n;
			} else this.dispatches.sort((a, b) => a.request!.at - b.request!.at);
			this.preview = this.dispatches[0];
			// An interrupted intake can have a refusal but no packing slip.
			if (r.marks.some((m) => m.inFlight))
				for (const m of r.marks) if (m.request) this.byRequest.set(m.request, m);
		} else this.preview = r.marks.find((m) => m.models && m.slip);
		this.pages = r.marks.some((m) => m.slip !== undefined);
		this.inspect =
			review >= 0 ? review : this.pages ? r.marks.findIndex((m) => m.slip?.complete && !m.slip.late) : -1;
	}
	at(now: number) {
		let lo = 0,
			hi = this.receipt.marks.length;
		while (lo < hi) {
			const m = (lo + hi) >>> 1;
			if (this.receipt.marks[m].at <= now) lo = m + 1;
			else hi = m;
		}
		return lo - 1;
	}
	seek(now: number, index = -1) {
		const focus = this.receipt.marks[index];
		this.chosen = focus?.at === now ? focus : undefined;
		if (this.shift.card.cargo === 'order') {
			// Before Run, a blocked request at t=0 is still only a preview.
			let left = 0,
				right = this.dispatches.length;
			while (left < right) {
				const mid = (left + right) >>> 1;
				if (this.dispatches[mid].request!.at <= now) left = mid + 1;
				else right = mid;
			}
			this.dispatched = now === 0 ? this.preview : this.dispatches[left - 1];
			const cursor = this.chosen || now === 0 ? index : this.at(now);
			const found = (this.receipt.stops ?? this.boxes).findLast((i) => i <= cursor);
			this.box = this.chosen?.order
				? this.chosen
				: found === undefined
					? undefined
					: this.receipt.marks[found];
			const last = this.clientReplies.findLast((i) => i <= cursor);
			this.delivered = last === undefined ? undefined : this.receipt.marks[last];
			// The dock follows the latest physical handoff. A selected ledger entry
			// or an intermediate stop can still be open in the cutaway above it.
			const sent = this.dispatched?.request?.at ?? -Infinity;
			this.liftReply = this.delivered && this.delivered.at >= sent ? this.delivered : undefined;
			// A selected worker can be processing an older request, even
			// after another customer has received a complete reply.
			this.pendingOrder = now < this.receipt.duration && this.chosen?.inFlight
				? this.byRequest.get(this.chosen.inFlight)
				: !this.chosen?.order && now < this.receipt.duration && sent > (this.box?.at ?? -Infinity)
					? this.dispatched
					: undefined;
		}
		if (this.comparisons.length) {
			const m = this.chosen ?? this.receipt.marks[this.at(now)];
			this.currentPair = m?.pair || m?.comparison ? m : undefined;
		}
		if (this.preview) {
			const m = this.chosen ?? this.receipt.marks[this.at(now)];
			this.edit = m?.models?.edit ? m : undefined;
		}
		// At the parked start no event has fired yet. A deliberate step to
		// receipt zero must still show a drop or a pickup at exactly 0 ms.
		const previewing = this.shift.card.cargo === 'order' && now === 0 && index < 0;
		const selected =
			this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.resultBox] : undefined);
		this.modules = this.moduleTrace?.at(previewing ? -Infinity : now, selected);
		this.dock?.seek(previewing ? -Infinity : now);
		this.flights.seek(previewing ? -Infinity : now);
		for (const station of this.stations) station.seek(previewing ? -Infinity : now);
	}
}

/** A passing run should explain the constraint that the previous attempt missed. */
export function comparison(current: Receipt, prior?: Receipt) {
	let index = current.checks.findIndex((c) => !passes(c));
	if (index === -1 && prior) {
		index = prior.checks.findIndex((c) => !passes(c));
		if (index === -1) index = current.checks.findIndex((c, i) => c.value !== prior.checks[i]?.value);
	}
	const check = Math.max(0, index);
	const before = prior?.checks[check];
	let wait = -1,
		cost = 0;
	for (const [i, m] of current.marks.entries()) {
		if (m.op !== 'wait' || m.until === undefined) continue;
		const delay = m.queue ? m.queue.pool + m.queue.processor : m.until - m.at;
		if (delay > cost || (delay === cost && m.queue)) {
			wait = i;
			cost = delay;
		}
	}
	const point = current.marks[wait];
	const matched =
		point?.queue && prior?.marks.find((m) => m.key === point.key && m.at === point.at && m.queue);
	const was = matched?.queue;
	const now = point?.queue;
	const delta =
		was && now && (was.pool !== now.pool || was.processor !== now.processor || was.service !== now.service)
			? 'Pallet ' +
				(point.key + 1) +
				' · Pool ' +
				was.pool +
				' → ' +
				now.pool +
				' ms · Disk ' +
				was.processor +
				' → ' +
				now.processor +
				' ms' +
				(was.service !== now.service ? ' · Query ' + was.service + ' → ' + now.service + ' ms' : '')
			: '';
	return { check: current.checks[check], before, wait, delta };
}
