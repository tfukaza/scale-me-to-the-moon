import type { RoofSize } from '../../game/resources/node-program';
import { SearchTrace } from './search-trace';
import { GateTrace } from './gate-trace';
import { UplinkTrace } from './uplink-trace';
import { ProductionTrace } from './production-trace';
import { PairedTrace } from './paired-trace';
import { MigrationTrace, type OwnerWindow } from './migration-trace';
import { AssemblyTrace, type AssemblyWindow } from './assembly-trace';
import { ReadTrace, type ReadWindow } from './read-trace';
import { DispatchTrace, type DispatchWindow } from './dispatch-trace';
import { TableReader } from './table-reader';
import { wirePairs } from './construction';
import { cableKey } from './cable-key';
import { BucketTrace } from './bucket-trace';
import { DiskBankTrace } from './disk-bank';
import { ScheduleTrace } from './schedule-trace';
import { MySQLTrace } from './mysql-trace';
import { LocalFlow, programGallery } from './local-flow';
import { CachePockets } from './cache-pockets';
import { cacheReplay, cacheTrace } from './cache-visit';
import { recordTrace, roofInstallation } from './roof-program';
import { localBays } from './local-bay';
import type { Joint } from '../../game/packet-mark';
import type { Shift } from './catalog';
import { ReplayPace } from './replay-pace';
import { EncoderTrace } from './encoder';
import type { Build, Receipt, Mark, Check, Machine, Fitted, PodState } from './types';
import { deriveCard, emptyBuild, topology, type Topology } from './build-graph';
import { Intake, spillDuration, type IntakeStay } from '../progress';
import { DockTrace } from './dock-trace';
import { FleetTrace } from './fleet-trace';
import { StreamTrace } from './stream-trace';
import { JobTrace, type JobTrack } from './job-trace';
import { JobRoute } from './job-route';
import { AddressTrace } from './address-trace';
import { SenderTrace } from './sender-trace';
import { LogTrace } from './log-trace';
import { BrokerTrace } from './broker-trace';
import type { MotionRate } from '../../factory/lunar-transit';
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
	if (!request || !slip || mark.op !== 'reply' || (slip.complete && !slip.late)) return text;
	let reason = request.operation + ' at ' + timestamp(request.at);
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
// Extra precision matters when rounding would make a miss look like
// equality with an inclusive target. Keep the actual grading untouched.
export function measuredAmount(value: number, target?: number) {
	const text = amount(value);
	if (!Number.isFinite(value) || target === undefined || value === target || text !== amount(target)) return text;
	for (let digits = 3; digits <= 6; digits++) {
		const n = Number(value.toFixed(digits));
		if (Math.sign(n - target) === Math.sign(value - target) && String(n) !== text) return String(n);
	}
	return String(value);
}
export function measure(check: Check, value = check.value) {
	const { unit } = check;
	const text = value === check.target && Number.isFinite(value) ? String(value) : measuredAmount(value, check.target);
	if (!unit || !Number.isFinite(value)) return text;
	if (unit === '$') return '$' + text;
	return text + (unit === '%' ? '%' : ' ' + unit);
}
export const goalText = (check: Check) =>
	check.name + (check.max ? ' ≤ ' : ' ≥ ') + measure(check, check.target);
export function outcome(check: Check) {
	if (!Number.isFinite(check.value)) return goalText(check) + ' · —';
	const relation = passes(check) ? (check.max ? ' ≤ ' : ' ≥ ') : check.max ? ' > ' : ' < ';
	return check.name + ' · ' + measure(check) + relation + measure(check, check.target);
}
const day = 86400000;
const hour = 3600000;
export function timestamp(n: number) {
	if (n < hour) return amount(n) + ' ms';
	const days = Math.floor(n / day), hours = Math.floor(n % day / hour);
	return days ? days + ' d' + (hours ? ' ' + hours + ' h' : '') : hours + ' h';
}
const shape = (m: Mark) => Math.abs(Math.floor(m.stockKey ?? m.key)) % 3;
function connections(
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
		// A placed fiber stands whether or not it carries traffic.
		if (!shift.card.palette && (receipt.fitted?.[from]?.offline || receipt.fitted?.[to]?.offline)) continue;
		connect(from, to);
	}
	for (const [pad, equipment] of (receipt.fitted ?? []).entries()) {
		if (receipt.calendar && equipment.schedule?.kind === 'depot' && equipment.schedule.entries.length) {
			const press = shift.card.pads.findIndex(p => p.kind === 'app');
			if (press >= 0) connect(press, pad);
		}
		const source = equipment.subscribedTo;
		if (source === undefined) continue;
		connect(source, pad);
	}
	// A connected but idle Router still has a physical fiber.
	for (const [index, { jack }] of shift.card.sockets.entries()) {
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
			code: m.stockCode,
			kitPart: m.kitPart,
			cargo: m.cargo,
			version: m.version ?? 1,
			// A delete writes to SQL, but the fork starts with an empty
			// tray. Both the floor and its hit target use this direction.
			write: (m.op === 'write' && !m.withdrawal) || m.cacheChange?.action === 'pass',
			limit: 0,
		},
		stage: m.readMiss ? 'miss' : 'service',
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
	pockets?: CachePockets;
	dispatchAt?: number;
	bank?: { start: number; period: number };
}
export class StationView {
	readonly intake = new Intake();
	readonly line: QueueLine;
	readonly gate?: GateTrace;
	readonly broker?: BrokerTrace;
	readonly log?: LogTrace;
	readonly worker?: WorkerTrace;
	private readonly sources?: Fitted['sources'];

	get helping() {
		if (!this.worker || !this.sources || this.sources.length < 2) return false;
		for (const ticket of this.worker.slots)
			if (ticket?.lane !== undefined && ticket.lane !== this.sources[0]) return true;
		return false;
	}

	readonly bucket?: BucketTrace;
	readonly diskBank?: DiskBankTrace;
	readonly schedule?: ScheduleTrace;
	private readonly controller?: readonly PodState[];
	private position = -1;
	private readonly rack?: Fitted['host'];
	private placement = -1;
	reservation?: NonNullable<Fitted['host']>['placements'][number];
	pods?: PodState;
	readonly mysql?: MySQLTrace;
	readonly reader?: TableReader;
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
	/** The open file shows one addressed row. Its replacement is still
	 * on the lift during a write, even when the caller already knows it. */
	localRow?: Item;
	localProgress = -1;
	readonly localCpus: (Stroke | undefined)[] = [];
	readonly laneProgress: number[] = [];
	readonly feeds: LocalFlow[] = [];
	batchPhase?: number;
	reject?: Mark;
	/** Command and status alarms can coincide with a real rejected tray. */
	alarm?: Mark;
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
	private lastPockets?: CachePockets;
	get pockets() {
		return this.cachePose?.pockets ?? this.lastPockets;
	}
	constructor(
		readonly kind: Machine,
		readonly indexOnDeck: number,
		readonly span: number,
		marks: readonly Mark[],
		private readonly pace?: ReplayPace,
		readonly encoder?: EncoderTrace,
		fitted?: Fitted,
		localBay = false,
		program?: Receipt['program'],
		readonly search?: SearchTrace,
		parts?: Map<Mark, number>,
	) {
		this.sources = fitted?.sources;
		this.localCpus.length = this.laneProgress.length = fitted?.localCpus ?? 0;
		if (localBay && pace) {
			const gallery = program && !this.localCpus.length ? programGallery(program, indexOnDeck, marks) : undefined;
			for (let i = 0; i < Math.max(1, this.localCpus.length); i++) this.feeds.push(new LocalFlow(pace, pace.passes, gallery));
		}
		if (fitted?.bucketSources && pace) this.bucket = new BucketTrace(indexOnDeck, marks, pace, fitted.bucketSources);
		if (fitted?.diskBank) this.diskBank = new DiskBankTrace(fitted.diskBank);
		this.controller = fitted?.controller;
		this.rack = fitted?.host;
		this.reservation = this.rack?.placements[0]?.at === 0 ? this.rack.placements[0] : undefined;
		if (fitted && pace) this.schedule = ScheduleTrace.from(fitted, marks, pace);
		if (kind === 'store' && pace && marks.some(m => m.pad === indexOnDeck && m.stock))
			this.mysql = new MySQLTrace(indexOnDeck, marks, pace);
		const table = program?.table;
		if (program?.recordPad === indexOnDeck)
			this.reader = new TableReader(indexOnDeck, marks, false, true);
		else if (table?.indexPad === indexOnDeck)
			this.reader = new TableReader(indexOnDeck, marks, table.indexKeys[table.index] !== undefined);
		this.initialShelf = fitted?.initialShelf ?? [];
		if (kind === 'app') this.localRow = this.initialShelf[0];
		this.drives.length = fitted?.diskLanes ?? 0;
		this.drives.fill(undefined);
		this.shelf.push(...this.initialShelf);
		if (kind === 'queue') {
			if (fitted?.retainedLog || marks.some((m) => m.pad === indexOnDeck && m.log?.action === 'append'))
				this.log = new LogTrace(marks, indexOnDeck, parts);
			else this.broker = new BrokerTrace(indexOnDeck, marks, fitted);
		}
		this.line = this.broker?.lines[0] ?? new QueueLine();
		if ((kind === 'worker' || fitted?.host) && !encoder) {
			const trace = new WorkerTrace(indexOnDeck, marks, pace);
			if (trace.measured) this.worker = trace;
		}
		this.pickup = this.worker?.pickup ?? [];
		let lastPockets: CachePockets | undefined;
		let previousWrite: Stroke | undefined;
		let dispatched = 0;
		for (const receipt of marks) {
			if (receipt.pad !== indexOnDeck || receipt.cutFrom !== undefined || receipt.cutAt !== undefined) continue;
			const m = receipt;
			if (m.gate && !this.gate) this.gate = new GateTrace(indexOnDeck, marks);
			// A measured service always occupies its real interval. Brief
			// acknowledgement strokes should finish before the next handoff.
			const dwell = kind === 'cache' && m.purge ? 720 : 400;
			// Fills and invalidations are journalled at commit. Both operate
			// during the preceding reservation and finish at publication.
			const fill = kind === 'cache' && (m.op === 'copy' && !m.purge || m.cacheChange?.action === 'purge')
				? m.cacheWork : undefined;
			const until = fill?.end ??
				m.until ?? (pace && m.op !== 'wait' ? pace.simulatedAt(pace.screenAt(m.at) + dwell) : m.at + span);
			const stroke: Stroke = {
				mark: m,
				until,
				tray: crate(m, until - m.at),
				item: { key: m.stockKey ?? shape(m), version: m.version ?? 1, kitPart: m.kitPart, cargo: m.cargo },
			};
			if (kind === 'cache' && m.cacheChange && m.cacheChange.capacity <= 2 && m.shelf) {
				stroke.pockets = lastPockets = new CachePockets(m, lastPockets);
				stroke.removed = lastPockets.removed;
			}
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
			if (kind === 'app' && !m.loss && !m.notice && (!this.controller || m.waitingFor || m.request) &&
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
	seek(now: number, railRate: MotionRate = this.pace ?? 1) {
		this.encoder?.seek(now);
		this.bucket?.seek(now);
		this.diskBank?.seek(now);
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
		this.reader?.seek(now);
		this.worker?.seek(now);
		this.gate?.seek(now);
		this.search?.seek(now);
		this.broker?.seek(now, railRate);
		this.log?.seek(now);
		if (now < this.time) {
			this.fillIndex = this.index = this.shelf.length = 0;
			this.lastPockets = undefined;
			this.drives.fill(undefined);
			this.shelf.push(...this.initialShelf);
			if (this.kind === 'app') this.localRow = this.initialShelf[0];
			this.local = this.work = this.reject = this.alarm = this.last = this.loss = undefined;
			this.localCpus.fill(undefined);
		}
		this.time = now;
		while (this.index < this.strokes.length && this.strokes[this.index].mark.at <= now) {
			const s = this.strokes[this.index++],
				m = s.mark;
			if (m.notice) {
				if (m.op === 'drop') this.alarm = m;
				continue;
			}
			this.last = m;
			if (this.kind === 'app') {
				if (m.wipe) this.localRow = undefined;
				else if (m.localWorkKind === 'sqlite') this.localRow = m.shelf?.find(row => row.key === m.stockKey);
				else if (m.completesService && m.op === 'write' && m.stockKey !== undefined) this.localRow = s.item;
			}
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
				// The customer can still be owed an order at close. Without a
				// delivery to the dock, there is no second carton to spill.
				const owed = this.kind === 'client' && m.stage === 'Held' && m.from === undefined;
				if (!owed && !m.loss && !this.worker?.reports(m) && !(this.search && m.log?.action === 'skip')) this.reject = m;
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
				if (!this.reader && (this.kind === 'store' || this.kind === 'replica' || this.kind === 'cache')) {
					if (s.pockets) this.lastPockets = s.pockets;
					if (m.purge && !s.pockets) {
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
						(m.op === 'copy' || m.op === 'write' || (m.op === 'read' && !m.readMiss && (this.kind !== 'cache' || m.version)))
					)
						this.stock(s);
				}
			}
		}
		if (this.loss && (this.loss.until ?? Infinity) <= now) this.loss = undefined;
		if (this.reject && this.reject.at + this.span <= now) this.reject = undefined;
		if (this.alarm && this.alarm.at + this.span <= now) this.alarm = undefined;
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
				const scale = mark.until === undefined && !mark.cacheWork ? this.pace : undefined;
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
			const gallery = this.feeds[i].gallery;
			let held: Mark | undefined, under: Mark | undefined;
			if (!this.loss) for (const wait of this.waiting) {
				if ((wait.hostVisit?.lane ?? 0) !== i) continue;
				if (gallery && !gallery.waiting.has(wait)) continue;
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

function beforeDispatch(stop: Mark | undefined, index: number | undefined, sent: number, departure?: number) {
	const at = stop?.at ?? -Infinity;
	return at < sent || (at === sent && departure !== undefined && index !== undefined && index < departure);
}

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
	readonly card: Shift['card'];
	readonly pins: readonly number[];
	readonly receipt: Receipt;
	readonly span: number;
	readonly pace: ReplayPace;
	readonly fleet?: FleetTrace;
	private readonly traffic?: FlightTrace;
	readonly payloads: ReadonlyMap<Mark, number>;
	get flights() { return this.fleet?.active.flights ?? this.traffic!; }
	readonly dock?: DockTrace;
	readonly addresses?: AddressTrace;
	readonly jobs?: JobTrace;
	readonly streams?: StreamTrace;
	jobFocus?: JobTrack;
	jobMark?: Mark;
	jobOnDock?: JobTrack;
	jobRoute?: JobRoute;

	focusJob(now: number, index: number, tracked?: JobTrack) {
		if (tracked || !this.jobs) return tracked;
		const choice = this.receipt.marks[index];
		const result = this.receipt.marks[this.passed ? this.resultBox : this.problem];
		return this.jobs.owner(choice?.at === now ? choice : now >= this.receipt.duration ? result : undefined);
	}

	/** Explain a wait with the parcel actually on the reserved socket.
	 * Another slot on that GPU may already be idle or serving a different queue. */
	waitingBehind(now: number) {
		const ticket = this.streams?.tracked;
		const queue = ticket?.queue, service = ticket?.service;
		if (!queue || now < queue.at || now >= (queue.until ?? queue.at) || service?.workerSlot === undefined) return;
		const working = this.stations[service.pad].worker?.slots[service.workerSlot];
		return this.streams?.get(working?.key);
	}

	crewReply(now: number, focus: JobTrack | undefined) {
		if (this.fleet) return this.fleet.active.reply;
		if (this.streams) return this.streams.reply;
		return focus ? focus.at(now)?.reply : this.liftReply;
	}
	/** Index the measured operations of a fixed application when its
	 * inspector opens. Each example seeks to its own receipt. Repeated
	 * calls to a peer share a button, never a synthetic request. */
	applicationSteps(pad: number) {
		const steps: { index: number; label: string }[] = [];
		const seen = new Set<string>();
		const pads = this.shift.card.pads;
		const verbs = { read: 'Read', write: 'Write', copy: 'Copy', wait: 'Queue',
			work: 'Process', reply: 'Reply', drop: 'Drop', off: 'Offline' };
		for (const [index, mark] of this.receipt.marks.entries()) {
			if (mark.notice || (mark.pad !== pad && mark.from !== pad)) continue;
			const outgoing = mark.pad !== pad;
			const peer = outgoing ? mark.pad : mark.from;
			const remote = peer !== undefined && peer !== pad && pads[peer];
			const verb = outgoing && mark.op === 'work' ? 'Call' : mark.stage ?? verbs[mark.op];
			const id = verb + '/' + (outgoing ? 'to' : 'from') + '/' + peer;
			if (seen.has(id)) continue;
			seen.add(id);
			const label = !remote ? verb : outgoing ? verb + ' → ' + remote.name : remote.name + ' → ' + verb;
			steps.push({ index, label });
		}
		return steps;
	}
	readonly passed: boolean;
	readonly stations: StationView[];
	readonly wires: [number, number][];
	readonly bays: ReturnType<typeof localBays>;
	readonly pinsByPad: number[][];
	readonly problem: number;
	readonly resultBox: number;
	readonly production?: ProductionTrace;
	readonly pair?: PairedTrace;
	readonly migration?: MigrationTrace;
	readonly assembly?: AssemblyTrace;
	readonly reads?: ReadTrace;
	readonly dispatch?: DispatchTrace;
	readonly uplink?: UplinkTrace;
	readonly replayContact?: OwnerWindow | AssemblyWindow | ReadWindow | DispatchWindow | ReturnType<typeof cacheReplay> | ReturnType<UplinkTrace['watch']> | ReturnType<PairedTrace['watch']>;
	readonly pages: boolean;
	/** Reserve the same space while stepping between orders, inputs and results. */
	readonly drawerRows: 1 | 2;
	readonly inspect: number;
	private readonly opening?: Mark;
	get preview() { return this.fleet?.active.preview ?? this.opening; }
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
	roofFocus(now: number) {
		return this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.resultBox] : undefined);
	}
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
	/** The shift this run measured. On a palette card its `card` is the
	 * fixed-shape card the build stands for (derived pads, links, sockets). */
	readonly shift: Shift;
	/** The compiled goal this run belongs to, whatever was built on it. */
	readonly source: Shift;
	/** The construction a palette card was measured with. */
	readonly build?: Build;
	/** Request-path roles and per-building and per-cable status of `build`. */
	readonly topology?: Topology;
	constructor(
		base: Shift,
		saved: readonly number[],
		readonly roofSize?: RoofSize,
		build?: Build,
	) {
		// A palette card always stands on a construction: the given one, else its start.
		const built = base.card.palette ? build ?? base.card.startBuild ?? emptyBuild() : undefined;
		const measureBuild = base.measureBuild;
		const shift: Shift = built && measureBuild ? {
			...base, card: deriveCard(base.card, built),
			measure: (pins, seed, size) => measureBuild(built, pins, seed, size),
		} : base;
		this.shift = shift;
		this.source = base;
		this.build = built;
		this.topology = built && topology(this.shift.card, built);
		this.card = roofInstallation(shift.card, roofSize);
		const pins = (this.pins = saved);
		const r = (this.receipt = orderCaptions(shift.measure(pins, undefined, roofSize)));
		this.span = Math.max(12, r.duration / 32);
		this.pace = new ReplayPace(r);
		if (r.streams?.length) this.streams = new StreamTrace(r.streams, r.duration, this.pace);
		if (r.jobs) this.jobs = new JobTrace(r.jobs);
		this.passed = r.checks.every(passes);
		const traffic = trafficMarks(r);
		const returnedParts = new Map<Mark, number>();
		this.payloads = returnedParts;
		this.wires = connections(r, shift, pins, traffic);
		this.bays = localBays(shift.card, pins);
		if (r.calendar) this.fleet = new FleetTrace(r.calendar, r.marks, shift.card.pads, this.pace);
		this.pinsByPad = shift.card.pads.map((pad, i) =>
			shift.card.sockets.flatMap((s, j) => (!s.programCell && s.pad === (pad.settingsFrom ?? i) ? [j] : [])),
		);
		this.stations = shift.card.pads.map(({ kind, type }, i) => {
			const fitted = r.fitted?.[i];
			const fitting = fitted?.encoder;
			// A forecast owns its event log. Do not replay a refused
			// package from another plan on the current crew's dock.
			const log = this.fleet ? [] : fitted?.activity ?? r.marks;
			// A sampled transfer and the CPU queue are distinct. Keep the
			// shared cable journal intact when a station has additional waits.
			const events = fitted?.admissions?.events;
			const activity = events?.length ? [...log, ...events].sort((a, b) => a.at - b.at) : log;
			const encoder = fitting && new EncoderTrace(fitting, i, activity, r.duration,
				type === 'ffmpeg' ? traffic : undefined);
			const search = type === 'elasticsearch' ? new SearchTrace(i, traffic, returnedParts) : undefined;
			return new StationView(kind, i, this.span, activity, this.pace, encoder, fitted, !!this.bays[i], r.program, search, returnedParts);
		});
		// The journal owns the crossing. The sending station identifies
		// the actual part on an otherwise unlabelled return.
		if (!this.fleet) this.traffic = new FlightTrace(this.streams?.traffic(traffic) ?? traffic, this.pace, Infinity, returnedParts);
		if (r.addresses) this.addresses = new AddressTrace(r.addresses, this.pace, this.flights);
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
		this.addresses?.setExample(r.marks[this.passed ? this.resultBox : this.problem]?.lookup);
		const route = r.program?.hosts[0]?.traces;
		if (r.dispatch) {
			const line = this.dispatch = new DispatchTrace(r.dispatch, r, this.passed ? undefined : r.marks[this.problem]);
			if (line.issue) this.replayContact = line.watch(line.issue);
		}
		if (r.reads?.visits.length) {
			const reads = this.reads = new ReadTrace(r.reads, r, this.passed ? undefined : r.marks[this.problem], shift.card.pads);
			if (reads.issue && (!reads.mixed || r.assembly?.visits.length)) this.replayContact = reads.watch(reads.issue);
		}
		if (r.assembly?.visits.length) {
			const line = this.assembly = new AssemblyTrace(r.assembly, r);
			const incident = !this.passed && line.owner(r.marks[this.problem]);
			if (incident) this.replayContact = line.watch(incident, true);
		}
		if (r.ownership) {
			const incident = this.passed ? undefined : r.marks[this.problem];
			this.migration = new MigrationTrace(r.ownership, r);
			if (incident) this.replayContact = this.migration.watch(incident);
		}
		if (route && r.program?.pair) {
			this.pair = new PairedTrace(r.program.pair, route, r);
			if (!this.passed && this.problem >= 0) this.replayContact = this.pair.watch(r.marks[this.problem]);
		}
		if (route && r.program?.options?.broker) {
			const run = this.production = new ProductionTrace(route, r, shift.card.pads);
			const incident = r.marks[this.problem], job = run.owner(incident);
			if (job && !this.passed) this.replayContact = run.watch(job, incident, this.pace);
		}
		if (route?.[0]?.cache && this.problem >= 0 && !this.passed)
			this.replayContact = cacheReplay(route, r.marks[this.problem], this.pace);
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
		if (!this.fleet && client >= 0 && shift.card.cargo === 'order') {
			const slots = r.fitted?.[client]?.sendSlots;
			const sender = slots ? new SenderTrace(slots, r.marks, client, this.pace) : undefined;
			this.dock = new DockTrace(r.marks, client, sender);
			if (slots && r.program) {
				const line = new UplinkTrace(r.program, r, slots, this.pace);
				if (line.trips.length) this.uplink = line;
				const lost = line.owner(r.marks[this.problem]);
				if (lost && !this.passed) this.replayContact = line.watch(lost);
			}
		}
		this.drawerRows = shift.card.cargo === 'order' ? 1 : 2;
		for (const [i, m] of r.marks.entries()) {
			// A blocked submission is inspectable even if it never reached a
			// worker and therefore has no packing slip or client reply.
			if (m.slip || blockedOrder(m)) this.boxes.push(i);
			if (!m.request?.rendition && (
				(m.order?.wells.length ?? 0) > 3 ||
				(m.request?.order.wells.length ?? 0) > 3 ||
				(m.input?.order.wells.length ?? 0) > 3
			))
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
			// Follow measured dispatches even when a later stop is upstream
			// of the client. Only the input tray is visible until that stop.
			const departures = this.dock?.departures;
			if (departures) for (const [request, { sequence }] of departures)
				this.dispatches.push({ ...r.marks[sequence], order: request.order });
			// A one-way submission can end at a ledger. Keep its input but
			// never send a downstream save or a worker's result back out.
			for (const i of r.stops ?? this.boxes) {
				const m = r.marks[i];
				if (!m.request || departures?.has(m.request)) continue;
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
			if (r.installedPrograms || r.marks.some(queueInput)) {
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
			this.opening = this.dispatches[0];
			// An interrupted intake can have a refusal but no packing slip.
			if (r.marks.some((m) => m.inFlight))
				for (const m of r.marks) if (m.request) this.byRequest.set(m.request, m);
		} else this.opening = r.marks.find((m) => m.models && m.slip);
		this.pages = r.marks.some((m) => m.slip !== undefined);
		this.inspect =
			review >= 0 ? review : this.pages ? r.marks.findIndex((m) => m.slip?.complete && !m.slip.late) : -1;
	}
	/** The input tray is a projection with no future contents. Only an
	 * explicit inspection jumps forward to the measured outcome. */
	orderStop(input?: Mark) {
		if (!input) return this.boxes[0];
		const trip = input.request && this.dock?.departures.get(input.request);
		return trip?.stop ?? this.receipt.marks.indexOf(input);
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
	seek(now: number, index = -1, tracked?: JobTrack, streamKey?: number, forecast = 0, jobNote?: Mark) {
		const focus = this.receipt.marks[index];
		this.chosen = focus?.at === now ? focus : undefined;
		if (this.chosen?.lookup) this.addresses?.follow(this.chosen.lookup);
		if (this.fleet) {
			this.fleet.seek(now, forecast);
			this.box = this.fleet.active.reply;
			this.dispatched = now === 0 ? this.fleet.active.preview : undefined;
		} else if (this.shift.card.cargo === 'order') {
			// Before Run, a blocked request at t=0 is still only a preview.
			let left = 0,
				right = this.dispatches.length;
			while (left < right) {
				const mid = (left + right) >>> 1;
				if (this.dispatches[mid].request!.at <= now) left = mid + 1;
				else right = mid;
			}
			const cursor = this.chosen || now === 0 ? index : this.at(now);
			// Stepping one stop at a time can split a simultaneous burst.
			// A later call in that millisecond has not left the dock yet.
			if (this.chosen && this.dock?.departures.size) {
				const selected = this.chosen.request;
				const dispatch = selected && this.dock.departures.get(selected)?.sequence === index;
				while (left > 0) {
					const request = this.dispatches[left - 1].request!;
					if (request.at !== now) break;
					if (dispatch ? request === selected : (this.dock.departures.get(request)?.sequence ?? -1) <= cursor) break;
					left--;
				}
			}
			this.dispatched = now === 0 && !(this.chosen && this.dock?.departures.size)
				? this.preview
				: this.dispatches[left - 1];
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
			const request = this.dispatched?.request;
			const sent = request?.at ?? -Infinity;
			const dispatchIndex = request && this.dock?.departures.get(request)?.sequence;
			this.liftReply = beforeDispatch(this.delivered, last, sent, dispatchIndex) ? undefined : this.delivered;
			// A selected worker can be processing an older request, even
			// after another customer has received a complete reply.
			this.pendingOrder = now < this.receipt.duration && this.chosen?.inFlight
				? this.byRequest.get(this.chosen.inFlight)
				: !this.chosen?.order && now < this.receipt.duration && beforeDispatch(this.box, found, sent, dispatchIndex)
					? this.dispatched
					: undefined;
			// Pack can be assembling a different order from the last reply.
			// Inspect its original ticket, keeping the actual dock and any
			// explicitly selected delivery on their own handoff.
			const traces = this.receipt.program?.hosts[0]?.traces;
			if (!this.chosen && traces?.[0]?.cache) {
				const active = cacheTrace(traces, now);
				if (active && now < (active.outcome?.at ?? active.end)) this.pendingOrder = active.cache?.input;
			}
			if (!this.chosen && traces?.[0]?.records) {
				const active = recordTrace(traces, now);
				if (active && now < (active.outcome?.at ?? active.end)) this.pendingOrder = active.records?.input;
			}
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
		let selected = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.resultBox] : undefined);
		if (this.uplink) {
			const stop = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.uplink.seek(now, previewing, stop);
			const { current, result, pinned, missing } = this.uplink;
			const issued = current && !previewing && now >= current.request.at;
			if (this.dock?.sender) this.dock.sender.following = issued && (stop || pinned) ? current.request : undefined;
			if (pinned || missing) selected = issued ? current.result : undefined;
			if (current || missing) {
				this.pendingOrder = issued && !result ? current.result : undefined;
				this.box = result;
			}
		}
		if (this.dispatch) {
			const line = this.dispatch;
			line.seek(now, this.chosen ?? (now >= this.receipt.duration
				? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined));
			if (line.current) {
				this.box = this.liftReply = line.reply;
				this.dispatched = line.outbound;
				this.pendingOrder = line.reply ? undefined : line.outbound;
			}
		}
		if (this.reads) {
			const line = this.reads;
			const stop = this.chosen ?? (now >= this.receipt.duration && !line.pinned
				? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			line.seek(now, stop);
			if (line.pinned) {
				const m = line.selected;
				this.box = m && m.at <= now ? m : undefined;
				this.pendingOrder = m && now < m.at ? m : undefined;
			}
		}
		if (this.assembly) {
			const stop = this.chosen ?? (now >= this.receipt.duration && !this.assembly.pinned
				? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.assembly.seek(now, stop, !!this.reads?.pinned);
			if (this.assembly.inspecting) {
				const kit = this.assembly.current;
				this.pendingOrder = now >= kit.queued.at && now < kit.outcome.at ? kit.outcome : undefined;
				this.box = this.assembly.resultIndex !== undefined ? kit.outcome : undefined;
			}
		}
		if (this.migration) {
			const stop = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.migration.seek(now, stop);
			const order = this.migration.current?.mark ?? this.migration.sample?.mark;
			this.pendingOrder = order && now >= (order.request?.at ?? 0) && now < order.at ? order : undefined;
			this.box = order && now >= order.at ? order : undefined;
		}
		if (this.pair) {
			const focus = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.pair.seek(now, focus);
			const order = this.pair.current?.outcome;
			if (order) {
				this.pendingOrder = now < order.at ? order : undefined;
				if (!this.pendingOrder) this.box = order;
			}
		}
		if (this.production) {
			const stop = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.production.seek(now, stop);
			const { current, result } = this.production;
			if (current) {
				// Pending inspections show only the input side of the actual order.
				this.pendingOrder = result ? undefined : current.final;
				if (result) this.box = result;
			}
		}
		if (this.streams) {
			const stop = this.chosen ?? (now >= this.receipt.duration ? this.receipt.marks[this.passed ? this.resultBox : this.problem] : undefined);
			this.streams.seek(now, streamKey ?? stop?.key, this.dispatched);
			if (this.streams.reply) {
				this.box = this.streams.reply;
				this.pendingOrder = undefined;
			}
		}
		if (this.jobs) {
			// A selected crash or commit can coincide with a completely
			// unrelated receipt. Keep the crew's last observation in view.
			this.jobFocus = this.focusJob(now, index, tracked);
			// At a simultaneous pickup the strip and press must choose the
			// same check, even if the other slot has a lower index.
			this.jobMark = this.jobFocus?.at(now, jobNote ?? this.chosen)?.work?.mark;
			if (tracked !== this.jobRoute?.track) this.jobRoute = tracked && new JobRoute(tracked, this.jobs);
			this.jobRoute?.flight.seek(now);
			this.jobOnDock = this.jobFocus ?? this.jobs.owner(this.liftReply) ?? this.jobs.owner(this.dispatched)
				?? this.jobs.owner(this.delivered) ?? this.jobs.tracks[0];
			this.jobFocus?.dock.seek(previewing ? -Infinity : now);
		}
		this.dock?.seek(previewing ? -Infinity : now, this.chosen ? index : undefined);
		this.traffic?.seek(previewing ? -Infinity : now);
		const followed = this.assembly?.inspecting ? this.assembly.current.request :
			((this.chosen || this.production?.following) && this.production?.current?.trace.submission);
		for (const station of this.stations) {
			if (station.worker) station.worker.following = followed;
			station.seek(previewing ? -Infinity : now, this.jobRoute?.scale ?? this.pace);
		}
		this.addresses?.seek(previewing ? -Infinity : now, this.stations);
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
