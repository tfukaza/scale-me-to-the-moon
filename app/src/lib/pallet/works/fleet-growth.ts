import { LinkMigration, migrationTraffic, limits } from '../../campaign/migration-profile';
import { storageSchedule } from '../../campaign/request-schedule';
import { openingCatalog } from '../../factory/link-exchange';
import type { MigrationAction, MigrationRead } from '../../game/resources/migration';
import { ClientAgent, type ClientReading } from '../../game/resources/client';
import { missedDeadline } from '../../game/resources/deadline';
import { Ownership, position, type Strategy } from '../../game/resources/ownership';
import { StorageRun } from '../../game/resources/storage-run';
import { DiskJournal } from './disk-bank';
import { messageHopMs } from '../../game/traffic';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';
import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { pack } from './fleet-orders';
import { ownerMap, probeStock, trackOwners, type OwnershipReplay } from './ownership-board';
import type { Application, Fitted, Mark } from './types';

export interface Transfer {
	marker?: number;
	ring: boolean;
	multiple: boolean;
	fast: boolean;
	replay: number;
	verify: number;
	switchAt: number;
}
type Reading = 'moved' | 'assigned' | 'spread' | 'timely' | 'verified' | 'wrong' | 'lost' | 'lease';
export interface GrowthCard extends Fixture<Transfer, Reading> {
	kind: 'growth';
	keys: readonly string[];
	sources: number;
	surge?: number;
	/** Reads per migration interval, before and during the rush. */
	reads?: readonly [number, number];
	parts?: readonly number[];
	readers?: readonly { id: string; name: string }[];
	/** Owner controls bind each marker to its source independently of socket order. */
	markerStops?: readonly number[];
}
const keys = openingCatalog().map((r) => r.code);
const pin = mount<Transfer>();
const ownership = [
	pin(
		1,
		'ring',
		'Owner wheel',
		'Remainder divides a hash by the number of disks. On a ring the next clockwise marker owns the key.',
		[
			['Remainder', false],
			['Ring', true],
		],
	),
	pin(
		3,
		'multiple',
		'Ring markers',
		'When the ring is fitted, give the new disk one range or a short range beside each old owner. Its markers share a queue.',
		[
			['One', false],
			['Per owner', true],
		],
	),
];
const tape = [
	...ownership,
	pin(
		2,
		'fast',
		'Copy at 1 s',
		'Start a snapshot copy at one second. Each key needs a source read and destination write on the same disks serving visitors.',
		[
			['3 per tick', false],
			['12 per tick', true],
		],
	),
	pin(
		3,
		'replay',
		'Replay edits',
		'Start replay only after the snapshot arrives. Later edits then reach both owners. Commands run once.',
		positions([3, 6, 9, 12, 17], ' s'),
	),
	pin(
		3,
		'verify',
		'Check copies',
		'Compare all destination versions at this instant. Replay work in flight prevents verification.',
		positions([4, 7, 10, 14, 19], ' s'),
	),
	pin(
		1,
		'switchAt',
		'Switch reads',
		'Send all new traffic to the new owners. This can expose missing rows even if the copy later finishes.',
		positions([5, 8, 11, 16, 23], ' s'),
	),
];
const pads = deck(['client', 'Readers'], ['app', 'Server platform', 'nodejs'], ['store', 'Old disks'], ['store', 'New disk']);
const movement: GrowthCard['targets'] = [['moved', 'Keys moved', limits.moved, true]];
const balanced: GrowthCard['targets'] = [...movement, ['spread', 'Load spread', limits.spread, true]];
function liveTargets(sources: number): GrowthCard['targets'] {
	return [
		...balanced,
		['timely', 'Within 200 ms', limits.onTime, false, '%'],
		['verified', 'Verified switch by rush', 1],
		['wrong', 'Wrong redirects', 0, true],
		['lost', 'Missing or stale at switch', 0, true],
		['lease', 'Lease', 8 + 12 * (sources + 1), true, '$/hr'],
	];
}
export const growthCards: GrowthCard[] = [
	{
		kind: 'growth',
		id: 'hash-ring',
		goal: 1,
		title: 'One new disk',
		keys,
		sources: 4,
		pads,
		sockets: tape,
		start: [0, 0, 0, 0, 1, 1],
		targets: movement,
		brief:
			'Four disks hold 800 links. Fit a fifth. Compare how many old links change owner before routing visitors. Each trial starts on its own four-disk map. The copy timer is parked during previews.',
		lesson:
			'A changed divisor can redirect even unrelated keys. Consistent hashing moves only the arcs taken by new markers. Check where the first moved link used to live.',
	},
	{
		kind: 'growth',
		id: 'hash-ring',
		goal: 2,
		title: 'Busy neighbors',
		keys,
		sources: 4,
		pads,
		sockets: tape,
		start: [1, 0, 0, 0, 1, 1],
		targets: balanced,
		brief:
			'The busiest disk holds far more links than its neighbors. Reduce the difference between largest and smallest without moving too many records. The copy timer is parked during previews.',
		lesson:
			'Several markers on one disk are virtual nodes. Spreading the new ranges can balance record counts. A single hot key still has one owner.',
	},
	{
		kind: 'growth',
		id: 'hash-ring',
		goal: 3,
		title: 'Moving day',
		keys,
		sources: 4,
		surge: 22000,
		pads,
		sockets: tape,
		start: [1, 1, 0, 0, 1, 1],
		targets: liveTargets(4),
		brief:
			'The fifth disk is wired. The snapshot starts at 1 s. Edits continue each second during the copy. Program replay, verification and cutover before demand jumps at 22 s.',
		lesson:
			'A snapshot freezes earlier versions. Bring the destination up to date, mirror further writes and verify before sending it traffic.',
	},
	{
		kind: 'growth',
		id: 'growing-pains',
		goal: 1,
		title: 'Premiere countdown',
		keys,
		sources: 3,
		surge: 18000,
		pads,
		sockets: tape,
		start: [0, 0, 1, 1, 2, 4],
		targets: liveTargets(3),
		brief:
			'Three disks and one spare serve a broadcaster. The copy starts at 1 s and shares the visitor queues. Get the new map verified and serving by 18 s.',
		lesson:
			'Check the destination version and queue together. A copy can arrive sooner while blocking readers. A correct switch can also miss the premiere.',
	},
];

function mapMarks(
	s: Slip,
	map: Ownership,
	layout: ReturnType<Ownership['distribution']>,
	keys: readonly string[],
) {
	const probe = layout.moves[0];
	s.mark(
		0,
		1,
		'read',
		0,
		keys.length + ' keys on ' + map.count + ' disks. ' + layout.moves.length + ' will change owner.',
	).notice = 'summary';
	s.mark(
		0,
		3,
		'work',
		1,
		'Planned keys per disk · ' + layout.loads.join(' / ') + '. Spread ' + layout.spread + '.',
		1,
	).notice = 'summary';
	if (probe)
		s.mark(
			0,
			2,
			'read',
			probeStock,
			probe +
				' moves from disk ' +
				(map.owner(probe, false) + 1) +
				' to disk ' +
				(map.owner(probe, true) + 1) +
				'.',
			1,
		).notice = 'summary';
}

function blueprint(parts: readonly number[], key: string, version: number) {
	return parts.map((part) => piece(part, key, version));
}

function banks(sources: string[], spare: string, duration: number) {
	const journal = new DiskJournal(duration);
	const fitted: Fitted[] = [{}, {}, { diskBank: journal.bank(sources) }, { diskBank: journal.bank([spare], true) }];
	return { journal, fitted };
}

/** Keep the same sample as the player changes a boundary. Prefer one
 * stamp that moves at the first stop and one that always stays per disk. */
function sampleKeys(keys: readonly string[], map: Ownership, stops?: readonly number[]) {
	if (!stops) return keys.slice(0, 12);
	const first = Math.min(...stops.filter(x => x > 0));
	const last = Math.max(...stops);
	const groups = Array.from({ length: map.count }, () => new Map<number, string>());
	for (const key of keys) {
		const i = map.owner(key, false);
		const fraction = position(key) * map.count - i || 1;
		const range = fraction > last || fraction < 0 ? 1 : fraction <= first ? 0 : 2;
		if (!groups[i].has(range)) groups[i].set(range, key);
	}
	const sample = new Set<string>();
	for (const range of [0, 1, 2]) for (const group of groups) {
		const key = group.get(range);
		if (key !== undefined && sample.size < 12) sample.add(key);
	}
	for (const key of keys) {
		if (sample.size === 12) break;
		sample.add(key);
	}
	return [...sample];
}

function preview(card: Application<GrowthCard>, strategy: Strategy, seed: number, markers?: number[]) {
	const map = new Ownership(card.sources, strategy, markers),
		layout = map.distribution(card.keys);
	const schedule = storageSchedule({ interval: 100, duration: 5000 }, 90);
	const { journal, fitted } = banks(Array.from({ length: card.sources }, (_, i) => String(i)), String(card.sources), schedule.duration);
	const sample = sampleKeys(card.keys, map, card.markerStops);
	const board = markers && card.markerStops ? ownerMap(map, layout, card.markerStops, markers, card.keys) : undefined;
	if (board) board.samples = [];
	const access = sample.map((key) => ({
		store: String(map.owner(key, true)),
		request: key,
		result: key,
		valid: true,
		work: 12,
	}));
	const trial = new StorageRun(access, 'input', 'app', schedule, seed),
		s = new Slip(schedule.duration);
	mapMarks(s, map, layout, card.keys);
	const labels = new Map<number, ReturnType<typeof requestSlip>>();
	const routes = new Map(access.map((req) => [req.request, req]));
	// Sample the real traffic before its bounded retention window passes.
	for (let start = 0; start < s.duration; start += 1000) {
		trial.engine.advanceTo(start + 1000);
		journal.capture(trial.engine.traffic);
		for (const leg of trial.engine.traffic.legs) {
			if (leg.t0 < start || leg.t0 >= start + 1000) continue;
			if (leg.from === 'input') {
				const key = String(leg.key);
				if (!leg.reply) {
					s.mark(leg.t1, 1, 'read', leg.id, 'Reader requested ' + leg.key + '.', 0);
					if (card.parts) labels.set(leg.id, requestSlip(leg.t0, 'Read', 'Blueprint', key));
					continue;
				}
				const mark = s.mark(leg.t1, 0, 'reply', leg.id, 'Reader received ' + leg.key + '.', 1);
				const request = labels.get(leg.id);
				if (request && card.parts) {
					labels.delete(leg.id);
					const old = map.owner(key, false);
					const row = routes.get(key)!;
					const dest = Number(row.store);
					board?.samples?.push({ key, from: old, to: dest, position: position(key),
						start: request.at, end: mark.at, mark });
					mark.text =
						key +
						' · disk ' +
						(old + 1) +
						(old === dest ? ' keeps it.' : ' → disk ' + (dest + 1) + ' in the preview.');
					pack(
						mark,
						request,
						blueprint(card.parts, key, 1),
						leg.lost || !row.valid ? [] : blueprint(card.parts, row.result, 1),
						'Result',
						schedule.deadline,
					);
					if (!s.review || old !== dest) {
						s.review = { box: mark, note: 'Blueprint counts · ' + layout.loads.join(' / ') };
						s.focus.set('moved', mark);
						s.focus.set('spread', mark);
					}
				}
				continue;
			}
			const owner = Number(leg.to),
				disk = owner === card.sources ? 3 : 2;
			if (leg.reply)
				s.mark(leg.t1, 1, 'reply', leg.id, 'Disk ' + (owner + 1) + ' returned ' + leg.key + '.', disk);
			else
				s.mark(
					leg.t1,
					disk,
					'read',
					leg.id,
					'After expansion, ' + leg.key + ' routes to disk ' + (owner + 1) + '.',
					1,
				);
		}
	}
	const receipt = s.receipt(card.targets, {
		assigned: layout.loads[map.count],
		moved: layout.moves.length,
		spread: layout.spread,
		timely: (100 * trial.good) / trial.offered,
		verified: 0,
		wrong: 0,
		lost: 0,
		lease: 8 + 12 * (card.sources + 1),
	}, fitted);
	if (board) receipt.ownership = board;
	return receipt;
}

interface Cue {
	at: number;
	action: MigrationAction;
	pad: number;
}

// The same revision shown on the owner map travels through the service
// floor's two real hops. Keep a mirrored edit distinct from a snapshot row.
function transferMarks(s: Slip, { live, probe, fractions }: OwnershipReplay) {
	if (!live || !probe) return;
	const { key, from, stockKey } = probe;
	const delivered = new Set<number>();
	for (const row of live.transfers) {
		if (row.key !== key) continue;
		delivered.add(row.end);
		s.mark(row.read, 1, 'reply', stockKey, key + ' · disk ' + (from + 1) + ' sent v' + row.version, 2, undefined, row.version);
		const label = row.snapshot ? 'Snapshot' : 'Replay';
		const m = s.mark(row.end, 3, 'copy', stockKey, label + ' · ' + key + ' arrived. Disk ' + (fractions.length + 1) +
			' holds v' + row.stored + '.', 1, undefined, row.stored);
		m.departed = row.read;
		m.arrived = row.read + messageHopMs;
	}
	let source, destination;
	for (const r of live.readings) {
		if (source !== r.source && r.source !== undefined)
			s.mark(r.at, 2, 'write', stockKey, key + ' · disk ' + (from + 1) + ' holds v' + r.source, undefined, undefined, r.source);
		if (destination !== r.destination && r.destination !== undefined && !delivered.has(r.at))
			s.mark(r.at, 3, 'write', stockKey, key + ' · disk ' + (fractions.length + 1) + ' holds v' + r.destination, undefined, undefined, r.destination);
		source = r.source;
		destination = r.destination;
	}
}
function commands(settings: Transfer): Cue[] {
	const events: Cue[] = [
		{ at: 1000, action: settings.fast ? 'fast' : 'copy', pad: 2 },
		{ at: settings.replay * 1000, action: 'catch', pad: 3 },
		{ at: settings.verify * 1000, action: 'verify', pad: 3 },
		{ at: settings.switchAt * 1000, action: 'switch', pad: 1 },
	];
	return events.sort((a, b) => a.at - b.at);
}

function command(s: Slip, trial: LinkMigration, c: Cue) {
	const applied = trial.command({ type: c.action });
	const state = trial.status();
	const action = {
		copy: 'Snapshot at 3 keys per tick',
		fast: 'Snapshot at 12 keys per tick',
		catch: 'Replay edits',
		verify: 'Check versions',
		switch: 'Switch owners',
	}[c.action];
	let mark: Mark;
	if (!applied)
		mark = s.mark(
			c.at,
			c.pad,
			'drop',
			0,
			action +
				' could not run. ' +
				state.phase +
				' · ' +
				state.copied +
				'/' +
				state.total +
				' copied, ' +
				state.pending +
				' edits pending.',
		);
	else if (c.action === 'switch') {
		const loss = state.metrics['Lost updates'];
		mark = s.mark(
			c.at,
			c.pad,
			loss || !state.checked ? 'drop' : 'reply',
			1,
			'New owners in service. ' + loss + ' missing or stale. ' + (state.checked ? 'Verified.' : 'Unchecked.'),
			3,
		);
		if (state.checked && c.at > trial.input.surge) {
			mark.diagnosis = { pad: c.pad,
				summary: 'Switched at ' + c.at / 1000 + ' s · rush at ' + trial.input.surge / 1000 + ' s' };
		}
	} else
		mark = s.mark(
			c.at,
			c.pad,
			c.action === 'verify' ? 'reply' : 'work',
			2,
			action + ' started. ' + (state.checked ? 'Every key matched.' : state.pending + ' edits pending.'),
		);
	mark.notice = 'command';
	if (!s.focus.has('verified') && (!applied || c.action === 'switch' && (!state.checked || c.at > trial.input.surge)))
		s.focus.set('verified', mark);
	return { applied, mark };
}

/** Keep the router's measured crossings separate from the one customer
 * verdict. A reserved read can still be waiting when the run closes. */
function readRoute(activity: Mark[], trip: MigrationRead, disk: number, close: number, outcome: Mark) {
	const { id: key, at, app, arrived, end, returned, delivered } = trip;
	const text = trip.key + ' · disk ' + (trip.owner + 1);
	activity.push(
		{ key, text: 'Read ' + trip.key, op: 'read', from: 0, pad: 1, departed: at, at: app },
		{ key, text, op: 'read', from: 1, pad: disk, departed: app, at: arrived },
	);
	if (end >= close) return;
	const stage = trip.actual === undefined ? 'Blocked' : 'Result';
	activity.push({ key, text, op: 'reply', stage, from: disk, pad: 1, departed: end, at: returned });
	if (returned >= close) return;
	if (delivered < close) {
		outcome.from = 1;
		outcome.departed = returned;
	} else {
		// The last hop is in flight at close. Its eventual arrival is not a
		// response received by the customer in this run.
		activity.push({ key, text, op: 'reply', stage, from: 1, pad: 0, departed: returned, at: delivered });
	}
}

function move(card: Application<GrowthCard>, settings: Transfer, strategy: Strategy, seed: number, surge: number, markers?: number[]) {
	const sources = Array.from({ length: card.sources }, (_, i) => 'disk' + i);
	const spare = 'spare';
	const { journal, fitted } = banks(sources, spare, migrationTraffic.duration);
	const trial = new LinkMigration({
		...migrationTraffic,
		reads: card.reads ?? migrationTraffic.reads,
		strategy,
		markers,
		seed,
		surge,
		keys: card.keys,
		client: 'input',
		app: 'app',
		wired: true,
		sources, spare,
	});
	const s = new Slip(trial.input.duration),
		events = commands(settings);
	const { routing: map, layout } = trial;
	const board = markers && card.markerStops ? ownerMap(map, layout, card.markerStops, markers, card.keys) : undefined;
	const record = board && trackOwners(board, trial);
	mapMarks(s, map, layout, card.keys);
	const probe = layout.moves[0] ?? card.keys[0];
	const old = map.owner(probe, false),
		next = map.owner(probe, true);
	const destination = next === card.sources ? 3 : 2;
	const clients: ClientReading[] = [];
	const activity: Mark[] = [];
	if (card.parts) {
		const parts = card.parts;
		const readers = card.readers?.map(customer => ({ customer, agent: new ClientAgent(customer.id) }));
		// The clock closes before events exactly on its boundary. Keep a
		// reserved reply distinct from both an overdue and a delivered one.
		function unfinished(trip: MigrationRead) {
			if (trip.arrived >= s.duration) return 'request in flight at close';
			if (trip.start >= s.duration) return 'queued at close';
			if (trip.end >= s.duration) return 'still reading at close';
			if (trip.returned >= s.duration) return 'reply to router in flight at close';
			if (trip.delivered === s.duration) return 'last hop ends at close, outside this run';
			return 'reply to reader in flight at close';
		}
		let sampled = -1;
		let firstPickup = true;
		trial.onRead = (at, delivered, key, owner, expected, actual, trip) => {
			const reader = readers?.length && trip.probe !== undefined ? readers[trip.probe % readers.length] : undefined;
			const due = at + trial.input.deadline;
			const arrived = delivered < s.duration;
			const missed = arrived && expected !== actual;
			const end = Math.min(delivered, s.duration);
			const late = missedDeadline(end, due);
			const second = Math.floor(at / 1000);
			// Keep the regular crews' actual probe requests and the first
			// broken order. Other readers still contribute to the full grade.
			if (
				!reader &&
				(key !== probe || second === sampled) &&
				(!missed || s.focus.has('wrong')) &&
				((arrived && !late) || s.focus.has('timely'))
			)
				return;
			if (key === probe) sampled = second;
			const returned = actual !== undefined && arrived;
			const who = reader ? reader.customer.name + ' · ' : '';
			const pending = arrived ? undefined : unfinished(trip) + (late ? ' · ' + (end - due) + ' ms overdue' : '');
			const text =
				who + key +
				' · disk ' +
				(owner + 1) +
				(pending
					? ' · ' + pending + '.'
					: actual === undefined
						? ' had no row.'
						: ' sent v' + actual + ' in ' + (delivered - at) + ' ms.') +
				(missed ? ' Needed v' + expected + '.' : '');
			const mark = s.mark(end, 0, returned ? 'reply' : 'drop', trip.id, text);
			readRoute(activity, trip, owner === card.sources ? 3 : 2, s.duration, mark);
			const wanted = blueprint(parts, key, expected);
			pack(
				mark,
				{ ...requestSlip(at, 'Read', 'Blueprint', key), recipient: reader?.customer.name },
				wanted,
				returned ? blueprint(parts, key, actual) : [],
				returned ? 'Result' : 'Blocked',
				trial.input.deadline,
			);
			board?.live?.visits.push({ ...trip, due, customer: reader?.customer, mark });
			if (reader) {
				const visit = reader.agent.begin(at, { due });
				if (arrived) visit.finish(delivered, !missed);
				else visit.close(s.duration);
				const question = 'Send me ' + key + ' v' + expected + ' within ' + trial.input.deadline + ' ms.';
				const answer = !arrived ? 'I was still waiting when the run ended.'
					: !returned ? 'My blueprint was missing.'
					: 'I got v' + actual + (missed ? ' instead of v' + expected : late ? ' too late' : '') + '.';
				clients.push(visit.reading(reader.customer.name, question, answer, answer));
			}
			if (pending || missed || late) {
				const issue = pending ?? (!returned ? 'missing'
					: missed ? 'v' + actual + ' · need v' + expected : delivered - due + ' ms late');
				mark.diagnosis = { pad: owner === card.sources ? 3 : 2,
					summary: who + key + ' · disk ' + (owner + 1) + ' · ' + issue };
			}
			const before = map.owner(key, false);
			const stored = trial.stores[before].get(key);
			if (trip.start < s.duration && before !== owner && stored !== undefined) {
				const oldParts = blueprint(parts, key, stored);
				mark.input = {
					label: 'Old owner',
					text: 'Disk ' + (before + 1) + ' held v' + stored + ' at lookup.',
					order: inspectOrder(oldParts, oldParts).order,
				};
			}
			if (missed && !s.focus.has('wrong')) {
				s.focus.set('wrong', mark);
				s.focus.set('lost', mark);
				s.focus.set('verified', mark);
			}
			if (pending || late) {
				// Prefer a late delivery the player can also find in Customers.
				const first = s.focus.get('timely');
				if (!first || (reader && returned && !missed && !first.request?.recipient)) s.focus.set('timely', mark);
			}
			if (!missed && returned) {
				const pickup = firstPickup && before !== owner && key === probe;
				if (!s.review || pickup) s.review = { box: mark };
				if (pickup) firstPickup = false;
			}
		};
	}
	let previousErrors = 0,
		prior = trial.status(),
		lastVersion = 0,
		sourceVersion = 0,
		index = 0;
	while (!trial.engine.done) {
		const at = trial.engine.now;
		while (events[index]?.at === at) {
			const cue = events[index++];
			const { applied, mark } = command(s, trial, cue);
			record?.(cue.action, applied, mark);
		}
		if (at === surge)
			s.mark(
				at,
				0,
				'read',
				1,
				'Demand rises to ' + trial.input.reads[1] + ' visits per 100 ms.',
				undefined,
				s.duration,
			);
		trial.engine.advanceTo(at + trial.input.interval);
		journal.capture(trial.engine.traffic);
		const now = trial.engine.now;
		const state = trial.status();
		const original = trial.stores[old].get(probe) ?? 0;
		const replica = trial.stores[next].get(probe) ?? 0;
		if (!board && original !== sourceVersion) {
			s.mark(
				now,
				2,
				'write',
				probeStock,
				probe + ' on disk ' + (old + 1) + ' · version ' + original,
				1,
				undefined,
				original,
			);
			sourceVersion = original;
		}
		if (!board && replica !== lastVersion) {
			const routed = state.switched;
			s.mark(
				now,
				destination,
				routed ? 'write' : 'copy',
				probeStock,
				probe + ' on disk ' + (next + 1) + ' · version ' + replica,
				routed ? 1 : destination === 3 ? 2 : undefined,
				undefined,
				replica,
			);
			lastVersion = replica;
		}
		if (!board && state.copied !== prior.copied && (now % 1000 === 0 || state.copied === state.total)) {
			s.mark(
				now,
				3,
				'copy',
				1,
				state.copied +
					'/' +
					state.total +
					' arrived. ' +
					state.pending +
					' edits pending. New disk backlog ' +
					trial.depth(card.sources) +
					'.',
				2,
			);
		}
		if (now % 1000 === 0) {
			const bad = state.metrics['Wrong redirects'];
			s.mark(
				now,
				0,
				bad > previousErrors ? 'drop' : 'reply',
				0,
				Number(state.metrics['On time (%)'].toFixed(2)) +
					'% timely so far. ' +
					bad +
					(card.parts ? ' wrong blueprints. ' : ' wrong redirects. ') +
					(state.switched ? 'New map.' : 'Old map.'),
				1,
			).notice = 'summary';
			previousErrors = bad;
		}
		prior = state;
	}
	// Different disks can start in a different order from the readers'
	// requests. Keep the navigation strip in issue order even under load.
	if (board) {
		board.live?.visits.sort((a, b) => a.at - b.at || a.id - b.id);
		transferMarks(s, board);
	}
	const m = trial.stats();
	const receipt = s.receipt(card.targets, {
		assigned: layout.loads[map.count],
		moved: board?.moved ?? m['Records moved'],
		spread: m['Spread (records)'],
		timely: m['On time (%)'],
		verified: m['Verified before rush'],
		wrong: m['Wrong redirects'],
		lost: m['Lost updates'],
		lease: 8 + 12 * (trial.input.sources.length + Number(trial.input.spare !== undefined)),
	}, fitted);
	if (board) receipt.ownership = board;
	if (activity.length) {
		for (const m of receipt.marks) if (m.pad === 1) activity.push(m);
		fitted[1].activity = activity.sort((a, b) => a.at - b.at);
	}
	if (clients.length) receipt.clients = clients.sort((a, b) => a.start - b.start);
	return receipt;
}

export function growthRun(card: Application<GrowthCard>, pins: readonly number[], seed: number) {
	const settings = fit<Transfer>(
		{ ring: false, multiple: false, fast: false, replay: 0, verify: 0, switchAt: 0 },
		card.sockets,
		pins,
	);
	const markers = card.markerStops && new Array<number>(card.sources);
	if (markers) {
		for (const [i, port] of card.sockets.entries()) {
			if (typeof port.ownerControl === 'number') markers[port.ownerControl] = port.parts[pins[i]].marker!;
		}
		for (const cut of markers) if (!Number.isFinite(cut)) throw new Error('Missing ownership marker');
	}
	const strategy = markers ? 'ring' : settings.ring ? (settings.multiple ? 'virtual' : 'ring') : 'modulo';
	return card.surge === undefined
		? preview(card, strategy, seed, markers)
		: move(card, settings, strategy, seed, card.surge, markers);
}
