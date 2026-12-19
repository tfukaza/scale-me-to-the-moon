import type { Mark } from '../../game/packet-mark';
import type { GridTrace, PacketLine } from '../../game/resources/packet-line';
import type { Step } from '../../game/resources/module-grid';
import type { ProgramTrace } from './roof-program';

/** The lookup address identifies a record. The incoming request identifies
 * a particular visitor, even if several tickets have the same address. */
export interface CacheVisit {
	readonly input?: Mark;
	readonly contacts: readonly Mark[];
	readonly removal?: { at: number; reason: string };
	readonly lookup?: Mark;
	readonly publications: readonly Mark[];
	readonly focusAt: number;
}

export function cacheVisits(run: PacketLine) {
	const publications = new Map<string, Mark[]>();
	for (const event of run.marks) {
		if (!event.stockCode || !(event.completesService && event.op === 'write' || event.purge)) continue;
		const batch = publications.get(event.stockCode);
		if (batch) batch.push(event);
		else publications.set(event.stockCode, [event]);
	}
	return (trace: GridTrace): ProgramTrace => {
		const { demand, key } = trace;
		const contacts = run.contacts.get(demand) ?? [];
		const lookup = contacts.find(m => m.cacheChange?.action === 'hit' || m.cacheChange?.action === 'miss');
		const operation = lookup ?? contacts.find(m => m.purge) ?? contacts.find(m => m.diskLane !== undefined);
		const focusAt = operation ? ((operation.cacheWork?.start ?? operation.at)
			+ (operation.cacheWork?.end ?? operation.until ?? operation.at)) / 2 : trace.outcome?.at ?? trace.end;
		return { ...trace, cache: {
			input: run.sends.get(demand), contacts, lookup, focusAt,
			removal: run.probes.get(demand)?.removed, publications: publications.get(key) ?? [],
		} };
	};
}

function working(m: Mark, time: number) {
	return (m.cacheWork?.start ?? m.at) <= time && time < (m.cacheWork?.end ?? m.until ?? m.at);
}

/** Prefer a selected delivery, then a measured handoff at this instant.
 * A stale pickup may be racing an edit on the very same address. */
export function cacheTrace(traces: readonly ProgramTrace[], time: number, focus?: Mark) {
	if (focus?.request) {
		const choice = traces.find(t => t.outcome?.request === focus.request || t.cache?.input?.request === focus.request);
		if (choice) return choice;
	}
	let moving: ProgramTrace | undefined, flight: ProgramTrace | undefined, last: ProgramTrace | undefined;
	for (const trace of traces) {
		const visit = trace.cache;
		if (!visit || time < trace.at) continue;
		if (time === trace.outcome?.at) return trace;
		// Dispatch order and delivery order can be opposite. After the last
		// active stroke, keep the same proof as the dock until a new visit.
		const arrival = trace.outcome?.at ?? trace.end;
		if (time < arrival) flight = trace;
		else if (!last || arrival >= (last.outcome?.at ?? last.end)) last = trace;
		for (const m of visit.contacts) {
			if (working(m, time) && (!moving || m.cacheChange)) moving = trace;
		}
	}
	return moving ?? flight ?? last;
}

const ms = (time: number) => Math.round(time * 100) / 100;

/** A completed read can spend the budget before its copy gets home.
 * A cache miss on its own spends nothing. */
export function originReadAt(trace: ProgramTrace, time: number) {
	const contacts = trace.cache?.contacts;
	if (!contacts) return;
	for (let i = contacts.length - 1; i >= 0; i--) {
		const m = contacts[i];
		if (m.originRead && m.until !== undefined && m.until <= time) return m.originRead;
	}
}

function result(trace: ProgramTrace, visit: CacheVisit, time: number) {
	const { lookup, removal, publications } = visit;
	const { outcome, key } = trace;
	if (outcome?.slip && !outcome.slip.complete && lookup?.cacheChange?.action === 'hit') {
		// Only show events that have occurred. Reading an old copy may
		// predate the edit itself, even with invalidation enabled.
		const commit = publications.find(m => !m.purge && m.at > lookup.at && m.at <= time);
		const purge = publications.find(m => m.purge && m.at > lookup.at && m.at <= time);
		const hit = key + ' hit ' + ms(lookup.at);
		if (commit || purge) return hit + (commit ? ' · save ' + ms(commit.at) : '') + (purge ? ' · purge ' + ms(purge.at) : '') + ' ms';
	}
	if (removal && lookup?.cacheChange?.action === 'miss' && outcome?.slip?.complete && originReadAt(trace, time))
		return key + ' ' + removal.reason + ' ' + ms(removal.at) + ' ms';
	if (!lookup && outcome?.slip?.complete && !outcome.slip.late && originReadAt(trace, time))
		return key + ' · skipped cache';
	return outcome?.diagnosis?.summary ?? outcome?.text;
}

export function cacheNote(trace: ProgramTrace, step: Step | undefined, time: number, done: boolean) {
	const visit = trace.cache!;
	const { key } = trace;
	if (done) return result(trace, visit, time) ?? key + ' · Stopped';
	const m = visit.contacts.findLast(event => working(event, time));
	const contact = m?.cacheChange;
	if (contact && m) {
		switch (contact.action) {
			case 'fill': return contact.removed ? key + ' replaces ' + contact.removed.code : 'Filing ' + key;
			case 'pass': return 'Save ' + key + ' needs Postgres · take Miss';
			case 'purge': return contact.removed ? 'Removing ' + key : key + ' already clear';
			case 'hit': return key + ' hit · v' + m.version + ' at ' + ms(m.at) + ' ms';
			case 'miss': return key + ' miss · ' + (visit.removal?.reason ?? 'empty ticket');
		}
	}
	if (m) return 'Postgres · ' + (m.op === 'write' ? 'save ' : 'read ') + key;
	if (visit.contacts.some(event => event.cacheChange?.action === 'fill' && event.at <= time)) return 'Filed ' + key + ' · returning copy';
	if (trace.initial !== undefined && visit.contacts.some(event => event.completesService && event.at <= time))
		return key + ' · Returning receipt';
	if (step?.call && time < step.call.liftAt)
		return (step.call.source === 'cache' ? 'Cache ' : 'Postgres ') + key;
	if (trace.initial !== undefined) return 'Save ' + key;
	const row = visit.lookup;
	if (row && row.at <= time && row.cacheChange?.action === 'hit') return key + ' hit · v' + row.version;
	if (row && row.at <= time) return 'Miss · ' + key;
	return 'Read ' + key;
}

/** Rewind a failed delivery to a contact that explains it. The trace can
 * span two different visitors. Only an actual eviction of this address
 * can lead back to an earlier visitor's fill. */
export function cacheReplay(traces: readonly ProgramTrace[], delivery: Mark, pace: {
	screenAt(time: number): number; simulatedAt(screen: number): number;
}) {
	if (!delivery.request) return;
	const ticket = traces.find(t => t.outcome?.request === delivery.request);
	if (!ticket?.cache || !ticket.cache.contacts.length || ticket.stop) return;
	const { lookup, removal } = ticket.cache;
	let title = (ticket.initial === undefined ? 'Trace read ' : 'Trace save ') + ticket.key;
	let start = ticket.at;
	const stale = !delivery.slip?.complete && lookup?.cacheChange?.action === 'hit';
	if (stale) start = lookup.at;
	if (delivery.slip?.complete && removal?.reason === 'evicted' && lookup?.cacheChange?.action === 'miss') {
		let eviction: Mark | undefined, touch: Mark | undefined;
		for (const trace of traces) {
			if (!trace.cache) continue;
			for (const m of trace.cache.contacts) {
				const change = m.cacheChange;
				if (m.at === removal.at && change?.removed?.code === ticket.key) eviction = m;
				if (change?.action === 'hit' && m.at < removal.at && (!touch || m.at > touch.at)) touch = m;
			}
		}
		if (eviction?.cacheWork) {
			title = 'Watch eviction';
			start = eviction.cacheWork.start;
			// Include a recent hit if it touched either of the full pockets
			// involved in this replacement. The rest of the run is scrubbable.
			if (touch?.shelf?.some(r => r.code === ticket.key) &&
				pace.screenAt(delivery.at) - pace.screenAt(touch.at) <= 8500) start = touch.at;
		}
	}
	const from = pace.simulatedAt(Math.max(0, pace.screenAt(start) - 300));
	return { title, from, until: delivery.at };
}
