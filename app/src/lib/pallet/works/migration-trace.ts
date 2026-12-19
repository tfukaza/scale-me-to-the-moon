import { Ownership } from '../../game/resources/ownership';
import { missedDeadline } from '../../game/resources/deadline';
import type { OwnerVisit, OwnershipReplay } from './ownership-board';
import type { Mark, Receipt } from './types';

type Sample = NonNullable<OwnershipReplay['samples']>[number];
type Live = NonNullable<OwnershipReplay['live']>;
type Reading = Live['readings'][number];
type Attempt = Live['attempts'][number];
type Transfer = Live['transfers'][number];
type Row = OwnerVisit | Sample | Transfer;

export interface OwnerWindow {
	row: Row;
	title: string;
	from: number;
	until: number;
	index: number | undefined;
}

function readWindow(row: Sample | OwnerVisit, index?: number): OwnerWindow | undefined {
	if (index === undefined || index < 0) return;
	if ('at' in row) return { row, title: 'Watch ' + (row.customer?.name ?? row.key), from: row.at, until: row.mark.at, index };
	return { row, title: 'Watch ' + row.key, from: row.start, until: row.end, index };
}

/** Moving a marker can change the key a scheduled pilot requests. Different
 * copies can also change packet IDs, lookup times and the delivered revision.
 * Match only the original submission. Never guess between duplicate visits. */
function counterpart(row: Row, board: OwnershipReplay) {
	let match: Row | undefined;
	if ('snapshot' in row) {
		// Snapshot and catch-up are separate passes. A different replay
		// time can change which revision is carried in the catch-up pass.
		for (const t of board.live?.transfers ?? []) {
			if (row.key !== t.key || row.snapshot !== t.snapshot) continue;
			if (match) return;
			match = t;
		}
	} else {
		const a = row.mark.request;
		if (!a) return;
		const reads = 'at' in row ? board.live?.visits : board.samples;
		if (!reads) return;
		// Live visits are sorted by submission. Several crews may arrive
		// in one tick, so inspect all requests in that burst.
		const start = 'at' in row ? boundary(board.live!.visits, a.at, false) : 0;
		for (let i = start; i < reads.length; i++) {
			const read = reads[i];
			if ('at' in read && read.at !== a.at) break;
			const b = read.mark.request;
			if (!b || a.at !== b.at || row.key !== read.key || a.address !== b.address ||
				a.operation !== b.operation || a.object !== b.object || a.recipient !== b.recipient ||
				a.rendition?.media !== b.rendition?.media) continue;
			if ('at' in row && 'at' in read && (row.customer?.id !== read.customer?.id || row.at !== read.at)) continue;
			if (match) return;
			match = read;
		}
	}
	return match;
}

function visitSummary(v: OwnerVisit, now: number) {
	if (now < v.at) return;
	if (v.mark.stage === 'Blocked' && now >= v.mark.at) return v.mark.text;
	const who = (v.customer ? v.customer.name + ' · ' : '') + v.key;
	if (now < v.app) return who + ' · to router';
	const disk = 'D' + (v.owner + 1);
	if (now < v.arrived) return who + ' → ' + disk;
	if (now < v.start) return who + ' · waiting at ' + disk;
	if (now < v.end) return who + ' · ' + disk + ' reading';
	if (now < v.delivered) return who + ' · ' + disk + ' returning';
	const answer = v.actual === undefined ? 'missing' : 'v' + v.actual;
	const needed = v.actual !== v.expected ? ' · needed v' + v.expected : '';
	const late = missedDeadline(v.delivered, v.due) ? ' · ' + (v.delivered - v.due) + ' ms late' : '';
	return who + ' · ' + disk + ' · ' + answer + needed + ' · ' + (v.delivered - v.at) + ' ms' + late;
}

function boundary(list: readonly { at: number }[], time: number, after = true) {
	let lo = 0, hi = list.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (list[mid].at < time || (after && list[mid].at === time)) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

function latest<T extends { at: number }>(list: readonly T[], time: number): T | undefined {
	return list[boundary(list, time) - 1];
}

/** Only completed reads have measured return legs. A reservation past
 * close is not a delivery, even when the disk's planned end is known. */
function timing(window: OwnerWindow | undefined, now: number) {
	if (!window || now < window.until || !('at' in window.row)) return;
	const v = window.row;
	if (v.mark.stage !== 'Result' || v.delivered !== window.until) return;
	return {
		queue: v.start - v.arrived,
		service: v.end - v.start,
		wire: (v.app - v.at) + (v.arrived - v.app) + (v.returned - v.end) + (v.delivered - v.returned),
	};
}

/** A marker may be lifted without starting another shift. Project only the
 * proposed ownership with the same rules as the router. All read timings,
 * revisions, grades and replay stops still come from the installed map. */
function projections(board: OwnershipReplay) {
	const { fractions, stops, keys, assigned, loads } = board;
	return fractions.map((_, slot) => stops.map(stop => {
		const fractionsAtStop = [...fractions];
		fractionsAtStop[slot] = stop;
		const ring = new Ownership(fractions.length, 'ring', fractionsAtStop);
		const plan = ring.distribution(keys);
		const counts = [...assigned];
		counts[slot] += loads[slot] - plan.loads[slot];
		return { ring, loads: plan.loads, assigned: counts, spread: plan.spread, moved: plan.moves.length };
	}));
}

/** Two clocks are relevant to a pilot. A receipt freezes at delivery, while
 * the disks continue taking writes. Never wind the shelves back to the
 * incident merely because Finish selected its receipt. */
export class MigrationTrace {
	readonly plans: ReturnType<typeof projections>;
	readonly examples: Sample[][];
	readonly commands: (Attempt | undefined)[];
	private readonly probes: OwnerVisit[];
	readonly copies: Live['transfers'];
	readonly edits: Live['edits'];
	private readonly visits = new Map<Mark, OwnerVisit>();
	private readonly order = new Map<OwnerVisit, number>();
	private readonly previews = new Map<Mark, Sample>();
	private readonly indices = new Map<Mark, number>();
	private readonly samples: { at: number; sample: Sample }[];
	readonly copiedAt?: number;
	reading?: Reading;
	attempt?: Attempt;
	current?: OwnerVisit;
	private pinned?: OwnerWindow;
	private missing = false;
	sample?: Sample;
	resultIndex?: number;

	constructor(readonly board: OwnershipReplay, receipt: Receipt) {
		const { live, probe, fractions } = board;
		receipt.marks.forEach((mark, i) => this.indices.set(mark, i));
		this.plans = projections(board);
		this.examples = fractions.map(() => []);
		this.samples = (board.samples ?? []).map(sample => {
			this.previews.set(sample.mark, sample);
			const group = this.examples[sample.from];
			if (!group.some(s => s.key === sample.key)) group.push(sample);
			return { at: sample.start, sample };
		}).sort((a, b) => a.at - b.at);
		for (const group of this.examples) group.sort((a, b) => a.position - b.position);
		for (const [index, visit] of (live?.visits ?? []).entries()) {
			this.visits.set(visit.mark, visit);
			this.order.set(visit, index);
		}
		this.probes = (live?.visits ?? []).filter(v => v.key === probe?.key).sort((a, b) => a.at - b.at);
		this.commands = [
			live?.attempts.find(a => a.action === 'copy' || a.action === 'fast'),
			live?.attempts.find(a => a.action === 'catch'),
			live?.attempts.find(a => a.action === 'verify'),
			live?.attempts.find(a => a.action === 'switch'),
		];
		this.copies = live?.transfers.filter(t => t.key === probe?.key) ?? [];
		this.edits = live?.edits.filter(e => e.key === probe?.key) ?? [];
		// A snapshot is complete on receipt of the last committed row.
		// A planned read or a partial copy at close provides no such stop.
		if (board.moved) this.copiedAt = live?.readings.find(r => r.copied === board.moved)?.at;
		this.seek(0);
	}

	watch(mark: Mark): OwnerWindow | undefined {
		const row = this.previews.get(mark) ?? this.visits.get(mark);
		return row && readWindow(row, this.indices.get(mark));
	}

	transfer(row: Transfer): OwnerWindow {
		return { row, title: row.snapshot ? 'Watch snapshot' : 'Watch replay', from: row.start, until: row.end, index: undefined };
	}

	refit(previous?: OwnerWindow) {
		const row = previous && counterpart(previous.row, this.board);
		return row && ('snapshot' in row ? this.transfer(row) : this.watch(row.mark));
	}

	repaired(previous: Receipt, index: number) {
		const mark = previous.marks[index];
		const visit = previous.ownership?.live?.visits.find(v => v.mark === mark);
		return visit && this.refit(readWindow(visit, index));
	}

	prior(current: OwnerWindow, previous?: Receipt) {
		if (!previous?.ownership || previous.ownership === this.board) return;
		const row = counterpart(current.row, previous.ownership);
		if (!row) return;
		if ('snapshot' in row) return this.transfer(row);
		const marks = previous.marks;
		for (let i = boundary(marks, row.mark.at, false); marks[i]?.at === row.mark.at; i++) {
			if (marks[i] === row.mark) return readWindow(row, i);
		}
	}

	neighbor(contact: OwnerWindow | undefined, now: number, step: -1 | 1) {
		const visits = this.board.live?.visits;
		if (!visits) return;
		const index = contact && 'at' in contact.row ? this.order.get(contact.row) : undefined;
		if (index !== undefined) return visits[index + step];
		return visits[boundary(visits, now) + (step === -1 ? -1 : 0)];
	}

	breakdown(contact: OwnerWindow | undefined, now: number, prior?: OwnerWindow) {
		const run = timing(contact, now);
		if (!run) return;
		const was = timing(prior, now);
		if (!run.queue && !was?.queue) return;
		const ms = (key: keyof typeof run) =>
			(was && was[key] !== run[key] ? was[key] + ' → ' : '') + run[key] + ' ms';
		return 'Queue ' + ms('queue') + ' · Service ' + ms('service') + ' · Wire ' + ms('wire');
	}

	pin(contact?: OwnerWindow, missing = false) {
		this.pinned = contact;
		this.missing = missing;
	}

	/** Keep historical answers tied to the actual receipt. A later write to
	 * the serving shelf cannot improve a previously delivered blueprint. */
	summary(contact: OwnerWindow | undefined, now: number) {
		if (!contact || now < contact.from) return;
		const { row, from, until } = contact;
		if ('at' in row) return visitSummary(row, now);
		if ('snapshot' in row) {
			const label = (row.snapshot ? 'Snapshot' : 'Replay') + ' · ' + row.key + ' · ';
			if (now < row.read) return label + 'reading D' + (row.from + 1);
			const route = 'v' + row.version + ' → D' + (row.dest + 1);
			if (now < until) return label + route;
			const result = row.stored === row.version ? 'saved' : 'kept v' + row.stored;
			return label + route + ' · ' + result + ' at ' + until + ' ms';
		}
		if (now < until) return row.key + ' · reading';
		const revision = row.mark.order?.actual[0]?.revision;
		return row.key + ' · D' + (row.to + 1) + (revision === undefined ? '' : ' · v' + revision) + ' · ' + (until - from) + ' ms';
	}

	seek(now: number, stop?: Mark) {
		const { live } = this.board;
		if (live) {
			this.reading = latest(live.readings, now);
			this.attempt = latest(live.attempts, now);
		}
		if (this.pinned || this.missing) {
			// A transfer has no customer, and a rewound or missing request
			// must not inherit another customer's result at this instant.
			const row = this.pinned && now >= this.pinned.from ? this.pinned.row : undefined;
			this.current = row && 'at' in row ? row : undefined;
			this.sample = row && 'position' in row ? row : undefined;
		} else if (live) {
			this.current = (stop && this.visits.get(stop)) ?? latest(this.probes, now);
		} else {
			this.sample = (stop && this.previews.get(stop)) ?? latest(this.samples, now)?.sample ?? this.samples[0]?.sample;
		}
		const mark = this.current?.mark ?? this.sample?.mark;
		this.resultIndex = mark && now >= mark.at ? this.indices.get(mark) : undefined;
	}

	note(now: number) {
		return this.current && visitSummary(this.current, now);
	}
}
