// These are invitations to experiment on live boards. Only the measured
// customer outcomes decide whether the practice build clears a lesson.
import { workshopBoards } from './workshop-boards';
import { cronLab, extras, type Shift } from './catalog';
import type { Layout, Tool } from './construction';
import { exitFor, neighbor, opposite, returnTile } from '../../game/resources/module-grid';
import { pipeDesk } from './pipe-desk';
import type { Mark, Receipt } from './types';

export interface Cue {
	text: string;
	target?: string;
	fitting?: boolean;
	wire?: number;
}
export interface Bench {
	pins: readonly number[];
	aiming?: boolean;
	lead: number;
	tool?: Tool;
	layout?: Layout;
	deckOpen?: boolean;
	slot: number;
	selected: number;
	/** The roof cell whose settings are open, or -1. */
	cell?: number;
	ran: boolean;
	attempted: boolean;
	receipt: Receipt;
	inspectedTable: boolean;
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
		cronLab.find((s) => s.key === key) ?? workshopBoards.find((s) => s.key === 'kits/' + key.replace('/extra', ''));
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
				return cue('Tap a building or cable mark. Tap Remove to cancel.', '[data-remove]');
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
						? 'Tap the green outline on the deck edge.'
						: 'Place ' + label + ' on the deck.';
					return cue(tip, '[data-foundation="' + building + '"]');
				}
				return cue('Choose ' + label + '.', '[data-build="' + building + '"]');
			}
			let step = guide(bench, source);
			// A recovery can itself require a building or a new fiber.
			if (bench.ran && (step.target === '.transport .play' || step.target === '.transport .finish'))
				step = recover?.(bench) ?? reset();
			if (step.wire !== undefined) {
				const { pad: a, jack: b } = sockets[step.wire];
				if (b === undefined) return reset();
				if (tool !== 'fiber') return cue(step.text, '[data-fiber]');
				if (lead < 0) return cue('Start at ' + pads[a].name + '.', pad(a));
				if (lead !== a && lead !== b) return cue('Release this end to start again.', pad(lead));
				const end = lead === a ? b : a;
				return cue('Finish at ' + pads[end].name + '.', pad(end));
			}
			if (tool === 'fiber') return cue('Tap Fiber to put it away.', '[data-fiber]');
			return step;
		},
		watch: typeof watch === 'string' ? () => watch : watch,
	};
}

const cue = (text: string, target?: string): Cue => ({ text, target });
const run = (text: string) => cue(text, '.transport .play');
const finish = (text: string) => cue(text, '.transport .finish');
const reset = () => cue('Try another layout or reset here.', '[data-reset]');
const pad = (i: number) => '[data-pad="' + i + '"]';
const connect = (wire: number, text: string): Cue => ({ text, wire });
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
const turn = (i: number, text: string) => cue(text, '[data-switch="' + i + '"]');

function pipeLead(b: Bench, from: number, to: number, text: string) {
	if (b.deckOpen) return cue(text, '[aria-label="Service floor"]');
	if (b.tool !== 'fiber') return cue(text, '[data-fiber]');
	if (b.lead < 0) return cue('Select ' + pipeDesk.card.pads[from].name + ' to start the fiber.', pad(from));
	if (b.lead !== from && b.lead !== to) return cue('Select this end again to start over.', pad(b.lead));
	const end = b.lead === from ? to : from;
	return cue('Select ' + pipeDesk.card.pads[end].name + ' to finish the link.', pad(end));
}
const openRoof = (text: string) => cue(text, '[aria-label="Node.js roof"]');
function fittingCue(label: string, text: string, index?: number) {
	const tool = '.tray:not([hidden]) .tool[aria-label="' + label + '"]';
	const target = index === undefined ? tool
		: tool + '[aria-pressed="false"], main:has(' + tool + '[aria-pressed="true"]) [data-cell="' + index + '"]';
	return cue(text, '[data-roof-fitting-done], ' + target);
}
function pipeGuide(b: Bench): Cue {
	const [publicFiber, databaseFiber, accountKey] = b.pins;
	if (b.tool === 'remove') return cue('Select a building or cable to remove it. Select Remove again to cancel.', '[data-remove]');
	if (!publicFiber) return pipeLead(b, 0, 1, 'Rae needs to save a purple pipe. Choose Fiber to connect her dock to the app.');
	if (!b.layout?.[2]) {
		if (b.deckOpen) return cue('Return to the floor to build storage.', '[aria-label="Service floor"]');
		return b.tool === 2 ? cue('Choose a foundation for the PostgreSQL table.', '[data-foundation="2"]')
			: cue('Place PostgreSQL to keep the pipe after the request ends.', '[data-build="2"]');
	}
	if (!databaseFiber) return pipeLead(b, 1, 2, 'Choose Fiber to connect the app to PostgreSQL.');
	if (b.tool === 'fiber') return cue('Select Fiber again to put the tool away.', '[data-fiber]');
	const { program, review } = b.receipt;
	if (!program) return run('Run the app.');
	const { grid, width } = program;
	const hasIntake = grid.some(block => block?.kind === 'in');
	const call = grid.findIndex(block => block?.kind === 'read');
	const hasReply = grid.some(block => block?.kind === 'reply');
	if (!b.inspectedTable && !b.deckOpen && call < 0)
		return { ...cue('Inspect PostgreSQL. Each row holds one key and one pipe variant.', pad(2)), fitting: true };
	if (!hasIntake || call < 0 || !hasReply) {
		if (!b.deckOpen) return openRoof('Open the Node.js roof to fit the request path.');
		if (!hasIntake) return fittingCue('Intake', 'Fit an Intake on the rim to receive requests.');
		const block = grid[call];
		if (block?.kind !== 'read') {
			const inlet = grid.findIndex(part => part?.kind === 'in');
			const entry = grid[inlet]!;
			const seat = neighbor(inlet, entry.direction, width, grid.length);
			return fittingCue('Call', 'Fit Call along the rim in front of Intake. It saves a loaded pipe and reads an empty ticket.', seat >= 0 ? seat : undefined);
		}
		const lift = returnTile(call, block.direction, exitFor(block, true), width);
		const seat = neighbor(lift, opposite[block.direction], width, grid.length);
		return fittingCue('Reply', 'Choose Done on Call, then fit Reply beside Found to send the receipt or pipe back.', seat >= 0 && !grid[seat] ? seat : undefined);
	}
	if (b.ran) {
		const result = review?.box;
		if (!accountKey && result?.op === 'reply' && result.request?.operation === 'Read' && result.order?.actual.length) {
			const prompt = 'Both saves used one slot. Set Storage key to Pilot account to give each pilot a row.';
			return b.deckOpen ? cue(prompt, '[data-roof-settings] :is(select, button)') : openRoof(prompt);
		}
		return b.deckOpen ? cue('Follow the marked stop. Reconnect its belt or undo the last change.', '[aria-label="Undo"]:enabled')
			: openRoof('Open the roof to trace where the request stopped.');
	}
	return run(b.attempted ? 'Run the same orders again. Each attempt starts with an empty table.'
		: 'Run the orders. Use Pause, Speed or the Replay slider to follow the save and pickup.');
}
const pipeLesson: Lesson = {
	...pipeDesk,
	topic: 'Build a web app',
	guide: pipeGuide,
	watch(mark) {
		if (mark?.slip && !mark.slip.complete) return mark.deliverySummary ?? mark.text;
		if (mark?.stage === 'Save receipt') return 'The receipt comes back after PostgreSQL commits the pipe.';
		if (mark?.op === 'reply' && mark.request?.operation === 'Read') return 'The dock received a copy. The saved pipe stays in the table.';
		if (mark?.op === 'read') return 'The pickup carries an account address. Follow it to PostgreSQL.';
		return 'Follow the loaded save through Intake, Call and Reply.';
	},
};
function previews(b: Bench) {
	const [mounted, floors, workers, subscribed, speed] = b.pins;
	const slower = cue('Drop to 1× CPU to cut rent.', '[data-decrease="4"]');
	if (mounted) {
		if (b.selected === 0) return {
			fitting: true,
			...(b.aiming
				? cue('Lift Blender to queue previews in RabbitMQ.', '[data-local-seat="0"]')
				: cue('Choose Blender − to free this CPU.', '[data-local-part="blender"]')),
		};
		// Respect a player exploring the equally valid parallel build.
		if (floors && !workers) {
			if (speed) return slower;
			if (floors === 1) return cue('Add a floor to run three requests at once.', '[data-increase="1"]');
			return run('Watch lookups run alongside Blender.');
		}
		if (workers || subscribed)
			return cue('Blender still runs locally. Open Node.js to queue jobs.', pad(0));
		if (!speed && !b.attempted) return run('Blender takes 500 ms. Can a lookup finish in 80 ms?');
		if (speed < 2) return cue('Try a 3× CPU on this floor.', '[data-increase="4"]');
		if (!b.ran) return finish('How long does the first lookup wait?');
		return cue('Add floors or open Node.js to move Blender.', pad(0));
	}
	if (speed) return slower;
	if (floors) return cue('Keep one lookup floor to afford workers.', '[data-decrease="1"]');
	if (!workers) return cue('Rent a Blender slot for queued previews.', '[data-increase="2"]');
	if (!subscribed) return connect(3, 'Subscribe Blender to RabbitMQ with Fiber.');
	if (workers === 1) return b.ran
		? cue('Late preview? Add a second worker slot.', '[data-increase="2"]')
		: run('Can one worker finish every preview in time?');
	return run('Watch Node.js handle lookups during renders.');
}
function spread(b: Bench) {
	const workers = b.pins.slice(0, 3);
	const paired = workers.findIndex(v => v >= 2);
	const live = workers.filter(Boolean).length;
	if (b.pins[3]) return cue('Keep one disk lane to afford workers.', '[data-decrease="3"]');
	if (!live) return cue('Fit a worker on A.', '[data-increase="0"]');
	if (live === 1 && !b.attempted)
		return paired < 0
			? cue('Add a second CPU on this host.', '[data-increase="' + workers.indexOf(1) + '"]')
			: finish('Who can serve if this host loses power?');
	if (paired >= 0 || live > 2)
		return cue('Release a CPU. Workers on one host share its outage.', '[data-decrease="' + (paired >= 0 ? paired : 2) + '"]');
	if (live === 1) return cue('Fit the spare CPU on another host.', '[data-increase="' + workers.indexOf(0) + '"]');
	return run('Same 7 credits. Watch the other host take over.');
}
function owners(b: Bench) {
	const [fiber, loaded, empty] = b.pins;
	if (!fiber) return connect(0, 'B can own some kits. Connect its fiber to Node.js.');
	function stamp(index: number, mask: number, text: string) {
		const tip = socket(b, 1, index, text);
		if (b.selected === 1 && b.slot === index) tip.target = '[data-bit="' + Math.log2(mask & -mask) + '"]';
		return tip;
	}
	if (!loaded) return stamp(1, 2, 'Loaded controls saves. Send a stamp to B.');
	const remaining = loaded & (loaded - 1);
	if (!remaining) return stamp(1, loaded < 4 ? loaded * 4 : loaded / 4, 'Send another part to B to share the writes.');
	if ((b.ran || b.attempted) && (remaining & (remaining - 1))) {
		const keep = (loaded & 0b0101) === 0b0101 ? 0b0101 : 0b1010;
		return stamp(1, loaded & ~keep, 'B gets more than half the writes. Return this stamp to A.');
	}
	if (loaded !== empty) return stamp(2, loaded ^ empty, 'Empty controls reads. Which owner saved each part?');
	return finish('Test both disks. Can each read find its kit in time?');
}
function hosts(b: Bench) {
	const [blueprint, route, a1, a2, b1, b2, , , , , floorA, floorB] = b.pins;
	if (floorA || floorB) {
		if (!b.ran) return finish('Both floors share one outage. Check the CPU bill.');
		return turn(floorA ? 10 : 11, 'Remove the extra floor. All floors lose power together.');
	}
	if (route === 0 && a1 === 2 && a2 === 2 && b1 === 1 && !b2 && !b.attempted)
		return turn(10, 'Try a second floor on A. It copies every fitted tool.');
	if (route !== 2) return turn(1, 'Set Package to Both. Either host can be down.');
	if (a1 === 2 && a2 === 2 && !b2) return turn(3, 'Release one of A’s two Assemblers.');
	if (b2 !== 2) return turn(5, 'Fit an Assembler on B to cover A’s outage.');
	if (blueprint !== 1 && b1 === 1) return turn(0, 'Send blueprint searches to the host with Filter.');
	return b.ran ? reset() : finish('Test both outages with an Assembler on each host.');
}
function chain(b: Bench) {
	const [, route, a1, a2, , , out] = b.pins;
	if (a1 !== 1 || a2 !== 2) return reset();
	if (out !== 1) return turn(6, 'Filter finds IDs. Pass CPU 1’s output to CPU 2 for assembly.');
	if (route === 2 && !b.ran) return finish('Both requests want A’s Assembler. Check the wait.');
	if (route !== 1) return turn(1, 'Send packages to B while A builds the search results.');
	return b.ran ? reset() : run('Follow the search from Filter into Assembler. B takes direct orders.');
}
export const lessons: readonly Lesson[] = [
	pipeLesson,
	practice(
		'catalog/1',
		'Queues and capacity',
		(b) => {
			if (!b.ran && b.pins[0] === 0)
				return finish('12 crews, 15 ms apart. Which kit is late first?');
			if (b.pins[0] === 0)
				return cue('32 ms per read. Add a lane to run two at once.', '[data-increase="0"]');
			if (b.pins[0] === 2)
				return cue('Four lanes exceed budget. Rent fewer.', '[data-decrease="0"]');
			return b.ran ? reset() : run('Run again. The crosshair compares deadlines and lease costs.');
		},
		'Lift and side drawer each handle one tray.',
	),
	practice(
		'app-outages/1',
		'Spread workers',
		spread,
		'A dark host loses every worker. Who’s left?',
	),
	practice(
		'sharding/1',
		'Stamps and owners',
		owners,
		'The Call uses the same ticket stamp for both the save and the read.',
	),
	practice(
		'night/1/extra',
		'Stacks and outages',
		hosts,
		'Watch A and B go dark. Stacked floors fail together.',
	),
	practice(
		'night/3/extra',
		'Chain an assembler',
		chain,
		'Filter finds blueprints. Assembler fetches their parts.',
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
				return run('Watch NGINX send the next pickup to a free Node.js server.');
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
				? finish('The replica is still copying. Check which version the tray with a receipt gets.')
				: b.pins[2]
					? socket(b, 1, 2, 'On Node.js, route With receipt to the shelf with the edit.', 0)
					: run('Use the pallet arrows to compare reads with and without a receipt.');
		},
		'A read with a receipt needs the new nozzle. Other reads accept either edition.',
	),
	practice(
		'edge-cdn/2',
		'Cached copies',
		(b) =>
			b.pins[1]
				? run('Count the origin reads after the shelf is cleared.')
				: socket(b, 3, 1, 'On the CDN, open On write to discard stale copies.', 1),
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
					? socket(b, 2, 1, 'Tank slot · Embed the part instead of its tag.', 1)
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
						'One reader per edit. Clear Pack on write to skip unused copies.',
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
							'Issue the ID when queued so artists can poll.',
							1,
						)
					: run('Receipts · Compare ID availability with completion.'),
		'An ID lets the artist ask for status while the worker is busy.',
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
				? socket(b, 2, 1, 'Move Cron A’s first dispatch past the 100 ms edit.', 1)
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
				? cue('Switch CPU to GPU for the film workers.', '[data-pod="hardware"]')
				: !b.pins[2]
					? cue('Use the key to add a toleration for this host.', '[data-pod="toleration"]')
					: !b.pins[3]
						? cue('Try two or three Pods. Each film takes 4.5 s.', '[data-pod="parallel-2"]')
						: !b.pins[1]
							? cue('Spot cuts power at 5 s. Try Owned.', '[data-pod="purchase"]')
							: finish('Can you ship six films by 18 s for 8 cr or less?'),
		'Follow film #1. Does it finish on the first try?',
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
			if (left !== 1) return turn(1, 'Fit Clone on CPU 1 to collect the prefilled boxes.');
			if (right !== 0) return turn(6, 'Fit Filter on CPU 2 to read live launches in parallel.');
			if (!index) return turn(5, 'Turn on the crew index to fetch the newest receipts first.');
			if (outA || outB) return turn(outA ? 7 : 8, 'Set both outputs to Reply. A full tray can skip a linked reader.');
			return b.ran ? reset() : run('Inspect a delivery. Box and direct receipts share one tray.');
		},
		'The two readers work independently. The reply merges receipts by launch ID.',
	),
	practice(
		'knowledge-assistant/2',
		'Access before reuse',
		(b) => {
			const [rule, , ttl, evict, index, stream, resume] = b.pins;
			if (!index) return connect(4, 'Reconnect the search index to Node.js.');
			if (!stream)
				return connect(5, 'Connect the Kafka edit log to the search reader.');
			if (!resume) return socket(b, 5, 6, 'Elasticsearch missed an edit. Resume from its bookmark.', 1);
			if (!evict) return socket(b, 3, 3, 'Redis also holds a copy. Drop it when the source changes.', 1);
			const [, first, , , , , , second, path] = b.pins;
			const reversed = first === 0 && second !== 1;
			if (first !== (reversed ? 0 : 1)) return socket(b, 1, 1, 'Fit Filter to check membership.', 1);
			if (second !== (reversed ? 2 : 1))
				return reversed ? socket(b, 1, 7, 'Fit Filter to check membership.', 2)
					: socket(b, 1, 7, 'Fit Clone to reuse saved answers.', 1);
			if (rule !== 1) return socket(b, 1, 0, 'Set Filter to Members. Public requests must still pass.', 1);
			if (!ttl) return socket(b, 3, 2, 'The next question arrives after 3 s. Keep the answer longer.', 2);
			if (path !== (reversed ? 2 : 1)) {
				if (!b.ran) return finish('Check whether the draft stays private when a saved answer skips Filter.');
				return socket(b, 1, 8, 'Run Filter before Clone so every saved hit is checked.', reversed ? 2 : 1);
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
		'1× plays 4 days/s. Check the rush’s first hour in Receipts.',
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
