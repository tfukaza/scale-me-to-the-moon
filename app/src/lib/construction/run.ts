import { insertKey } from './identity';
import { Engine } from '../game/engine/engine';
import { RowStore } from '../game/resources/rows';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { Reservations } from '../game/resources/reservations';
import { fifo } from '../game/work-queue';
import {
	validate,
	parts,
	type ConstructionScenario,
	type Offer,
	type ProcessingGraph,
	type RecordSchema,
	type Lane,
} from './kit';

interface Job extends Delivery, Offer {}
type Event =
	| { offer: Offer }
	| { target: number }
	| { latency: number; missing: number; correct: boolean; detail: string }
	| { dispatch: true };
type Stored = { key: string; target: number; id: number };
const store = () =>
	new RowStore<Stored>({ id: 'key', group: 'target', order: [{ field: 'id', descending: true }], buckets: 1 });
const top = (table: ReturnType<typeof store>, target: number, limit: number) =>
	table
		.read({ field: 'target', value: target, order: [{ field: 'id', descending: true }], limit })
		.found.map((r) => r.id);
export class ConstructionRun {
	readonly engine: Engine<Event>;
	private readonly queue: BrokerQueue<Job>;
	private readonly workers = new WorkerSlots<Job, BrokerQueue<Job>>();
	private readonly database = new Reservations<number>();
	private readonly source = store();
	private readonly output = store();
	private readonly log: { at: number; text: string; lane: Lane; slot: number }[] = [];
	private readonly totals = {
		writes: 0,
		attempts: 0,
		duplicates: 0,
		quarantined: 0,
		lookups: 0,
		missing: 0,
		visits: 0,
		timely: 0,
		delay: 0,
		longest: 0,
		peak: 0,
		lost: 0,
	};
	private readonly confirmed = new Set<number>();
	private readonly effects = new Map<number, number>();
	private readonly history: RecordSchema[] = [];
	private readonly reverse = new Map<number, number[]>();
	private serial = 0;
	private note(at: number, text: string, lane: Lane, slot = -1) {
		if (this.log.length >= 4096) return;
		this.log.push({ at, text, lane, slot });
	}
	constructor(
		readonly s: ConstructionScenario,
		readonly g: ProcessingGraph,
		seed = 7143,
	) {
		const issue = validate(g, s);
		if (issue) throw Error(issue);
		this.queue = new BrokerQueue<Job>({ capacity: 1024, policy: fifo, ack: 'commit', deliveries: g.tries ?? 3 });
		this.engine = new Engine<Event>(
			{ open: () => {}, close: () => {}, handle: (at, e) => this.handle(at, e) },
			seed,
			{ durationMs: s.duration },
		);
		this.workers.add('worker', [this.queue], s.workers ?? 1);
		s.links.forEach((targets, group) => {
			for (const target of targets) {
				const groups = this.reverse.get(target) ?? [];
				groups.push(group);
				this.reverse.set(target, groups);
			}
			// Warm historical projections through exactly the installed modules.
			this.publish({ row: { group, id: group + 1, value: 0, target: -1, valid: true }, at: 0 }, true);
		});
		for (const offer of s.records) this.engine.schedule(offer.at, { offer });
		for (const visit of s.visits) this.engine.schedule(visit.at, { target: visit.target });
	}
	private publish(offer: Offer, warm = false) {
		const { row, at } = offer;
		this.history.push(row);
		this.source.seed({ key: String(row.id), target: row.group, id: row.id });
		let targets = [row.target];
		for (let i = 0; i < 4; i = this.g.routes?.publish?.[i] ?? i + 1) {
			const op = this.g.publish[i];
			if (!op) continue;
			const links = this.s.links[row.group] ?? [];
			if (op === 'small' && links.length > (this.g.maxGroup ?? 32)) targets = [];
			if (op === 'expand' && targets.length) targets = links;
			if (!warm)
				this.note(
					at,
					'#' + row.id + ' · group ' + row.group + ' · ' + parts[op].label + ' → ' + targets.length,
					'publish',
					i,
				);
			if (op === 'send')
				for (const target of targets) {
					const item = { ...offer, row: { ...row, target } };
					if (warm)
						this.commit(
							{ ...item, id: 0, attempts: 1, state: 'working', kind: 'job', key: target, eligible: 0 },
							0,
							true,
						);
					else this.admit(item);
				}
		}
	}
	private admit(offer: Offer) {
		const job: Job = {
			...offer,
			id: ++this.serial,
			attempts: 0,
			state: 'waiting',
			kind: 'job',
			key: offer.row.target,
			eligible: offer.at + 4,
		};
		if (!this.queue.admit(job)) {
			this.totals.lost++;
			return;
		}
		this.totals.peak = Math.max(this.totals.peak, this.queue.depth);
		this.engine.schedule(job.eligible, { dispatch: true });
	}
	private commit(job: Job, at: number, warm = false) {
		const { row: r, attempts } = job;
		let ack = false,
			failed = false;
		for (let i = 0; i < 4; i = this.g.routes?.consume?.[i] ?? i + 1) {
			const op = this.g.consume[i];
			if (!op) continue;
			const note = (text: string) => {
				if (!warm) this.note(at, '#' + r.id + ' → ' + r.target + ' · try ' + attempts + ' · ' + text, 'consume', i);
			};
			if (op === 'valid') {
				if (!r.valid) {
					failed = true;
					note('Malformed');
					break;
				}
				note('Valid');
				continue;
			}
			if (op === 'ack') {
				ack = true;
				note('Acknowledged');
				continue;
			}
			if (job.offlineUntil && at < job.offlineUntil) {
				failed = true;
				note('Shard offline');
				break;
			}
			if (attempts === 1 && job.fault === 'before') {
				failed = true;
				note('Crash before insert');
				break;
			}
			const mode = op === 'group' || op === 'pair' || op === 'once' ? op : 'append';
			if (mode === 'append') this.serial++;
			const key = insertKey(mode, r.id, r.group, r.target, this.serial);
			if (!this.output.insertIfAbsent({ key, id: r.id, target: r.target })) {
				if (!warm) {
					const t = this.totals;
					t.writes++;
					t.delay = Math.max(t.delay, at - job.at);
					const n = this.effects.get(r.id) ?? 0;
					this.effects.set(r.id, n + 1);
					if (!this.s.visits.length && n) t.duplicates++;
					note('Inserted ' + r.value + ' · ' + key);
				}
			} else note('Key ' + key + ' already saved');
			if (!ack && attempts === 1 && job.fault === 'after') {
				failed = true;
				note('Lost acknowledgement');
				break;
			}
		}
		if (warm) return;
		if (ack) {
			this.queue.settle(job);
			this.confirmed.add(r.id);
			if (failed) this.note(at, '#' + r.id + ' · already confirmed, no retry', 'consume');
		} else {
			const next = at + (this.g.retry ?? 1000);
			const result = this.queue.fail(job, next);
			this.note(at, '#' + r.id + ' · ' + result, 'consume');
			if (result === 'retry') this.engine.schedule(next, { dispatch: true });
			else if (result === 'dead' && !r.valid) this.totals.quarantined++;
			else this.totals.lost++;
		}
	}
	private query(target: number, at: number) {
		let groups: number[] = [],
			lookups = 0;
		const found: number[] = [];
		for (let i = 0; i < 4; i = this.g.routes?.query?.[i] ?? i + 1) {
			const op = this.g.query[i];
			if (!op) continue;
			if (op === 'follow') groups = this.reverse.get(target) ?? [];
			if (op === 'large') groups = groups.filter((g) => this.s.links[g].length > (this.g.minGroup ?? 32));
			if (op === 'copy') {
				lookups++;
				found.push(...top(this.output, target, this.s.limit));
			}
			if (op === 'read')
				for (const group of groups) {
					lookups++;
					found.push(...top(this.source, group, this.s.limit));
				}
			this.note(
				at,
				'Visitor ' +
					target +
					' · ' +
					parts[op].label +
					' · ' +
					groups.length +
					' groups · ' +
					found.length +
					' rows',
				'query',
				i,
			);
		}
		const ids = [...new Set(found)].sort((a, b) => b - a).slice(0, this.s.limit);
		this.totals.duplicates += found.length - new Set(found).size;
		// Independent oracle uses the offered records, never a selected path or the player's tables.
		const expected = this.history
			.filter((r) => this.s.links[r.group].includes(target))
			.map((r) => r.id)
			.sort((a, b) => b - a)
			.slice(0, this.s.limit);
		const missing = expected.filter((id) => !ids.includes(id)).length;
		const correct = expected.length === ids.length && expected.every((id, i) => id === ids[i]);
		this.totals.lookups += lookups;
		const work = 10 * lookups;
		// An empty plan still makes the round trip but never joins the disk queue.
		const start = lookups ? this.database.reserve(0, at + 8, work) : at + 8;
		const end = start + work + 8;
		this.engine.schedule(end, {
			latency: end - at,
			correct,
			missing,
			detail: 'Visitor ' + target + ' · expected [' + expected + '] → [' + ids + ']',
		});
	}
	private handle(at: number, e: Event) {
		const t = this.totals;
		if ('offer' in e) {
			if (this.s.active.includes('publish')) this.publish(e.offer);
			else this.admit(e.offer);
		} else if ('target' in e) this.query(e.target, at);
		else if ('latency' in e) {
			t.visits++;
			t.missing += e.missing;
			t.longest = Math.max(t.longest, e.latency);
			if (e.correct && e.latency <= this.s.targets.deadline) t.timely++;
			this.note(at, e.detail + ' · ' + e.latency + ' ms', 'query');
		} else {
			this.workers.finish(at, (j) => this.commit(j, at));
			this.workers.dispatch(
				at,
				() => true,
				(j) => {
					t.attempts++;
					this.note(
						at,
						'#' + j.row.id + ' · group ' + j.row.group + ' → ' + j.row.target + ' · attempt ' + j.attempts,
						'consume',
					);
					this.engine.schedule(at + this.s.service, { dispatch: true });
					return this.s.service;
				},
			);
		}
	}
	snapshot() {
		const t = { ...this.totals },
			s = this.s,
			done = this.engine.done,
			pending = this.queue.jobs.length;
		const percent = (100 * t.timely) / (done ? s.visits.length : t.visits || 1) || 0;
		const valid = s.records.filter((o) => o.row.valid);
		const settled = valid.filter((o) => this.confirmed.has(o.row.id) && this.effects.get(o.row.id) === 1).length;
		const safe = pending === 0 && !t.lost && t.writes <= s.targets.writes && t.delay <= s.targets.delay;
		const pass =
			done &&
			safe &&
			(s.visits.length
				? percent >= s.targets.percent
				: settled === valid.length && !t.duplicates && t.quarantined === s.records.length - valid.length);
		const ledger = s.visits.length
			? []
			: s.records.map(({ row }) => ({
					id: row.id,
					group: row.group,
					valid: row.valid,
					amount: row.value * (this.effects.get(row.id) ?? 0),
					confirmed: this.confirmed.has(row.id),
				}));
		const lastActivity: Record<string, number> = {};
		for (let i = this.log.length - 1; i >= Math.max(this.log.length - 300, 0); i--) {
			const e = this.log[i];
			lastActivity[e.lane + e.slot] ??= e.at;
		}
		return {
			...t,
			ledger,
			lastActivity,
			at: Math.floor(this.engine.now),
			done,
			pass,
			pending,
			percent,
			settled,
			log: this.log.slice(-300).reverse(),
		};
	}
}
