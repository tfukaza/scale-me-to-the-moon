import type { Model } from './experiment';
import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { fifo } from '../game/work-queue';

/** How often the level's meters are read. */
export const computeSampleMs = 100;
/** A reader's reply is on time within this long; previews must be ready by the opening. */
const webDeadline = 300, premiere = 2000;
/** One worker renders a preview in a second and answers a reader in a tenth of one. */
const renderMs = 1000, replyMs = 100;

interface Task extends Delivery {
	readonly kind: 'Film' | 'Web';
	readonly arrived: number;
}
/** Readers arriving `count` at a time, every `every` ms from `from` until `until`. */
interface Wave { readonly from: number; readonly until: number; readonly every: number; readonly count: number }
interface Allocation {
	/** Workers in the pool. */
	readonly total: number;
	/** How many of them take previews first. */
	readonly reserved: number;
	/** Whether a reserved worker with no preview to render answers readers. */
	readonly lends: boolean;
}
type Queue = BrokerQueue<Task>;
const round = { kind: 'round' } as const;
const task = (kind: Task['kind'], id: number, arrived: number): Task =>
	({ id, kind, key: id, eligible: arrived, attempts: 0, state: 'waiting', arrived });

/**
 * One day at the cinema: previews wait for the reserved workers and readers for the rest. A reserved worker
 * with no preview left answers readers if the pool lends idle slots.
 */
class Day {
	readonly films: Queue = new BrokerQueue<Task>({ capacity: Infinity, policy: fifo, ack: 'handoff', deliveries: 1 });
	readonly readers: Queue = new BrokerQueue<Task>({ capacity: Infinity, policy: fifo, ack: 'handoff', deliveries: 1 });
	readonly workers = new WorkerSlots<Task, Queue>();
	offered = 0;
	timely = 0;
	served = 0;
	previews = 0;
	opening = 0;
	atRush: string[] = [];
	firstLate = '';
	firstMissedPreview = 0;

	constructor(readonly name: string, readonly clips: number, readonly waves: readonly Wave[], readonly pool: Allocation,
		/** Whether ticket buyers arrive in a rush on this day. */
		readonly webRush = false) {
		for (let i = 0; i < pool.total; i++)
			this.workers.add('pool', i >= pool.reserved ? [this.readers] : pool.lends ? [this.films, this.readers] : [this.films]);
		for (let film = 1; film <= clips; film++) this.films.admit(task('Film', film, 0));
	}

	/** Everything due at `at`: readers who arrive, work that ends, then free workers taking work. */
	play(at: number, wake: (at: number) => void) {
		for (const wave of this.waves)
			if (at >= wave.from && at < wave.until && (at - wave.from) % wave.every === 0)
				for (let i = 0; i < wave.count; i++) this.readers.admit(task('Web', ++this.offered, at));
		this.workers.finish(at, (job, _slot, queue) => {
			queue.settle(job);
			if (job.kind === 'Film') {
				this.previews++;
				if (at <= premiere) this.opening++;
				return;
			}
			this.served++;
			if (at - job.arrived <= webDeadline) this.timely++;
			else if (!this.firstLate) this.firstLate = 'Reader ' + job.id + ' arrived at ' + job.arrived + ' ms and received a reply at ' + at + ' ms.';
		});
		this.workers.dispatch(at, () => true, job => {
			const ms = job.kind === 'Film' ? renderMs : replyMs;
			wake(at + ms);
			return ms;
		});
	}

	/** What each worker is doing, for the schedule the level shows at the start of the rush. */
	schedule() {
		return this.workers.slots.map((slot, i) => {
			const job = slot.job;
			return job?.kind === 'Film' ? 'Rendering preview ' + job.id + ' until ' + slot.due + ' ms'
				: job ? 'Serving reader ' + job.id
				: i < this.pool.reserved && !this.pool.lends ? 'Idle · reserved for rendering' : 'Idle · available';
		});
	}
}

/** Runs `days` side by side on one clock. `observe` is called after the round of each moment in `moments`. */
function clock(days: readonly Day[], moments: readonly number[], observe: (at: number, day: Day) => void) {
	const engine: Engine<typeof round> = new Engine<typeof round>({
		open: () => undefined,
		close() {},
		handle: at => {
			wakes.begin(at);
			for (const day of days) {
				day.play(at, due => wakes.at(due));
				observe(at, day);
			}
		},
	}, 7143, { intervalMs: computeSampleMs });
	const wakes = new Wakes(at => engine.schedule(at, round));
	wakes.at(0);
	for (const at of moments) wakes.at(at);
	for (const day of days) for (const wave of day.waves) for (let at = wave.from; at < wave.until; at += wave.every) wakes.at(at);
	return engine;
}

export const sharedCompute: Model = settings => {
	const pool: Allocation = { total: Number(settings.pool ?? 3), reserved: Number(settings.slots),
		lends: settings.allocation === 'Lend idle slots' };
	const surgeAt = settings.rush === 'Overlaps rendering' ? 1600 : premiere;
	// Both ticket forecasts contain the same ten advance readers and 25 groups of three buyers.
	const days = [
		new Day('Regular', 2, [{ from: 0, until: 4500, every: 100, count: 1 }], pool),
		new Day('Premiere', 4, [{ from: 0, until: 2000, every: 200, count: 1 }, { from: surgeAt, until: surgeAt + 2500, every: 100, count: 3 }], pool, true),
	];
	const engine = clock(days, [surgeAt, premiere], (at, day) => {
		if (at === surgeAt) day.atRush = day.schedule();
		if (at === premiere && day.opening < day.clips) day.firstMissedPreview = day.opening + 1;
	});
	return {roles: ['Web visitor','Film uploader'], practice: (role, count) => {
		// A quick try on a fresh pool of the same shape: `count` films or readers at once, and nothing else.
		const trial = days.map(day => new Day(day.name, role === 'Film uploader' ? count : 0, [], pool));
		if (role !== 'Film uploader') for (const day of trial) for (let i = 0; i < count; i++) day.readers.admit(task('Web', ++day.offered, 0));
		clock(trial, [], () => {}).advanceTo(premiere + 1);
		return trial.map(day => day.name + ' · ' + (role === 'Film uploader' ? day.opening + '/' + count + ' previews ready' : day.timely + '/' + count + ' timely replies'));
	}, step: time => { engine.advanceTo(time + computeSampleMs); },
		apply() {},
		metrics: () => {
			const [regular, rush] = days;
			const pct = (day: Day) => day.offered ? day.timely * 100 / day.offered : 0;
			return { 'Regular timely web replies (%)': pct(regular), 'Premiere timely web replies (%)': pct(rush),
				'Worker lease (credits)': pool.total, 'Premiere web rush starts (s)': surgeAt / 1000,
				'Regular previews by 2 s': regular.opening, 'Premiere previews by 2 s': rush.opening,
				'Regular web requests offered': regular.offered, 'Premiere web requests offered': rush.offered,
				'Regular web replies delivered': regular.served, 'Premiere web replies delivered': rush.served,
				'Regular late or unfinished web requests': regular.offered - regular.timely,
				'Premiere late or unfinished web requests': rush.offered - rush.timely };
		},
		evidence: () => days.map(day => {
			const pending = day.readers.jobs.find(job => job.state === 'waiting');
			const issue = day.firstMissedPreview ? 'Preview ' + day.firstMissedPreview + ' was unfinished at the 2 s opening.'
				: day.firstLate || (pending && 'Reader ' + pending.id + ' was still waiting at close.') || undefined;
			return { title: day.name + ' worker schedule', issue, columns: ['Observation', 'Result'],
				rows: [
					['At rush start', surgeAt + ' ms'],
					...day.atRush.map((status, i) => ['Worker ' + (i + 1), status]),
					['Previews by opening', day.opening + '/' + day.clips],
					['Readers within 300 ms', day.timely + '/' + day.offered],
					['First late reply', day.firstLate || 'None recorded'],
					['Leased worker credits', String(pool.total)],
				] };
		}).sort((a,b) => Number(!!b.issue) - Number(!!a.issue)),
		visuals: () => days.flatMap(day => [
			{ label: day.name + ' · Workers', tiles: day.workers.slots.map((slot, index) =>
				(index + 1) + ' ' + (slot.job?.kind === 'Film' ? 'Film ' + slot.job.id : !slot.job && index < pool.reserved && !pool.lends ? 'Reserved' : slot.job?.kind ?? 'Idle')),
				detail: day.readers.depth + ' web requests waiting · ' + day.films.depth + ' films waiting' +
					(day.webRush ? ' · Web rush at ' + surgeAt / 1000 + ' s' : '') },
			{ label: day.name + ' · Customers', detail: day.timely + '/' + day.offered + ' web replies within 300 ms · ' +
				day.opening + '/' + day.clips + ' previews by 2 s', status: day.readers.depth > 3 ? 'waiting' : undefined },
		]),
	};
};
