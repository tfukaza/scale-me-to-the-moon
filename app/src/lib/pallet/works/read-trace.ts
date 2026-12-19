import type { ClusterReads, ReadVisit } from './cluster-reads';
import { webTiming } from '../../game/pace';
import { FlightTrace } from './flight-trace';
import type { Fitted, Mark, Pad, Receipt } from './types';

export interface ReadWindow {
	readonly visit: ReadVisit;
	readonly from: number;
	readonly until: number;
	readonly title: string;
	readonly index?: number;
}

function elapsed(ms: number) {
	return Number(ms.toFixed(2)) + ' ms';
}

function missed(v: ReadVisit) {
	return v.delivered === undefined || v.delivered > v.due || v.status !== 'ok';
}

/** Read count on the dispatch timeline, independent of which trips got
 * full-size journal entries. All event lists are sorted once per build. */
function reached(events: readonly number[], time: number) {
	let lo = 0, hi = events.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (events[mid] <= time) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

class HostReads {
	readonly sent: number[] = [];
	readonly failed: number[] = [];
	readonly byPod = new Map<number, ReadVisit[]>();
	routed = 0;
	lost = 0;

	add(v: ReadVisit) {
		this.sent.push(v.at);
		if (v.delivered !== undefined && missed(v)) this.failed.push(v.delivered);
		if (v.pod === undefined || v.start === undefined || v.end === undefined) return;
		let jobs = this.byPod.get(v.pod);
		if (!jobs) this.byPod.set(v.pod, jobs = []);
		jobs.push(v);
	}

	seek(now: number) {
		this.routed = reached(this.sent, now);
		this.lost = reached(this.failed, now);
	}
}

/** A crew request keeps its ordinal across rebuilds. Engine ids can
 * change as extra Pods are placed. Never infer ownership from a lamp. */
export class ReadTrace {
	private readonly byMark = new Map<Mark, ReadVisit>();
	private readonly indices = new Map<Mark, number>();
	private readonly arrivals: number[] = [];
	private readonly noRoute: number[] = [];
	private readonly replies: number[] = [];
	private readonly logs: number[] = [];
	private readonly refusals: number[] = [];
	answered = 0;
	recorded = 0;
	rejected = 0;
	readonly hosts = new Map<number, HostReads>();
	readonly visits: readonly ReadVisit[];
	readonly failures: readonly ReadVisit[];
	/** Missing telemetry is independent of customer success. A refusal has no reply to log. */
	readonly unlogged: readonly ReadVisit[];
	readonly mixed: boolean;
	readonly issue?: ReadVisit;
	unrouted = 0;
	private focus?: ReadVisit;
	flight?: FlightTrace;
	speed = webTiming.pace;
	stroke?: NonNullable<NonNullable<Fitted['host']>['reads']>[number];
	current: ReadVisit;
	selected?: Mark;

	constructor(private readonly log: ClusterReads, private readonly receipt: Receipt, problem?: Mark,
		private readonly pads?: readonly Pad[]) {
		this.visits = log.visits;
		this.current = this.visits[0];
		for (const v of this.visits) {
			this.arrivals.push(v.at);
			// Measure at the returning edge, even when replies cross in flight.
			// A refused request never contributes a missing log.
			if (v.delivered !== undefined) {
				if (v.logged !== undefined) this.replies.push(v.delivered);
				if (v.logged) this.logs.push(v.delivered);
				if (v.status === 'refused') this.refusals.push(v.delivered);
			}
			if (v.mark) this.byMark.set(v.mark, v);
			if (v.pad === undefined) {
				if (v.status === 'unavailable' && v.delivered !== undefined) this.noRoute.push(v.delivered);
				continue;
			}
			let host = this.hosts.get(v.pad);
			if (!host) this.hosts.set(v.pad, host = new HostReads());
			host.add(v);
		}
		for (const host of this.hosts.values()) host.failed.sort((a, b) => a - b);
		this.noRoute.sort((a, b) => a - b);
		for (const events of [this.replies, this.logs, this.refusals]) events.sort((a, b) => a - b);
		this.failures = this.visits.filter(missed).sort((a, b) => this.stop(a) - this.stop(b));
		this.unlogged = this.visits.filter(v => v.logged === false).sort((a, b) => this.stop(a) - this.stop(b));
		receipt.marks.forEach((m, i) => this.indices.set(m, i));
		this.mixed = receipt.marks.some(m => m.slip && !this.byMark.has(m));
		this.issue = problem && this.byMark.get(problem);
	}

	/** The inspection journal samples requests. The paper drive needs
	 * every confirmed return and must stop at the first missing log. */
	get printTimes(): readonly number[] { return this.logs; }
	get missingPrint() {
		return this.answered > 0 && (!this.recorded || this.replies[this.answered - 1] > this.logs[this.recorded - 1]);
	}
	get pinned() { return this.focus; }
	set pinned(v: ReadVisit | undefined) {
		if (v === this.focus) return;
		this.focus = v;
		this.flight = undefined;
		this.stroke = undefined;
		if (!v) return;
		// The same close-up pace drives the clock and the selected pulse.
		// A long queue should take at most 2.6 seconds to inspect at 1×.
		const span = this.watch(v);
		const rate = this.speed = Math.max(webTiming.pace, (span.until - span.from) / 2600);
		if (v.id === undefined) return;
		if (v.slot !== undefined && v.start !== undefined && v.end !== undefined && v.version !== undefined) {
			this.stroke = { id: v.id, slot: v.slot, start: v.start, end: v.end,
				version: v.version, queued: v.start > (v.arrive ?? v.start) };
		}
		// The service floor normally replays a small sample. Add the two
		// measured public legs of an unsampled selection, never another
		// journal entry or another refusal. No route means no flash.
		const arrive = v.arrive ?? v.stopped;
		if (v.mark || v.pad === undefined || arrive === undefined || arrive <= v.at) return;
		const legs: Mark[] = [{ op: 'read', key: v.id, deliveryId: v.id, pad: v.pad, from: this.log.client,
			departed: v.at, at: arrive, cutAt: v.stopped, text: v.service }];
		const output = this.log.receipt(v);
		if (output?.from !== undefined) legs.push(output);
		this.flight = new FlightTrace(legs, {
			screenAt: t => t / rate, simulatedAt: t => t * rate,
		}, 30);
	}

	stop(v: ReadVisit) {
		return v.delivered ?? this.receipt.duration;
	}

	seek(now: number, stop?: Mark) {
		for (const host of this.hosts.values()) host.seek(now);
		this.flight?.seek(now);
		this.unrouted = reached(this.noRoute, now);
		this.answered = reached(this.replies, now);
		this.recorded = reached(this.logs, now);
		this.rejected = reached(this.refusals, now);
		this.current = (stop && this.byMark.get(stop)) ?? this.pinned ??
			this.visits[Math.max(0, reached(this.arrivals, now) - 1)];
		this.selected = this.pinned && this.pinned.at <= now ? this.log.receipt(this.pinned) : undefined;
	}

	slot(pad: number, now: number) {
		const v = this.pinned;
		if (v?.pad !== pad || v.start === undefined || v.end === undefined) return;
		return now >= v.start && now < v.end && (v.cutAt === undefined || now < v.cutAt) ? v.slot : undefined;
	}

	/** A rejected call has an address but never owns a service stroke.
	 * Hold the stop lamp on that socket at the refusal instant only. */
	refused(pad: number, now: number) {
		const v = this.pinned ?? this.current;
		return v.pad === pad && v.status === 'refused' && now === v.delivered ? v.slot : undefined;
	}

	/** A socket can be repacked, and a restarting Pod can keep its ID.
	 * Search only this uninterrupted stretch with a live reader in the cell. */
	atCell(pad: number, offset: number, now: number) {
		const frames = this.receipt.fitted?.[pad]?.host?.placements;
		if (!frames) return;
		const here = frames.findLastIndex(f => f.at <= now);
		const occupant = (i: number) => frames[i]?.phase === 'ready'
			? frames[i].pods.find(p => p.offset === offset && (p.ready || p.draining))?.id : undefined;
		const pod = occupant(here);
		if (pod === undefined) return;
		const jobs = this.hosts.get(pad)?.byPod.get(pod);
		if (!jobs?.length) return;
		let first = here, after = here + 1;
		while (occupant(first - 1) === pod) first--;
		while (occupant(after) === pod) after++;
		const from = frames[first].at, until = frames[after]?.at ?? this.receipt.duration;
		// Moving between cells keeps live reservations. A restart drops
		// them even if the caller hasn't learned of its failure by close.
		let boot = first;
		while (frames[boot - 1]?.pods.some(p => p.id === pod && (p.ready || p.draining))) boot--;
		let next: ReadVisit | undefined, last: ReadVisit | undefined;
		for (const v of jobs) {
			const start = v.start!, end = Math.min(v.end!, v.cutAt ?? Infinity);
			// A reservation interrupted in the queue never touched the CPU.
			if (v.at < frames[boot].at || start >= end || start >= until || end <= from) continue;
			if (start <= now && now < end) return this.point(v, now);
			if (start > now && (!next || start < next.start!)) next = v;
			if (start <= now && (!last || start > last.start!)) last = v;
		}
		const nearby = next ?? last;
		if (nearby) return this.point(nearby, Math.max(from, nearby.start!));
	}

	/** Same request under a different placement. Never carry a reply
	 * across workloads, even if the two crews have the same number. */
	refit(previous?: ReadVisit) {
		if (!previous) return;
		const v = this.visits[previous.index];
		return v && v.service === previous.service && v.address === previous.address && v.expected === previous.expected &&
			v.at === previous.at && v.due === previous.due ? v : undefined;
	}

	comparison(before?: Receipt) {
		if (!before || before === this.receipt) return;
		const report = before.checks.find(c => c.focus !== undefined &&
			(c.max ? c.value > c.target : c.value < c.target));
		const mark = report?.focus === undefined ? undefined : before.marks[report.focus];
		const old = mark && before.reads?.visits.find(v => v.mark === mark);
		return this.refit(old);
	}

	/** A completed benchmark can explain a change even before the new
	 * attempt has finished. Don't reveal a future result on either run. */
	priorResult(v: ReadVisit, before?: Receipt) {
		if (!before || before === this.receipt) return;
		const old = before.reads?.visits[v.index];
		if (!old || this.refit(old) !== v || old.delivered === undefined) return;
		return this.describe(old, old.delivered);
	}

	/** Separate queueing from actual service. Only attribute time to
	 * the cable when both public legs were measured. */
	timing(v: ReadVisit) {
		const { at, arrive, start, end, returnAt, delivered } = v;
		if ((v.status !== 'ok' && v.status !== 'wrong') || arrive === undefined ||
			start === undefined || end === undefined || returnAt === undefined || delivered === undefined) return;
		const extra = returnAt - end;
		return 'Wait ' + elapsed(start - arrive) + ' · CPU ' + elapsed(end - start) +
			' · Link ' + elapsed((arrive - at) + (delivered - returnAt)) +
			(extra > 0 ? ' · Other ' + elapsed(extra) : '');
	}

	watch(visit: ReadVisit): ReadWindow {
		const until = this.stop(visit);
		// Include the state just before a trip without a route. A refusal
		// may be instantaneous, and still have a visible cause on the deck.
		const from = Math.max(0, visit.at - 12);
		return { visit, from, until, title: 'Watch read ' + (visit.index + 1),
			index: visit.mark && this.indices.get(visit.mark) };
	}

	point(v: ReadVisit, time: number): ReadWindow {
		return { visit: v, from: time, until: time, title: 'Read ' + (v.index + 1),
			index: v.mark && time === v.mark.at ? this.indices.get(v.mark) : undefined };
	}

	/** Only describe evidence on the current side of the replay cursor. */
	describe(v: ReadVisit, now: number) {
		if (now < v.at) return 'Due to send at ' + elapsed(v.at);
		const host = (v.pad !== undefined ? this.pads?.[v.pad]?.name : undefined) ?? v.host ?? '';
		if (v.delivered !== undefined && now >= v.delivered) {
			const duration = elapsed(v.delivered - v.at);
			const log = v.logged === undefined ? '' : v.logged ? ' · logged' : ' · no log';
			switch (v.status) {
				case 'unavailable': return 'No ready Pod at ' + elapsed(v.at);
				case 'refused': return host + ' refused · ' + duration;
				case 'wrong': return host + ' · wrong version' + log;
				case 'interrupted': return v.diagnosis?.summary ?? host + ' · interrupted';
				case 'ok': return host + ' · ' + duration + (missed(v) ? ' · late' : ' · on time') + log;
			}
		}
		if (v.cutAt !== undefined && now >= v.cutAt) return host + ' · cut';
		if (v.arrive === undefined || now < v.arrive) return host ? 'To ' + host : 'Finding a Pod';
		if (v.start === undefined || now < v.start) return host + ' · queued ' + elapsed(now - v.arrive);
		if (v.end !== undefined && now >= v.end) return host + ' · returning';
		return host + (v.offset === undefined ? '' : ' · Slot ' + (v.offset + 1)) + ' · reading';
	}
}
