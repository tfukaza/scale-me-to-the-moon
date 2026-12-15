// Read-only transfer probe for Staff's "One GPU down". Run against this worktree's Vite server.
// The kit gets the same demand and service assumptions. Only the Staff side runs the campaign model.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.goto((process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-works', {
		waitUntil: 'networkidle',
	});
	const rows = await page.evaluate(async () => {
		const c = '/src/lib/campaign/';
		const { aiById, reference } = await import(c + 'ai-design.ts');
		const { findChapter } = await import(c + 'chapters.ts');
		const { starterInstallation } = await import(c + 'workshop-design.ts');
		const { installedMission } = await import(c + 'workshop-run.ts');
		const { attach } = await import(c + 'equipment.ts');
		const { measure } = await import(c + 'runtime.ts');
		const { Trial } = await import('/src/lib/pallet/works/records-core.ts');
		const { WorkerSlots } = await import('/src/lib/game/resources/workers.ts');
		const { BrokerQueue } = await import('/src/lib/game/resources/broker.ts');
		const { fifo } = await import('/src/lib/game/work-queue.ts');
		const { requestSlip, piece, inspectOrder } = await import('/src/lib/game/resources/order.ts');
		const { RowStore } = await import('/src/lib/game/resources/rows.ts');

		const goal = aiById.get('llm-serving-incident');
		function staff(seed, { routine, urgent, lend }) {
			const board = starterInstallation(findChapter(goal.chapter), goal.id);
			if (urgent) reference(board, goal);
			const [bulk, fast] = board.nodes.filter((n) => n.tool === 'worker');
			bulk.level = routine;
			if (urgent) fast.level = urgent;
			if (lend)
				attach(
					board,
					board.nodes.find((n) => n.settings.lane === 'Urgent'),
					bulk,
				);
			const { passed, metrics: m } = measure(installedMission(goal.id, board), {}, seed);
			return {
				passed,
				lease: m['Lease ($/hr)'],
				result: {
					chats: m.Chats,
					summaries: m.Summaries,
					first: m['First token p95 (ms)'],
					last: m['Latency p95 (ms)'],
				},
			};
		}

		function kits(seed, { routine, urgent, lend }, urgentFirst, shortQuantity = 24) {
			const t = new Trial(seed);
			const rules = { capacity: 12, policy: fifo, ack: 'commit', deliveries: 1 };
			const general = new BrokerQueue(rules);
			const quick = urgent ? new BrokerQueue(rules) : general;
			const workers = new WorkerSlots();
			// Largest worker loses one slot for the entire trial. First installed loses ties.
			const healthy = { bulk: routine - 1, fast: urgent };
			// Local recipes cost no extra network trip. The customer contract below stays
			// fixed even if a recipe changes and a faster worker ships a short package.
			const recipes = RowStore.keyed('part');
			recipes.seed({ part: 0, quantity: shortQuantity, setupMs: 80 });
			recipes.seed({ part: 4, quantity: 180, setupMs: 300 });
			if (urgentFirst) workers.add('fast', [quick], urgent);
			workers.add('bulk', lend ? [general, quick] : [general], healthy.bulk);
			if (!urgentFirst) workers.add('fast', [quick], urgent);
			// At most twelve samples, so nearest-rank p95 is the maximum in each population.
			const result = { chats: 0, summaries: 0, first: 0, last: 0, wrong: 0 };
			const manifest = (part, key, quantity) =>
				Array.from({ length: quantity }, (_, i) => piece(part, key + '-' + i));

			function pump() {
				workers.finish(t.now, (job, slot, queue) => {
					queue.settle(job);
					if (!inspectOrder(job.wanted, job.output).slip.complete) result.wrong++;
					else result[job.kind]++;
					result.last = Math.max(result.last, t.now - job.slip.at);
				});
				workers.dispatch(
					t.now,
					() => true,
					(job, slot) => {
						// As in ai-workload.ts, this is a service curve based on surviving slots.
						const batch = healthy[slot.node] >= 2;
						const recipe = recipes.primary.get(job.slip.order.actual[0].part);
						const setup = 4 + recipe.setupMs + (batch ? 100 : 0);
						const output = manifest(recipe.part, job.slip.address, recipe.quantity);
						const service = setup + output.length * (batch ? 7 : 12);
						// End of prefill is observable while the slot remains busy through decode.
						if (job.kind === 'chats')
							t.at(t.now + setup, () => {
								result.first = Math.max(result.first, t.now - job.slip.at);
							});
						job.output = output;
						t.at(t.now + service, pump);
						return service;
					},
				);
			}

			for (let i = 0; i < 12; i++) {
				const at = 100 + Math.floor(i / 4) * 3000 + (i % 4) * 100 + Math.floor(t.engine.random() * 30);
				const key = i + 1;
				const part = i < 3 || i === 4 || i === 8 ? 4 : 0;
				const slip = requestSlip(at, 'Read', 'Package', String(key), [piece(part, key)]);
				const wanted = manifest(part, key, part === 4 ? 180 : 24);
				t.at(at + 48, () => {
					const short = slip.order.actual[0].part === 0;
					const job = {
						id: key,
						key,
						slip,
						wanted,
						kind: short ? 'chats' : 'summaries',
						eligible: t.now,
						attempts: 0,
						state: 'waiting',
					};
					if (!(short ? quick : general).admit(job)) throw Error('Overflow at ' + key);
					pump();
				});
			}
			t.engine.advanceTo(12000);
			return result;
		}

		const layouts = [
			{ name: 'Shared', routine: 4, urgent: 0 },
			{ name: 'Reserved', routine: 3, urgent: 1 },
			{ name: 'Lending', routine: 3, urgent: 1, lend: true },
			{ name: 'Even split', routine: 2, urgent: 2 },
		];
		return [7143, 4919].flatMap((seed) =>
			layouts.map((layout) => ({
				seed,
				name: layout.name,
				staff: staff(seed, layout),
				urgentFirst: kits(seed, layout, true),
				routineFirst: kits(seed, layout, false),
				shortShipment: kits(seed, layout, true, 23),
			})),
		);
	});

	for (const { seed, name, staff, urgentFirst, routineFirst, shortShipment } of rows) {
		const label = seed + ' ' + name;
		assert.equal(staff.lease, 28, label);
		assert.equal(staff.passed, name === 'Reserved' || name === 'Lending', label);
		assert.deepEqual(urgentFirst, { ...staff.result, wrong: 0 }, label);
		assert.equal(shortShipment.wrong, 7, label);
		assert.equal(shortShipment.chats, 0, label);
		// Campaign chooses the earliest free slot. WorkerSlots tries idle slots in registration order.
		const delta = name === 'Lending' ? (seed === 7143 ? 49 : 34) : 0;
		assert.deepEqual(routineFirst, { ...staff.result, first: staff.result.first + delta, wrong: 0 }, label);
	}
	console.log(
		JSON.stringify(
			{
				scope:
					'12 s. First is chat p95 at end of prefill, last is p95 of completed jobs, both in ms. Fixed service times per part, no dynamic batching or token streaming. Lease and grade come from Staff.',
				rows,
			},
			null,
			2,
		),
	);
} finally {
	await browser.close();
}
