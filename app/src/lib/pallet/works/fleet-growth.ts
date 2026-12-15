import { LinkMigration, migrationTraffic, limits } from '../../campaign/migration-profile';
import { storageSchedule } from '../../campaign/request-schedule';
import { openingCatalog } from '../../factory/link-exchange';
import type { MigrationAction } from '../../game/resources/migration';
import { Ownership, type Strategy } from '../../game/resources/ownership';
import { StorageRun } from '../../game/resources/storage-run';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';
import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { pack } from './fleet-orders';

interface Transfer {
	ring: boolean;
	multiple: boolean;
	fast: boolean;
	replay: number;
	verify: number;
	switchAt: number;
}
type Reading = 'moved' | 'spread' | 'timely' | 'verified' | 'wrong' | 'lost' | 'lease';
export interface GrowthCard extends Fixture<Transfer, Reading> {
	kind: 'growth';
	keys: readonly string[];
	sources: number;
	surge?: number;
	parts?: readonly number[];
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
const pads = deck(['client', 'Readers'], ['app', 'Node.js'], ['store', 'Old disks'], ['store', 'New disk']);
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
	);
	s.mark(
		0,
		3,
		'work',
		1,
		'Planned keys per disk · ' + layout.loads.join(' / ') + '. Spread ' + layout.spread + '.',
		1,
	);
	if (probe)
		s.mark(
			0,
			2,
			'read',
			2,
			probe +
				' moves from disk ' +
				(map.owner(probe, false) + 1) +
				' to disk ' +
				(map.owner(probe, true) + 1) +
				'.',
			1,
		);
}

function blueprint(parts: readonly number[], key: string, version: number) {
	return parts.map((part) => piece(part, key, version));
}

function preview(card: GrowthCard, strategy: Strategy, seed: number) {
	const map = new Ownership(card.sources, strategy),
		layout = map.distribution(card.keys);
	const schedule = storageSchedule({ interval: 100, duration: 5000 }, 90);
	const access = card.keys.slice(0, 12).map((key) => ({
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
	return s.receipt(card.targets, {
		moved: layout.moves.length,
		spread: layout.spread,
		timely: (100 * trial.good) / trial.offered,
		verified: 0,
		wrong: 0,
		lost: 0,
		lease: 8 + 12 * (card.sources + 1),
	});
}

interface Cue {
	at: number;
	action: MigrationAction;
	pad: number;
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
	if (!applied)
		s.mark(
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
		s.mark(
			c.at,
			c.pad,
			loss || !state.checked ? 'drop' : 'reply',
			1,
			'New owners in service. ' + loss + ' missing or stale. ' + (state.checked ? 'Verified.' : 'Unchecked.'),
			3,
		);
	} else
		s.mark(
			c.at,
			c.pad,
			c.action === 'verify' ? 'reply' : 'work',
			2,
			action + ' started. ' + (state.checked ? 'Every key matched.' : state.pending + ' edits pending.'),
		);
}

function move(card: GrowthCard, settings: Transfer, strategy: Strategy, seed: number, surge: number) {
	const trial = new LinkMigration({
		...migrationTraffic,
		strategy,
		seed,
		surge,
		keys: card.keys,
		client: 'input',
		app: 'app',
		wired: true,
		sources: Array.from({ length: card.sources }, (_, i) => 'disk' + i),
		spare: 'spare',
	});
	const s = new Slip(trial.input.duration),
		events = commands(settings);
	const { routing: map, layout } = trial;
	mapMarks(s, map, layout, card.keys);
	const probe = layout.moves[0] ?? card.keys[0];
	const old = map.owner(probe, false),
		next = map.owner(probe, true);
	const destination = next === card.sources ? 3 : 2;
	if (card.parts) {
		const parts = card.parts;
		let sampled = -1;
		trial.onRead = (at, due, key, owner, expected, actual) => {
			const missed = expected !== actual;
			const late = due - at > trial.input.deadline;
			const second = Math.floor(at / 1000);
			// Keep an actual customer read of the moving record and the first
			// broken order. Never substitute the value visible at replay time.
			if (
				(key !== probe || second === sampled) &&
				(!missed || s.focus.has('wrong')) &&
				(!late || s.focus.has('timely'))
			)
				return;
			if (key === probe) sampled = second;
			const end = Math.min(due, s.duration);
			const returned = actual !== undefined && due <= s.duration;
			const text =
				key +
				' · disk ' +
				(owner + 1) +
				(due > s.duration
					? ' still serving at close.'
					: actual === undefined
						? ' had no row.'
						: ' sent v' + actual + ' in ' + (due - at) + ' ms.') +
				(missed ? ' Needed v' + expected + '.' : '');
			const mark = s.mark(end, 0, returned ? 'reply' : 'drop', second, text, 1);
			const wanted = blueprint(parts, key, expected);
			pack(
				mark,
				requestSlip(at, 'Read', 'Blueprint', key),
				wanted,
				returned ? blueprint(parts, key, actual) : [],
				returned ? 'Result' : 'Blocked',
				trial.input.deadline,
			);
			const before = map.owner(key, false);
			const stored = trial.stores[before].get(key);
			if (before !== owner && stored !== undefined) {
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
			if (late && !s.focus.has('timely')) s.focus.set('timely', mark);
			if (!missed && returned && (!s.review || (before !== owner && key === probe))) s.review = { box: mark };
		};
	}
	let previousErrors = 0,
		prior = trial.status(),
		lastVersion = 0,
		sourceVersion = 0,
		index = 0;
	while (!trial.engine.done) {
		const at = trial.engine.now;
		while (events[index]?.at === at) command(s, trial, events[index++]);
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
		const now = trial.engine.now;
		const state = trial.status();
		const original = trial.stores[old].get(probe) ?? 0;
		const replica = trial.stores[next].get(probe) ?? 0;
		if (original !== sourceVersion) {
			s.mark(
				now,
				2,
				'write',
				2,
				probe + ' on disk ' + (old + 1) + ' · version ' + original,
				1,
				undefined,
				original,
			);
			sourceVersion = original;
		}
		if (replica !== lastVersion) {
			const routed = state.switched;
			s.mark(
				now,
				destination,
				routed ? 'write' : 'copy',
				2,
				probe + ' on disk ' + (next + 1) + ' · version ' + replica,
				routed ? 1 : destination === 3 ? 2 : undefined,
				undefined,
				replica,
			);
			lastVersion = replica;
		}
		if (state.copied !== prior.copied && (now % 1000 === 0 || state.copied === state.total)) {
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
				state.metrics['On time (%)'].toFixed(1) +
					'% timely so far. ' +
					bad +
					(card.parts ? ' wrong blueprints. ' : ' wrong redirects. ') +
					(state.switched ? 'New map.' : 'Old map.'),
				1,
			);
			previousErrors = bad;
		}
		prior = state;
	}
	const m = trial.stats();
	return s.receipt(card.targets, {
		moved: m['Records moved'],
		spread: m['Spread (records)'],
		timely: m['On time (%)'],
		verified: m['Verified before rush'],
		wrong: m['Wrong redirects'],
		lost: m['Lost updates'],
		lease: 8 + 12 * (trial.input.sources.length + Number(trial.input.spare !== undefined)),
	});
}

export function growthRun(card: GrowthCard, pins: readonly number[], seed: number) {
	const settings = fit<Transfer>(
		{ ring: false, multiple: false, fast: false, replay: 0, verify: 0, switchAt: 0 },
		card.sockets,
		pins,
	);
	const strategy = settings.ring ? (settings.multiple ? 'virtual' : 'ring') : 'modulo';
	return card.surge === undefined
		? preview(card, strategy, seed)
		: move(card, settings, strategy, seed, card.surge);
}
