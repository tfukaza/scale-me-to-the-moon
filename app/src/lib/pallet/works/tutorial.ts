// These are invitations to experiment on live boards. Only the measured
// customer outcomes decide whether the practice build clears a lesson.
import { campaign } from './course';
import { cronLab, extras, type Shift } from './catalog';
import { deckTiles } from './placement';
import { platformsFor, toolAt } from './platform';
import type { Layout, Tool } from './construction';
import type { Mark } from './types';

export interface Cue {
	text: string;
	target?: string;
	fitting?: boolean;
	wire?: number;
}
export interface Bench {
	pins: readonly number[];
	selection?: string;
	aiming?: boolean;
	core?: number;
	lead: number;
	tool?: Tool;
	layout?: Layout;
	stock?: boolean;
	slot: number;
	selected: number;
	ran: boolean;
	attempted: boolean;
}
export interface Lesson extends Shift {
	topic: string;
	guide: (bench: Bench) => Cue;
	watch: (mark?: Mark) => string;
}
function practice(
	key: string,
	topic: string,
	guide: (bench: Bench, board: Shift) => Cue,
	watch: string | Lesson['watch'],
	recover?: (bench: Bench) => Cue | undefined,
): Lesson {
	const board =
		cronLab.find((s) => s.key === key) ?? campaign.find((s) => s.key === 'kits/' + key.replace('/extra', ''));
	const source = board && (key.endsWith('/extra') ? extras.get(board) : board);
	if (!source) throw new Error('Missing tutorial board ' + key);
	// Separate practice identities also keep optional shifts off the campaign navigation path.
	return {
		...source,
		bonus: false,
		topic,
		guide(bench) {
			const { layout, tool, lead } = bench;
			const { pads, sockets } = source.card;
			if (tool === 'remove')
				return cue('Tap a building or the mark on a cable. Tap Remove again to cancel.', '[data-remove]');
			const absent = layout?.indexOf(null) ?? -1;
			// A mounted tool already runs these jobs. Let the player try
			// that arrangement before suggesting a separate worker.
			const local = pads[absent]?.kind === 'worker' &&
				sockets.some((s, i) => s.local && s.local.value === bench.pins[i]);
			if (absent >= 0 && (!local || typeof tool === 'number')) {
				const building = typeof tool === 'number' ? tool : absent;
				const label = pads[building].name;
				if (tool === building) {
					const tip = pads[building].kind === 'client'
						? 'Move along the deck edge. Click the green outline to place the dock.'
						: 'Place ' + label + ' on the deck. Move the outline to choose a spot.';
					return cue(tip, '[data-foundation="' + building + '"]');
				}
				return cue('Choose ' + label + ' from the construction tray.', '[data-build="' + building + '"]');
			}
			let step = guide(bench, source);
			// A recovery can itself require a building or a new fiber.
			if (bench.ran && (step.target === '.transport .play' || step.target === '.transport .finish'))
				step = recover?.(bench) ?? reset();
			if (step.wire !== undefined) {
				const { pad: a, jack: b } = sockets[step.wire];
				if (b === undefined) return reset();
				if (tool !== 'fiber') return cue(step.text, '[data-fiber]');
				if (lead < 0) return cue('Start the fiber at ' + pads[a].name + '.', pad(a));
				if (lead !== a && lead !== b) return cue('Release this end to start again.', pad(lead));
				const end = lead === a ? b : a;
				return cue('Finish the fiber at ' + pads[end].name + '.', pad(end));
			}
			if (tool === 'fiber') return cue('Put the fiber tool away.', '[data-fiber]');
			if (
				bench.stock === false &&
				(step.target?.startsWith('[data-module-') || step.target?.startsWith('[data-stamp=') || step.target === '[data-reply]')
			)
				return cue('Click ' + pads[1].name + ' to open its module tray.', pad(1));
			return step;
		},
		watch: typeof watch === 'string' ? () => watch : watch,
	};
}

const cue = (text: string, target?: string): Cue => ({ text, target });
const run = (text: string) => cue(text, '.transport .play');
const finish = (text: string) => cue(text, '.transport .finish');
const reset = () => cue('Try a different layout, or restore the starting build here.', '[data-reset]');
const pad = (i: number) => '[data-pad="' + i + '"]';
const bay = (i: number, tile: number) => '[data-module-pad="' + i + '"][data-tile="' + tile + '"]';
const connect = (wire: number, text: string): Cue => ({ text, wire });
function tool(b: Bench, name: string, tile: number, pick: string, fit: string) {
	if (b.selection?.includes('/') && b.selection !== '1/' + tile) {
		const [host, position] = b.selection.split('/').map(Number);
		return cue('Tap the selected bay again to put it down.', bay(host, position));
	}
	return b.selection === name ? cue(fit, bay(1, tile)) : cue(pick, '[data-module-part="' + name + '"]');
}
function socket(b: Bench, machine: number, index: number, text: string, part?: number) {
	if (b.selected !== machine) return cue(text, pad(machine));
	const target =
		b.slot !== index
			? '[data-slot="' + index + '"]'
			: part === undefined
				? '.choices button'
				: '[data-part="' + part + '"]';
	return { text, target, fitting: true };
}
const swivel = (b: Bench, host: number, text: string) =>
	b.selection === '1/1'
		? cue(text, pad(host))
		: cue('Select the package Router on the right of NGINX.', bay(1, 1));

function first(b: Bench) {
	const [dock, db, store, clone, gate] = b.pins;
	if (!dock) return connect(0, 'Pick Fiber to link the dock to Node.js. Remove clears a building or cable.');
	if (!db) return connect(1, 'Use Fiber again for PostgreSQL. Each hop takes 4 ms at any length.');
	if (!gate) return cue('A write can commit with no reply. Reopen the front return gate.', '[data-reply]');
	if (!store)
		return tool(
			b,
			'Store',
			0,
			'Echo sends cargo straight back. Pick Store to save the nozzle.',
			'Fit Store on the left. Loaded pallets enter this bay.',
		);
	if (!clone) {
		if (!b.ran) return run('Test Store at 1×. Can Echo fill the two empty pallets?');
		return tool(
			b,
			'Clone',
			1,
			'Echo returned an empty pallet. Pick Clone to read the saved kit.',
			'Fit Clone on the right. Reads leave the original on the shelf.',
		);
	}
	return run('Watch one save receipt and two copies return to the dock.');
}
function firstTrip(mark?: Mark) {
	if (mark?.stage === 'Save receipt' && mark.slip) return 'Rae has a receipt. The next pallet asks for a copy.';
	if (mark?.loss) return 'The packet was lost. Check the fiber at the flash.';
	if (mark?.op === 'drop') return 'The empty pallet came back without its part. Watch the right bay.';
	if (mark?.op === 'reply') return 'Follow the return strand to the crane. Each reply clears a ticket.';
	if (mark?.op === 'read') return 'An empty pallet requests the saved kit. Watch the right bay.';
	return 'The loaded pallet carries the update. The dock keeps its ticket until the reply.';
}
function previews(b: Bench) {
	const [mounted, floors, workers, subscribed, speed] = b.pins;
	const slower = cue('Bring CPU speed back to 1× to free up rent.', '[data-decrease="4"]');
	if (mounted) {
		if (b.selected === 0) return {
			fitting: true,
			...(b.aiming
				? cue('Lift Blender off the highlighted seat. Previews will go to RabbitMQ.', '[data-local-seat="0"]')
				: cue('Select Blender − to move preview work off this CPU.', '[data-local-part="blender"]')),
		};
		// Respect a player exploring the equally valid parallel build.
		if (floors && !workers) {
			if (speed) return slower;
			if (floors === 1) return cue('One more floor can start a third request alongside the others.', '[data-increase="1"]');
			return run('Three floors share the host. Watch lookups start while Blender is busy.');
		}
		if (workers || subscribed)
			return cue('The mounted Blender still takes every preview. Open Node.js to send jobs to the queue.', pad(0));
		if (!speed && !b.attempted) return run('Blender needs 500 ms. Can the same CPU serve a lookup in 80 ms?');
		if (speed < 2) return cue('Try a 3× CPU. Each job gets faster on the same floor.', '[data-increase="4"]');
		if (!b.ran) return finish('Still one floor. Check how long the first lookup waits.');
		return cue('Add floors for parallel work, or open Node.js to move Blender to a worker.', pad(0));
	}
	if (speed) return slower;
	if (floors) return cue('Use one floor for lookups. Spend the rest on workers.', '[data-decrease="1"]');
	if (!workers) return cue('Rent a Blender slot to take one queued preview at a time.', '[data-increase="2"]');
	if (!subscribed) return connect(3, 'Subscribe Blender to RabbitMQ with Fiber.');
	if (workers === 1) return b.ran
		? cue('The last preview missed its deadline. Add a second worker slot.', '[data-increase="2"]')
		: run('Lookups have a free CPU. Can one worker finish every preview in time?');
	return run('Watch the two slots take previews while Node.js serves lookups.');
}
function spread(b: Bench, board: Shift) {
	const workers = b.pins.slice(0, 3);
	const paired = workers.indexOf(2);
	const stacked = workers.indexOf(3);
	const live = workers.filter(Boolean).length;
	const well = (i: number, tile: number) =>
		'[data-core-pad="' + board.card.sockets[i].pad + '"][data-core-tile="' + tile + '"]';
	if (b.core !== undefined && b.core >= 0) {
		if (b.core === paired && live === 1)
			return cue('Tap +1 on another host. Moving the worker keeps the same bill.', well(workers.indexOf(0), 0));
		return cue('Tap the selected worker again to put it down.', well(b.core, 0));
	}
	if (b.pins[3]) return cue('One disk lane is enough. Save the credits for workers.', '[data-decrease="3"]');
	if (stacked >= 0) return cue('Both floors share power. Take the extra floor off.', well(stacked, 2));
	if (live === 0) return cue('Tap the cross on A to fit a Clone worker.', well(0, 0));
	if (live === 1) {
		if (paired < 0)
			return cue('Tap the cross beside the worker to add a second Clone.', well(workers.indexOf(1), 1));
		if (!b.ran) return finish('Two workers share one host. Test what happens when it loses power.');
		return cue('Both workers went offline together. Select one to move it.', well(paired, 1));
	}
	if (paired >= 0 || live > 2)
		return cue(
			'Seven credits cover two workers and one disk lane. Remove a worker.',
			'[data-decrease="' + (paired >= 0 ? paired : 2) + '"]',
		);
	return run('Still 7 credits. Watch one host take over when the other loses power.');
}
function owners(b: Bench) {
	const [fiber, loaded, empty, left, right, lead] = b.pins;
	if (!fiber) return connect(0, 'B can own some kits. Connect its fiber to Node.js.');
	if (!((lead === 1 && left === 1 && right === 1) || (lead === 2 && right === 2 && left === 2))) {
		if (left === 1 && right === 0)
			return tool(
				b,
				'Router',
				2,
				'Filter marks the parts. Pick Router to send them to the right owner.',
				'Fit Router at the front. Neighboring ports join automatically.',
			);
		if (left === 1 && right === 1 && !lead)
			return b.selection === '1/1'
				? cue('Move it to the front to catch the Filter output.', bay(1, 2))
				: cue('Side bays run independently. Select the Router to move it.', bay(1, 1));
		return reset();
	}
	if (!loaded)
		return cue('The loaded row controls writes. Tap a part to switch its owner.', '[data-stamp="1-2"]');
	const remaining = loaded & (loaded - 1);
	if (!remaining)
		return cue(
			'Send another part to B to share the writes.',
			'[data-stamp="1-' + (loaded < 4 ? loaded * 4 : loaded / 4) + '"]',
		);
	// Every two-stamp split can clear this workload. Only rebalance an
	// overloaded owner after a run, keeping an alternating pair it already has.
	if ((b.ran || b.attempted) && remaining & (remaining - 1)) {
		const coneNozzle = 0b0101;
		const finsCapsule = 0b1010;
		const keep = (loaded & coneNozzle) === coneNozzle ? coneNozzle : finsCapsule;
		const extra = loaded & ~keep;
		return cue(
			'B gets more than half the writes. Return this stamp to A.',
			'[data-stamp="1-' + (extra & -extra) + '"]',
		);
	}
	if (loaded !== empty) {
		const changed = (loaded ^ empty) & -(loaded ^ empty);
		return cue(
			'The empty row controls reads. Which owner saved this part?',
			'[data-stamp="2-' + changed + '"]',
		);
	}
	return finish('Test both disks. Can each read find its kit in time?');
}
function hosts(b: Bench) {
	const [blueprint, route, a1, a2, b1, b2, , , , , floorA, floorB] = b.pins;
	if (blueprint === 3)
		return tool(
			b,
			'Router',
			0,
			'Replace the missing blueprint Router.',
			'Fit it on the blueprint inlet on the left.',
		);
	if (blueprint === 4)
		return b.selection === '1/0'
			? cue('Connect to the host with the Filter.', pad(a1 === 1 || a2 === 1 ? 2 : 3))
			: cue('Select the left Router. A new Router has no fiber yet.', bay(1, 0));
	if (floorA || floorB) {
		if (!b.ran) return finish('You edit the roof. Both floors share one outage. Check the CPU bill.');
		return cue(
			'Remove the extra floor. One host still loses both floors together.',
			'[data-floor-scale="' + (floorA ? 2 : 3) + '"]',
		);
	}
	if (route === 0 && a1 === 2 && a2 === 2 && b1 === 1 && !b2) {
		if (!b.attempted)
			return cue('Try stacking A. The lower floor copies every tool on top.', '[data-floor-scale="2"]');
		return swivel(b, 3, 'Tap Node.js B to add a second route for packages.');
	}
	if (route === 3)
		return tool(
			b,
			'Router',
			1,
			'Replace the missing package Router.',
			'Fit it on the package inlet on the right.',
		);
	if (route !== 2) return swivel(b, route === 1 ? 2 : 3, 'Add the other host so packages can reach both.');
	if (a1 === 2 && a2 === 2 && b1 === 1 && !b2) {
		if (b.selection === '2/1' || b.selection === '2/0')
			return cue('Move it to B’s empty side bay. The front would chain it to Filter.', bay(3, 1));
		return cue('B needs an Assembler. Select one of A’s two instead of renting a fourth CPU.', bay(2, 1));
	}
	return b.ran ? reset() : finish('Keep one Assembler on each host. Test both outages.');
}
function chain(b: Bench, board: Shift) {
	const route = b.pins[1];
	const host = platformsFor(board.card).find((h) => h.pad === 2)!;
	const tools = deckTiles(host, b.pins).map((slot) => slot && toolAt(slot, b.pins[slot.index]));
	const filter = tools.indexOf('filter');
	const assembler = tools.indexOf('assemble');
	if (filter < 0 || assembler < 0) return reset();
	if (assembler !== 2) {
		if (b.selection === '2/' + assembler)
			return cue('Tap the front bay. Its inlet meets the Filter outlet.', bay(2, 2));
		if (b.selection === '2/2') return cue('Tap the Assembler to put it after Filter.', bay(2, assembler));
		return filter === 2
			? cue('Assembler runs first. Select the front Filter to swap them.', bay(2, 2))
			: cue('Side by side, Filter returns IDs alone. Select the Assembler on A.', bay(2, assembler));
	}
	if (route === 2)
		return b.ran
			? swivel(b, 2, 'Tap A to unplug it. Direct orders can use B while A builds search results.')
			: finish('Both requests now want A’s Assembler. Check the wait.');
	return b.ran ? reset() : run('Follow the search from Filter into Assembler. B takes the direct orders.');
}
export const lessons: readonly Lesson[] = [
	practice('first-server/1', 'Store and clone', first, firstTrip),
	practice(
		'catalog/1',
		'Queues and capacity',
		(b) => {
			if (!b.ran && b.pins[0] === 0)
				return finish('Twelve crews arrive 15 ms apart. Finish to find the first late kit.');
			if (b.pins[0] === 0)
				return cue('Each read takes 32 ms. Add a disk lane to start two at once.', '[data-increase="0"]');
			if (b.pins[0] === 2)
				return cue('Four lanes cost too much. Reduce the lease and try again.', '[data-decrease="0"]');
			return b.ran ? reset() : run('Run again. The crosshair compares deadlines and lease costs.');
		},
		'Watch the lift and the side drawer. Each can handle one tray at a time.',
	),
	practice(
		'app-outages/1',
		'Spread workers',
		spread,
		'A dark host loses all its workers. Which host can still serve the crew?',
	),
	practice(
		'sharding/1',
		'Stamps and owners',
		owners,
		'Filter marks the B stamps. Router sends every other pallet to A.',
	),
	practice(
		'night/1/extra',
		'Stacks and outages',
		hosts,
		'Watch A and B lose power in turn. A second floor shares the host outage.',
	),
	practice(
		'night/3/extra',
		'Chain an assembler',
		chain,
		'The Filter finds matching blueprints. A connected Assembler looks up their parts.',
	),
	practice(
		'dispatch/1',
		'RabbitMQ turns',
		(b) => {
			const turns = b.pins[0] + b.pins[1] + b.pins[2];
			if (!b.ran && turns === 0)
				return finish('Every RabbitMQ turn takes a tank. Check the urgent nozzle deadline.');
			if (turns === 3) return cue('Tanks need a turn too. Give them the last pickup.', '[data-turn="2"]');
			if (turns === 2) {
				if (b.ran && b.pins[2])
					return cue('The nozzles waited too long. Free the last turn for a tank.', '[data-turn="2"]');
				return run('Watch both Celery workers share this repeating pickup order.');
			}
			return cue('Tap a tank to reserve an earlier nozzle turn.', '[data-turn="' + b.pins.indexOf(0) + '"]');
		},
		'Split bands mark urgent nozzles. The three pickup turns repeat.',
	),
	practice(
		'morning-edition/2',
		'Read replicas',
		(b) => {
			if (!b.pins[0]) return connect(0, 'Reconnect the replica to receive copies.');
			if (!b.pins[1]) return connect(1, 'Draw fiber from Node.js to the replica for public reads.');
			return !b.ran && b.pins[2]
				? finish('The replica is still copying. Check which version Rae gets after her save.')
				: b.pins[2]
					? socket(b, 1, 2, 'On Node.js, route reads With receipt to a shelf that already has the write.', 0)
					: run('Compare Rae’s copy with a visitor’s using the arrows by the pallet.');
		},
		'Visitors accept either edition. Rae needs the new nozzle immediately.',
	),
	practice(
		'edge-cdn/2',
		'Cached copies',
		(b) =>
			b.pins[1]
				? run('Count the origin reads after the shelf is cleared.')
				: socket(b, 3, 1, 'CDN keeps the old clone. Open On write to decide when to discard it.', 1),
		'Two scans share one address. Which copy survives the edit?',
		(b) => {
			if (!b.pins[0]) return connect(0, 'The scans bypassed the CDN. Reconnect its shelf.');
			if (b.pins[2]) return socket(b, 2, 2, 'Both crews scan the same printed URL. Keep it across edits.', 0);
		},
	),
	practice(
		'blog-data/2',
		'Indexes and joins',
		(b) =>
			!b.pins[0]
				? socket(b, 2, 0, 'A scan checks 73 blueprints. File them by tank on PostgreSQL.', 1)
				: !b.pins[1]
					? socket(b, 2, 1, 'Tank slot can hold a tag or the part itself. Try embedding the part.', 1)
					: b.pins[2]
						? socket(b, 1, 2, 'The tank is inside each row. Can Node.js skip the extra lookup?', 0)
						: run('Compare Stored row and Delivery in the magnifier.'),
		'An index speeds up lists. Embedding saves the trip to the tank master.',
	),
	practice(
		'reading-list/1',
		'Fan-out',
		(b) =>
			b.pins[0]
				? cue(
						'One reader per edit. Tap Pack on write to clear the bank and avoid unused copies.',
						'[data-bank="0"]',
					)
				: b.pins[1]
					? cue('Switch Node.js to skip the saved box.', '[data-switch="1"]')
					: b.pins[2] !== 63
						? cue('Fit the full Add on read bank. Each lit part comes from a master.', '[data-bank="2"]')
						: finish('Compare the box updates with the crew’s delivery time.'),
		'The banks decide which parts ship on edit and which wait for a reader.',
	),
	practice(
		'upload-intake/1',
		'Job IDs and polling',
		(b) =>
			!b.pins[1]
				? connect(1, 'Reconnect the worker so polls can find its progress.')
				: b.pins[0] !== 1
					? socket(
							b,
							1,
							0,
							'Artists poll by ID. Issue it once the job is queued, before the preview is ready.',
							1,
						)
					: run('Open Receipts after the run. Compare the first working ID with job completion.'),
		'An ID lets the artist ask for status while Celery is busy.',
	),
	practice(
		'receipts/1',
		'Retries and receipts',
		(b) =>
			!b.pins[0]
				? socket(b, 1, 0, 'A worker can crash after pickup. Choose when RabbitMQ should stop retrying.', 1)
				: !b.ran && !b.pins[1]
					? finish('A lost acknowledgement triggers another attempt. Check extra credits.')
					: b.pins[1] !== 2
						? socket(b, 4, 1, 'Two orders share a buyer. Which unique key identifies one award?', 2)
						: finish('Check that every valid order settles only once.'),
		'The same order can reach two workers. Follow its receipt into PostgreSQL.',
		(b) => {
			if (b.pins[2] !== 1)
				return socket(b, 2, 2, 'Check the cargo stamp. Only solar arrays earn credits.', 1);
			if (!b.pins[3]) return socket(b, 1, 3, 'One attempt gives a lost job no second chance.', 1);
		},
	),
	practice(
		'indexes/1',
		'Replay a log',
		(b) =>
			b.pins[0]
				? run('Watch Kafka while the reader is away. Check the revision on return.')
				: socket(b, 2, 0, 'The edit arrives during an outage. Choose where the Indexer resumes.', 1),
		'Kafka retains receipts. A reader reopening at the tail skips older edits.',
		(b) =>
			b.pins[1]
				? socket(b, 1, 1, 'The first edit is already indexed. Shorten retention to release it.', 0)
				: undefined,
	),
	practice(
		'cron-jobs/1',
		'Scheduled parcels',
		(b) =>
			!b.pins[1]
				? socket(b, 2, 1, 'Cron A fires before the edit at 100 ms. Move its first dispatch later.', 1)
				: b.ran
					? reset()
					: run('Open Cron A to inspect dispatches. Every lit stamp adds work to the batch.'),
		'Cron sends a pallet without a customer. Redis needs the result by 550 ms.',
	),
	practice(
		'overnight-farm/1',
		'Worker eligibility',
		(b) =>
			!b.pins[0]
				? cue('Each film needs a GPU. Flip the left switch on the render host.', '[data-pod="hardware"]')
				: !b.pins[2]
					? cue('The host is reserved. Add a toleration to the Job so its Pods can use it.', '[data-pod="toleration"]')
					: b.pins[3] !== 2
						? cue('One Pod takes 4.5 seconds per film. Stamp the third socket to request three Pods.', '[data-pod="parallel-3"]')
						: !b.pins[1]
							? cue('All three Pods share one host. Switch from Spot to Owned before the 5 s cut.', '[data-pod="purchase"]')
							: finish('Check six completed exports against the lease.'),
		'Watch the first batch at 5 seconds. Can the workers finish their jobs?',
		(b) =>
			b.pins[4] === 2
				? socket(b, 3, 4, 'Extra Node.js slots cost rent without speeding up GPU work.', 0)
				: undefined,
	),
	practice(
		'celebrity/2',
		'Parallel readers',
		(b) => {
			const [packed, left, live, , , index, right, outA, outB] = b.pins;
			if (!packed)
				return cue(
					'Eight small workshops can prefill their boxes. Mark the 16-crew group on RabbitMQ.',
					'[data-route="0-1"]',
				);
			if (!live)
				return cue(
					'Turn off those same live reads. Keep the 256-crew launch on demand.',
					'[data-route="2-1"]',
				);
			if (!left && !right)
				return tool(
					b,
					'Clone',
					0,
					'Select Clone to collect the prefilled boxes.',
					'Use the left bay for Clone. The right Filter reads live launches in parallel.',
				);
			if (!index)
				return cue('Turn on the crew index to fetch the newest receipts first.', '[data-switch="5"]');
			if (outA === 2 || outB === 2)
				return b.selection === '1/2'
					? cue('Move it to the empty side to read independently.', bay(1, outA === 2 ? 1 : 0))
					: cue('A full tray can skip the second reader. Pick the front module.', bay(1, 2));
			return b.ran ? reset() : run('Inspect a delivery. Box and direct receipts share one tray.');
		},
		'The two bays work independently. The reply merges receipts by launch ID.',
	),
	practice(
		'knowledge-assistant/2',
		'Access before reuse',
		(b, board) => {
			const [rule, , ttl, evict, index, stream, resume] = b.pins;
			if (!index) return connect(4, 'Reconnect the search index to Node.js.');
			if (!stream)
				return connect(5, 'Connect the Kafka edit log to the search reader.');
			if (!resume) return socket(b, 5, 6, 'Elasticsearch missed an edit. Resume from its bookmark.', 1);
			if (!evict) return socket(b, 3, 3, 'Redis also holds a copy. Drop it when the source changes.', 1);
			// The same logical CPU can occupy a side or the front. Follow the
			// actual machines so a mirrored installation keeps its other fittings.
			const host = platformsFor(board.card)[0];
			const tools = deckTiles(host, b.pins).map((slot) => slot && toolAt(slot, b.pins[slot.index]));
			const filter = tools.indexOf('filter');
			const clone = tools.indexOf('clone');
			if (clone < 0) {
				const front = filter === 0 || filter === 1;
				return tool(
					b,
					'Clone',
					front ? 2 : 0,
					'Choose Clone to reuse saved answers.',
					front ? 'Put Clone in front so Filter checks each reader first.' : 'Fit Clone in the left bay.',
				);
			}
			if (filter < 0)
				return tool(
					b,
					'Filter',
					clone === 2 ? 0 : 2,
					'Choose Filter to check membership on the draft.',
					clone === 2
						? 'Fit Filter on the left to check requests before Clone.'
						: 'Try it in front of Clone. Does every cache hit reach the check?',
				);
			if (rule !== 1)
				return cue('Set Filter to Members. Public requests must still pass.', '[data-access-policy]');
			if (!ttl)
				return cue('The next question arrives after 3 s. Keep the answer longer.', '[data-increase="2"]');
			if (clone !== 2) {
				if (!b.ran)
					return finish(
						filter === 2
							? 'Check whether the draft stays private when Clone runs first.'
							: 'Side bays work independently. Does Filter check a saved answer?',
					);
				if (b.selection === '1/' + clone)
					return cue('Put Clone in the front bay so Filter checks first.', bay(1, 2));
				if (b.selection === '1/2') return cue('Tap Clone to send it to the front bay.', bay(1, clone));
				if (b.selection)
					return cue(
						'Clear the current selection first.',
						b.selection.includes('/') ? bay(1, filter) : '[data-module-part="' + b.selection + '"]',
					);
				return filter === 2
					? cue('A cache hit skipped the check. Select the front Filter.', bay(1, 2))
					: cue('Select Clone to put it after Filter.', bay(1, clone));
			}
			return run('Watch a refusal stop at Filter, then a public read continue to Clone.');
		},
		'The membership check must happen before reusing a saved answer.',
	),
	practice(
		'capacity-plan/1',
		'Calendar and billing',
		(b) =>
			b.pins[2] < 3
				? socket(b, 2, 2, 'Day 91 needs 16 lots an hour. Reserve peak hosts in Rentals.', 3)
				: b.pins[3] < 3
					? socket(b, 2, 3, 'Hosts and Pods both take time to start. Give the rush a head start.', 3)
					: b.pins[0] < 2
						? socket(b, 2, 0, 'Keep some hosts ready between peaks. Coverage changes the bill only.', 2)
						: finish('Check service and cost together in Targets.'),
		'One day plays in a quarter second at 1×. Watch the first hour of the rush in Receipts.',
		(b) =>
			b.pins[1] < 2
				? socket(b, 2, 1, 'The rental limit caps the warm and peak hosts together.', 2)
				: undefined,
	),
	practice(
		'render-farm/2/extra',
		'Local or dedicated',
		previews,
		(mark) => mark?.bufferFull
			? 'The waiting place is full. The next request is lost at the Node.js inlet.'
			: 'Watch where Blender runs. A lookup needs a free floor on Node.js.',
	),
];
