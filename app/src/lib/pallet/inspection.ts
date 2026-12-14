import { dispatchWait, machines, timings, ticketName, type Tray, type Yard, type Side } from './yard';

// Stop with both slips on the rollers. The selected one has just begun
// to sink, and the pawl hasn't released its pin yet.
export function pickupAt(dispatched: number) {
	return dispatched + 7;
}

// For a late ticket, look for an actual contest it lost at the front of its
// line. Prefer the last one that left room for its observed downstream time.
// Only a fresh run can say if the edit would have met the deadline.
export function reviewPickup(yard: Yard, t: Tray) {
	if (t.reason !== 'Late') return t;
	const latest = t.dispatched - (t.end - t.order.at - t.order.limit);
	let first: Tray | undefined;
	let best: Tray | undefined;
	for (const other of yard.trays) {
		if (other.passed !== t.id) continue;
		if (!first || other.dispatched < first.dispatched) first = other;
		if (other.dispatched <= latest && (!best || other.dispatched > best.dispatched)) best = other;
	}
	return best ?? first ?? t;
}

export function dispatchLabel(t?: Tray) {
	if (!t) return 'Turn 1 ready';
	const name = ticketName(t.order, true) + ' #' + t.id;
	return t.turn < 0 ? name + ' · Wheel held' : 'Turn ' + (t.turn + 1) + ' → ' + name;
}

// The shell keeps a raw Yard. Snapshot the pin and the explanation at
// the same clock sample so successive manual steps update together.
export function pickupSnapshot(yard: Yard) {
	const job = yard.routed;
	const available = Number.isFinite(yard.nextPickup);
	const deck = job && job.turn < 0 ? 'Only one deck had work.' : 'Both decks had work.';
	const tip = !available
		? 'Both decks are empty. Resume to follow the last deliveries.'
		: job
			? deck + ' The next contest uses slot ' + (yard.nextTurn + 1) + '.'
			: 'Tap RabbitMQ to take the first tray.';
	return { available, label: dispatchLabel(job), tip };
}

// Home keeps the start of the return leg. Review halfway through packing,
// before a later change to a shelf can disguise what this customer received.
export function handoffAt(t: Tray) {
	return t.start + timings.pack / 2;
}
function edition(version: number) {
	return version > 1 ? 'sealed' : 'original';
}

export function describeTray(yard: Yard, t: Tray) {
	const detail = stageLabel(yard, t);
	if (!yard.level.interval || t.stage === 'done' || t.droppedAt !== undefined || !Number.isFinite(t.dispatched))
		return detail;
	const wait = 'Picked after ' + dispatchWait(t) + ' ms';
	return wait + ' · ' + detail;
}
function stageLabel(yard: Yard, t: Tray) {
	const o = t.order;
	const station = (side: Side) => (side ? 'B' : 'A') + ' · ' + machines[yard.layout.pads[side]];
	if (t.droppedAt !== undefined)
		return 'Dropped · buffer full · ' + (t.landing ? 'B' : 'A') + ' at ' + t.droppedAt + ' ms';
	switch (t.stage) {
		case 'arrive':
			return yard.engine.now < o.at ? 'Waiting at dock' : 'Leaving dock';
		case 'sort':
			return yard.level.interval
				? ticketName(o, true) + ' deck · ' + Math.floor(yard.engine.now - t.start) + ' ms waiting'
				: 'Waiting to dispatch';
		case 'forward':
			if (yard.level.interval) return t.turn < 0 ? 'Only line waiting' : 'Turn ' + (t.turn + 1);
			return 'Routing to ' + station(t.side);
		case 'wait':
			return 'Queued at ' + station(t.landing);
		case 'service': {
			const site = station(t.landing);
			if (yard.layout.pads[t.landing] === 'empty') return site;
			if (o.write) return site + ' · Checking write';
			for (const r of yard.shelves[t.landing])
				if (r.key === o.key) return site + ' · Reading ' + edition(r.version);
			return site + ' · Shelf empty';
		}
		case 'miss':
			return 'Cache miss · B → A';
		case 'fill':
			return 'Refilling · A → B · ' + edition(t.actual);
		case 'return':
			const packed = t.actual ? (o.write ? 'Stored ' : 'Returning ') + edition(t.actual) : 'Empty shelf';
			return station(t.side) + ' · ' + (t.reason || packed);
		case 'done':
			return (
				(t.reason || 'Delivered') +
				' in ' +
				(t.end - o.at) +
				' ms · ' +
				(t.side ? 'B' : 'A') +
				(t.fetched ? ' → A → B' : '') +
				' · ' +
				t.queued +
				' ms waiting' +
				(t.actual ? ' · ' + edition(t.actual) : '')
			);
	}
}
