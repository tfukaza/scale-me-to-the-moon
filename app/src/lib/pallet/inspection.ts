import { machines, timings, type Tray, type Yard, type Side } from './yard';

// Home keeps the start of the return leg. Review halfway through packing,
// before a later change to a shelf can disguise what this customer received.
export function handoffAt(t: Tray) {
	return t.start + timings.pack / 2;
}
function edition(version: number) {
	return version > 1 ? 'sealed' : 'original';
}

export function describeTray(yard: Yard, t: Tray) {
	const o = t.order;
	const station = (side: Side) => (side ? 'B' : 'A') + ' · ' + machines[yard.layout.pads[side]];
	if (t.droppedAt !== undefined)
		return 'Dropped · buffer full · ' + (t.landing ? 'B' : 'A') + ' at ' + t.droppedAt + ' ms';
	switch (t.stage) {
		case 'arrive':
			return yard.engine.now < o.at ? 'Waiting at dock' : 'Leaving dock';
		case 'sort':
			return o.urgent ? 'Waiting on rush deck' : 'Waiting to dispatch';
		case 'forward':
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
