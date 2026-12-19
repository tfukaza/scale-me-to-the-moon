import type { Mark, Receipt } from './types';
import type { ProgramReplay, ProgramTrace } from './roof-program';
import { kitInsert } from '../../game/resources/order';
import { names } from './packages';

type Pair = NonNullable<ProgramReplay['pair']>;

/** One mounted key on both shelves. The same key can belong to several
 * different visits, so keep the exact request selected across cameras. */
export class PairedTrace {
	readonly writer: number;
	readonly replica: number;
	private readonly cuts: Mark[];
	private readonly byMark = new Map<Mark, ProgramTrace>();
	private readonly labels = new Map<ProgramTrace, string>();
	private readonly indices = new Map<ProgramTrace, number>();
	following?: ProgramTrace;
	current?: ProgramTrace;
	followed = false;
	state: 'writer' | 'lost' | 'promoted' = 'writer';
	cut = false;
	leaseLeft = 0;
	resultIndex?: number;

	private readonly stamps = new Map<ProgramTrace, string>();
	private readonly end: number;

	constructor(
		readonly pair: Pair,
		readonly traces: readonly ProgramTrace[],
		receipt: Receipt,
	) {
		this.writer = pair.writer;
		this.replica = pair.replica;
		this.end = receipt.duration;
		this.cuts = receipt.marks.filter(m => m.cutFrom === pair.writer && m.pad === pair.replica);
		for (const [i, t] of traces.entries()) {
			this.labels.set(t, '#' + (i + 1));
			if (t.outcome) this.byMark.set(t.outcome, t);
			const insert = kitInsert(Number(t.initial), Number(t.stamp));
			const stamp = receipt.program?.options?.stamps?.[Number(t.stamp)];
			if (stamp && insert !== undefined && names[insert])
				this.stamps.set(t, stamp + ' stamp · ' + names[insert] + ' inside');
		}
		for (const [i, mark] of receipt.marks.entries()) {
			const t = this.byMark.get(mark);
			if (t) this.indices.set(t, i);
		}
		this.current = traces[0];
	}

	get key() { return this.current?.outcome?.key; }

	label(trace: ProgramTrace) { return this.labels.get(trace)!; }

	owner(mark: Mark) { return this.byMark.get(mark); }

	watch(mark: Mark) {
		const t = this.owner(mark);
		const { lostAt, promotedAt } = this.pair;
		if (lostAt !== undefined && !t && promotedAt === mark.at)
			return { title: 'Watch lease', from: lostAt, until: mark.at, service: true };
		if (!t) return;
		const unanswered = t.steps.at(-1)?.unanswered;
		const down = lostAt !== undefined && mark.at >= lostAt && !!unanswered;
		const title = down ? 'Watch takeover' : unanswered ? 'Watch timeout'
			: t.stop ? 'Watch route' : t.initial === undefined ? 'Watch read'
			: t.pair?.remote !== undefined && t.pair.remote < mark.at ? 'Watch copy' : 'Watch receipt';
		return { title, from: down ? lostAt : t.at, until: mark.at, service: down || !!t.expectsRefusal };
	}

	cursor(now: number) {
		const trace = this.current;
		if (!trace) return;
		const done = now >= (trace.outcome?.at ?? trace.end);
		// A missed deadline is not a fault in the Reply machine.
		const failed = done && !!trace.stop && !trace.steps.at(-1)?.unanswered;
		const step = done && !failed ? undefined : trace.steps.findLast(s => s.arrive <= now);
		return { trace, step, failed, note: this.note(now) };
	}

	promise(now: number) {
		const t = this.current;
		if (!t || t.due === undefined || now < t.at || this.leaseLeft) return;
		const request = t.expectsRefusal ? 'Refuse' : t.initial === undefined ? 'Read'
			: t.expectsReplica ? 'Both sites' : 'Save';
		return this.label(t) + ' · ' + request + ' within ' + (t.due - t.at) + ' ms';
	}

	note(now: number) {
		if (now <= 0) return;
		const { promotedAt, leaseUntil, lostAt } = this.pair;
		if (now >= this.end && promotedAt !== undefined && leaseUntil !== undefined && promotedAt < leaseUntil)
			return 'Two write leases overlapped for ' + (leaseUntil - promotedAt) + ' ms';
		if (this.leaseLeft)
			return this.state === 'promoted' ? 'Two writers · ' + Math.ceil(this.leaseLeft) + ' ms overlap left'
				: 'Writer lost · Lease ends in ' + Math.ceil(this.leaseLeft) + ' ms';
		const t = this.current;
		if (lostAt !== undefined && now >= lostAt && !this.followed && (!t || (t.outcome?.at ?? t.end) < lostAt))
			return this.state === 'promoted' ? 'Replica now writes' : 'Lease expired · No writer';
		if (!t) return;
		const prefix = this.label(t) + ' · ';
		const m = t.outcome, p = t.pair;
		if (m && m.at <= now) {
			if (t.steps.at(-1)?.unanswered) return prefix + (p?.local !== undefined ? 'Saved here · No receipt' : 'No reply');
			if (t.stop) return prefix + (m.diagnosis?.summary ?? 'Route stopped');
			if (t.value === 'refused') return prefix + (m.slip?.late ? 'Late refusal' : t.expectsRefusal ? 'Refused before save' : 'Unexpected refusal');
			if (t.initial === undefined) return prefix + (m.slip?.complete ? 'Copy delivered' : 'Wrong copy');
			const sites = p?.replicatedAtReceipt ? '2 sites' : '1 site';
			const late = m.slip?.late && t.due !== undefined ? ' · ' + (m.at - t.due) + ' ms late' : '';
			if (t.expectsRefusal) return prefix + 'Saved despite cut';
			if (p?.replicatedAtReceipt === false && p.remote !== undefined && p.remote >= m.at && p.remote <= now)
				return prefix + 'Copied after receipt';
			return prefix + sites + ' at receipt' + late;
		}
		if (t.initial === undefined) return prefix + (this.state === 'lost' ? 'Looking for writer' : 'Reading from writer');
		if (p?.ack !== undefined && p.ack <= now) return prefix + 'Both confirmed · Receipt returning';
		if (p?.remote !== undefined && p.remote <= now) return prefix + '2 sites · Copy applied';
		if (p?.sending !== undefined && p.sending <= now) return prefix + 'Copy on the cable';
		if (p?.local !== undefined && p.local <= now) {
			if (this.cut) return prefix + 'Saved here · Link down';
			return prefix + (t.steps.some(s => s.call?.source === 'paired' && s.arrive <= now)
				? 'Saved here · Waiting for replica' : 'Saved here · Receipt returning');
		}
		return prefix + (this.cut ? 'Link down' : this.stamps.get(t) ?? 'Sending edit');
	}

	seek(now: number, stop?: Mark) {
		const { lostAt, leaseUntil, promotedAt } = this.pair;
		this.cut = false;
		for (const cut of this.cuts) {
			if (now >= cut.at && now < (cut.until ?? Infinity)) this.cut = true;
		}
		this.state = now >= (promotedAt ?? Infinity) ? 'promoted' : now >= (lostAt ?? Infinity) ? 'lost' : 'writer';
		this.leaseLeft = now >= (lostAt ?? Infinity) ? Math.max(0, (leaseUntil ?? 0) - now) : 0;
		const selected = stop ? this.owner(stop) : this.following;
		this.followed = !!selected && now >= selected.at;
		// Keep the earliest outstanding promise in view through its
		// receipt. A second admission must not displace the first writer.
		let current = this.followed ? selected : undefined;
		if (!current) {
			for (const t of this.traces) {
				if (now < t.at) continue;
				const end = t.outcome?.at ?? t.end;
				if (end >= now) {
					if (!current || end === now || (current.outcome?.at ?? current.end) < now) current = t;
				} else if (!current || ((current.outcome?.at ?? current.end) < end)) current = t;
			}
		}
		this.current = current;
		this.resultIndex = current?.outcome && current.outcome.at <= now ? this.indices.get(current) : undefined;
	}
}
