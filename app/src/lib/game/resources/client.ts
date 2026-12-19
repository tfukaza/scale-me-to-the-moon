import { missedDeadline } from './deadline';

export type ClientMood = 'idle' | 'waiting' | 'concerned' | 'satisfied' | 'disappointed';
type Closure = 'missing' | 'disconnected' | 'rejected' | 'unconfirmed' | 'unavailable';
export type ClientIssue = 'receipt' | 'silence' | 'slow' | 'refused' | 'incorrect' | 'late' | 'discovery' | Closure;
/** Personal limits are durations. Missing limits use the application's defaults. */
export interface ClientProfile {
	readonly maxWaitMs?: number;
	readonly maxReceiptMs?: number;
	readonly maxGapMs?: number;
	readonly maxReplyMs?: number;
	readonly maxDiscoveryMs?: number;
}

export interface Expectations extends Omit<ClientProfile, 'maxWaitMs'> {
	/** An absolute deadline, unless this client has a personal wait limit. */
	readonly due?: number;
}

/** A person persists across visits. Only the application can interpret their receipts. */
export class ClientAgent<T = number> {
	private readonly memory = new Map<string, T>();
	private met = 0;
	private ended = 0;

	constructor(readonly id: string, readonly profile: ClientProfile = {}, private readonly capacity = 64) {
		if (!Number.isSafeInteger(capacity) || capacity <= 0) throw new RangeError('Invalid client memory capacity');
		for (const ms of Object.values(profile)) {
			if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid client expectation');
		}
	}

	remember(key: string, value: T) {
		this.memory.delete(key);
		if (this.memory.size >= this.capacity) {
			const oldest = this.memory.keys().next();
			if (!oldest.done) this.memory.delete(oldest.value);
		}
		this.memory.set(key, value);
	}
	recall(key: string) {
		return this.memory.get(key);
	}
	begin(at: number, promise: Expectations = {}) {
		const { maxWaitMs, ...limits } = this.profile;
		const due = maxWaitMs === undefined ? promise.due : at + maxWaitMs;
		return new ClientVisit(this.id, at, { ...promise, ...limits, due }, (ok) => {
			this.ended++;
			if (ok) this.met++;
		});
	}
	get record() {
		return { met: this.met, ended: this.ended };
	}
}

/** One intent, however many attempts it takes. Expectations never schedule or suppress requests. */
export class ClientVisit {
	private issue?: ClientIssue;
	private ready = false;
	private noticed?: number;
	private ended?: number;
	private receiptDue?: number;
	private news?: number;
	private revision?: number;
	private next?: number;
	private readonly pending = new Set<number>();
	private sent = 0;
	private accepted?: string;
	private discovery?: number;
	private token?: number;

	constructor(
		readonly clientId: string,
		readonly start: number,
		private readonly promise: Expectations,
		private readonly settle: (ok: boolean) => void,
	) {}
	get last() { return this.accepted; }
	get polls() { return this.sent; }
	get discoveryMs() { return this.discovery; }
	get ticket() { return this.token; }
	get closed() { return this.ended !== undefined; }

	// A missed target remains visible even when the next valid response arrives.
	private overdue(now: number) {
		const due = this.ready ? Infinity : this.promise.due ?? Infinity;
		const receipt = this.receiptDue ?? Infinity;
		const silence = this.news === undefined ? Infinity : this.news + (this.promise.maxGapMs ?? Infinity);
		const oldest = this.pending.values().next().value;
		const check = oldest === undefined ? Infinity : oldest + (this.promise.maxReplyMs ?? Infinity);
		const first = Math.min(due, receipt, silence, check);
		if (!missedDeadline(now, first)) return;
		const issue: ClientIssue = first === receipt ? 'receipt' : first === silence ? 'silence'
			: first === check ? 'slow' : 'late';
		return { issue, after: first };
	}
	private notice(at: number, fault?: ClientIssue) {
		if (this.issue) return;
		const late = this.overdue(at);
		this.issue = late?.issue ?? fault;
		if (this.issue) this.noticed = late?.after ?? at;
	}
	expectReceipt(at: number) {
		if (this.token === undefined && this.promise.maxReceiptMs !== undefined)
			this.receiptDue = at + this.promise.maxReceiptMs;
	}
	/** A requested result may be ready before its ticket returns. Stop
	 * the availability deadline, keeping the visit and any other limits open. */
	available(at: number) {
		if (this.closed || this.ready) return;
		this.notice(at);
		this.ready = true;
	}
	accept(ticket: number, at: number, stagger = 0) {
		if (this.ended !== undefined || this.token !== undefined) return;
		this.notice(at);
		this.token = ticket;
		this.receiptDue = undefined;
		this.news = at;
		this.next = at + stagger;
	}
	get nextCheck() { return this.next; }
	defer(at: number) {
		if (this.next !== undefined) this.next = at;
	}
	/** The transport schedules nextCheck on the engine even when all four slots are occupied. */
	check(at: number, interval?: number) {
		if (this.next !== at) return false;
		this.next = interval === undefined ? undefined : at + interval;
		if (this.pending.size >= 4 || this.pending.has(at)) return false;
		this.sent++;
		this.pending.add(at);
		return true;
	}
	/** A refused status or a superseded revision gives the caller no fresh evidence. */
	receive(sent: number, at: number, status: string | undefined, revision?: number, failure: 'refused' | 'incorrect' = 'refused') {
		if (this.closed || !this.pending.has(sent)) return false;
		this.notice(at);
		this.pending.delete(sent);
		if (status === undefined) {
			this.notice(at, failure);
			return false;
		}
		if (revision !== undefined && this.revision !== undefined && revision < this.revision) return false;
		this.accepted = status;
		this.revision = revision ?? this.revision;
		this.news = at;
		return true;
	}
	finish(at: number, correct: boolean, readyAt?: number) {
		if (this.ended !== undefined) return;
		this.notice(at);
		if (!correct) this.notice(at, 'incorrect');
		if (readyAt !== undefined) {
			this.discovery = at - readyAt;
			if (this.discovery > (this.promise.maxDiscoveryMs ?? Infinity)) this.notice(at, 'discovery');
		}
		this.pending.clear();
		this.ended = at;
		this.next = undefined;
		this.settle(!this.issue);
	}
	close(at: number, reason: Closure = 'missing') {
		if (this.ended !== undefined) return;
		this.notice(at, reason);
		this.finish(at, false);
	}
	/** A bounded replay record independent of the request/worker trace. */
	reading(name: string, expectation: string, result?: string, missedResult?: string) {
		// Between replies a live visit can cross a deadline without receiving an event.
		const limit = this.closed || this.issue ? undefined : this.overdue(Infinity);
		return {
			id: this.clientId, name, expectation, result, start: this.start, end: this.ended,
			...(missedResult && { missedResult }),
			issue: this.issue ?? limit?.issue, noticed: this.noticed ?? limit?.after,
		};
	}
	snapshot(now: number): { mood: ClientMood; issue?: ClientIssue } {
		if (now < this.start) return { mood: 'idle' };
		const issue = this.issue ?? this.overdue(this.ended ?? now)?.issue;
		const mood = this.ended === undefined
			? issue ? 'concerned' : 'waiting'
			: issue ? 'disappointed' : 'satisfied';
		return { mood, issue };
	}
}

export type ClientReading = ReturnType<ClientVisit['reading']> & {
	/** A submitter can request multiple outputs at the same instant. */
	readonly submission?: number;
	/** Optional confirmation received while the requested work is still pending. */
	readonly update?: { readonly at: number; readonly text: string };
};
export type VisitFocus = Pick<ClientReading, 'id' | 'start' | 'submission'>;
export interface ClientView {
	id: string;
	/** Only the displayed visit's identity, without any future response. */
	sourceVisit?: VisitFocus;
	name: string;
	mood: ClientMood;
	expectation: string;
	feedback: string;
	open?: number;
	selectedVisit?: boolean;
	record?: { met: number; ended: number };
}

const issues: Record<ClientIssue, string> = {
	receipt: 'I waited too long for my ticket.',
	silence: 'I waited too long between updates.',
	slow: 'One of my checks took too long.',
	refused: 'A check was turned away.',
	incorrect: 'I got the wrong reply.',
	late: 'My deadline passed.',
	discovery: 'I found out too late.',
	missing: 'I never got an answer.',
	disconnected: 'I disconnected during my upload.',
	rejected: 'My upload was turned away.',
	unconfirmed: 'I never got a queue ticket.',
	unavailable: 'I got a ticket, but my copy is unavailable.',
};

/** A selected visit changes the story shown, never the person's totals.
 * Otherwise show the latest open intent, or the last to finish. */
export function clientsAt(visits: readonly ClientReading[], now: number, focus?: VisitFocus): ClientView[] {
	const clients = new Map<string, { latest: ClientReading; selected?: ClientReading; open: number; met: number; ended: number }>();
	for (const visit of visits) {
		if (visit.start > now) continue;
		let client = clients.get(visit.id);
		if (!client) {
			client = { latest: visit, open: 0, met: 0, ended: 0 };
			clients.set(visit.id, client);
		}
		if (focus?.id === visit.id && focus.start === visit.start &&
			(focus.submission === undefined || focus.submission === visit.submission)) client.selected = visit;
		const previous = client.latest;
		const prevEnded = previous.end !== undefined && previous.end <= now;
		if (visit.end !== undefined && visit.end <= now) {
			client.ended++;
			if (!visit.issue) client.met++;
			if (prevEnded && visit.end >= previous.end!) client.latest = visit;
		} else {
			client.open++;
			if (prevEnded || visit.start >= previous.start) client.latest = visit;
		}
	}
	return Array.from(clients.values(), ({ latest: recent, selected, open, met, ended }) => {
		const latest = selected ?? recent;
		const { id, name, expectation, start, end, noticed, issue, result } = latest;
		const finished = end !== undefined && end <= now;
		const missed = issue && (finished || (noticed !== undefined &&
			(now > noticed || (now === noticed && issue === 'refused'))));
		const mood = finished ? missed ? 'disappointed' : 'satisfied' : missed ? 'concerned' : 'waiting';
		const elapsed = Math.round(100 * ((finished ? end : now) - start)) / 100;
		const update = !finished && latest.update && latest.update.at <= now ? latest.update.text + ' ' : '';
		// The final account may explain a late result. Keep that outcome
		// hidden while its owner is still waiting at the replay cursor.
		const feedback = missed ? (finished && latest.missedResult) || issues[issue]
			: finished ? (result ?? 'I got what I asked for.') : 'Still waiting…';
		return { id, name, expectation, mood, open, feedback: update + feedback + ' · ' + elapsed + '\u00a0ms',
			...(latest.submission !== undefined && { sourceVisit: { id, start, submission: latest.submission } }),
			...(selected && { selectedVisit: true }), record: { met, ended } };
	});
}
