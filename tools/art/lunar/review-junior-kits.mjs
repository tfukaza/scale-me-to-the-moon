// Read-only study. Run against the worktree's Vite server, with a fresh browser profile.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.goto((process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-works', {
		waitUntil: 'networkidle',
	});
	const audit = await page.evaluate(async () => {
		const src = '/src/lib/pallet/works/';
		const { shifts, kitShifts, syllabus } = await import(src + 'catalog.ts');
		const { passes } = await import(src + 'playback.ts');
		const junior = shifts.filter((s) => s.rank === 'Junior');
		const chapters = syllabus.filter((c) => c.tier === 'Junior');
		const goals = chapters.flatMap((c) => c.workloads.map((_, i) => c.id + '/' + (i + 1)));
		const fixtures = new Map();
		for (const [file, name] of [
			['line', 'line'],
			['path', 'path'],
			['fleet', 'fleet'],
			['records', 'record'],
		]) {
			const group = (await import(src + file + '.ts'))[file];
			const pins = (await import(src + '__tests__/' + file + '-wins.ts'))[name + 'Wins'];
			group.cards.forEach((c, i) => fixtures.set(c.id + '/' + c.goal, pins[i]));
		}
		const seeds = [7143, 4919];
		const values = (r) => r.checks.map(({ value }) => value);
		const clears = (r) => r.checks.every(passes);
		const changed = (a, b) => a.length !== b.length || a.some((n, i) => !Object.is(n, b[i]));
		function layouts(card) {
			return card.sockets.reduce(
				(rows, socket) => rows.flatMap((p) => socket.options.map((_, i) => [...p, i])), [[]],
			);
		}
		const rows = [];
		const labels = (card) => card.sockets.map(({ title, options }) => [title, options]);
		let previous;
		for (const shift of junior) {
			const { card, key, measure } = shift;
			const start = card.start;
			const win = fixtures.get(key);
			const checks = seeds.map((seed) => {
				const a = measure(start, seed);
				const b = measure(win, seed);
				if (clears(a) || !clears(b)) throw Error(key + ' baseline changed at ' + seed);
				if (changed(values(b), values(measure(win, seed)))) throw Error(key + ' unstable replay');
				return {
					start: values(a), win: values(b), duration: a.duration,
					requests: [a, b].map((r) => r.marks.filter((m) => m.request).length),
					metrics: a.checks.map((c) => c.name),
				};
			});
			// A setting counts once regardless of how many button presses select it.
			// Intersect winners only when successive menus have the same meaning.
			const carry = previous?.card.id === card.id &&
				JSON.stringify(labels(previous.card)) === JSON.stringify(labels(card));
			const options = layouts(card);
			const winners = new Set();
			const single = [];
			let shortest = Infinity;
			let overlap = 0;
			for (const pins of options) {
				if (!clears(measure(pins, seeds[0]))) continue;
				const hash = pins.join(',');
				winners.add(hash);
				if (carry && previous.winners.has(hash)) overlap++;
				const edits = pins.flatMap((v, i) => v === start[i] ? [] : [i]);
				shortest = Math.min(shortest, edits.length);
				if (edits.length === 1) {
					const i = edits[0];
					single.push(card.sockets[i].title + ' → ' + card.sockets[i].options[pins[i]]);
				}
			}
			const common = carry ? previous.common.intersection(winners) : winners;
			rows.push({
				key, checks, layouts: options.length, wins: winners.size, shortest, single,
				priorWinsRetained: carry ? overlap : null, winsSoFar: common.size,
			});
			previous = { card, winners, common };
		}

		// Send the actual Junior feed workload through two existing key policies.
		// A service can agree with itself, so grade the shipment against the original promise as well.
		const { line } = await import(src + 'line.ts');
		const { configure } = await import(src + 'line-core.ts');
		const { packPage } = await import('/src/lib/game/resources/packing-slip.ts');
		const { inspectOrder, piece } = await import('/src/lib/game/resources/order.ts');
		const feed = junior.find((s) => s.key === 'celebrity/2');
		const pins = fixtures.get(feed.key);
		function compareScores({ card, measure }, transfer) {
			const options = layouts(card);
			let wins = 0;
			let differences = 0;
			for (const pins of options) {
				for (const seed of seeds) {
					const before = measure(pins, seed);
					const after = transfer(pins, seed);
					if (changed(values(before), values(after))) differences++;
					if (seed === seeds[0] && clears(after)) wins++;
				}
			}
			return { layouts: options.length, wins, differences };
		}
		function ship(source, key, pins, seed) {
			const plan = configure(source, pins);
			const { load } = source;
			const select = (accept) => load.load.audiences.flatMap((size, i) => accept(size) ? [i] : []);
			const program = {
				key, distribute: select((n) => n <= plan.expandThrough), fetch: select((n) => n > plan.readAbove),
			};
			const card = { ...source, load: { ...load, load: { ...load.load, program } } };
			return line.run(card, pins, seed);
		}
		const projection = junior.filter((s) => s.card.id === 'celebrity').map((s) => ({
			key: s.key, ...compareScores(s, (pins, seed) => ship(s.card, 'revision', pins, seed)),
		}));
		const replies = (r) => r.marks.filter((m) => m.slip && m.op === 'reply' && m.pad === 0);
		const intended = replies(feed.measure(pins, seeds[0]));
		// bays are in requested order. Only use these as the result of a complete,
		// order-checked reply, where packPage guarantees that the two sequences agree.
		function ids(m) {
			if (!m.slip.complete) throw Error('Expected a complete control reply');
			return m.slip.bays.map((b) => b.id);
		}
		const matches = (a, b) => packPage(a, b, () => 'primary', 0, Infinity).complete;
		const compare = (key) => {
			const run = ship(feed.card, key, pins, seeds[0]);
			const actual = replies(run);
			if (!actual.length || actual.length !== intended.length) throw Error('Missing feed traces');
			let correct = 0;
			for (const [i, reply] of actual.entries()) {
				const order = intended[i];
				if (order.key !== reply.key || order.at !== reply.at) throw Error('Unmatched reader or time');
				if (matches(ids(order), ids(reply))) correct++;
			}
			return { checks: values(run), correct, count: actual.length, final: ids(actual.at(-1)) };
		};
		const pageIds = ids(intended.at(-1));
		const pieces = pageIds.map((id) => piece(0, id));
		const feedTest = {
			slot: compare('slot'), revision: compare('revision'),
			reversedAsBag: inspectOrder(pieces, [...pieces].reverse()).slip.complete,
			reversedAsPage: matches(pageIds, [...pageIds].reverse()),
		};

		// Borrow the actual New Grad examples for each initial shape and revision.
		// Keys stay distinct even when two kits have the same parts.
		const { kitPath } = await import(src + 'kit-path.ts');
		const { path } = await import(src + 'path.ts');
		const stocks = new Map(kitPath.cards.flatMap((c) => c.load.initial.map((row) => [row.key, row])));
		const loads = new Map();
		const shape = (d) => [stocks.get(d.key).contents, d.put].join('/');
		for (const c of kitPath.cards)
			for (const d of c.load.requests)
				if (d.put) loads.set(shape(d), d.parcel.load);
		const pathIds = new Set(path.cards.map((c) => c.id));
		const paths = junior.filter((s) => pathIds.has(s.card.id)).map(({ card, key, measure }) => {
			const requests = card.load.requests.map((d) => {
				const load = d.put ? loads.get(shape(d)) : undefined;
				if (d.put && !load) throw Error('Missing example parcel ' + shape(d));
				return { ...d, parcel: { stamp: stocks.get(d.key).stamp, load } };
			});
			const initial = Array.from(new Set(requests.map((d) => d.key)), (k) => stocks.get(k));
			const cargo = { ...card, cargo: 'order', load: { ...card.load, initial, requests } };
			const run = (requests) => kitPath.run(
				{ ...cargo, load: { ...cargo.load, requests } }, fixtures.get(key), seeds[0],
			);
			const first = requests.find((d) => d.put);
			const damaged = first && run(requests.map((d) =>
				d === first ? { ...d, parcel: { ...d.parcel, load: 0 } } : d,
			));
			const good = run(requests);
			return {
				key, ...compareScores({ card, measure }, (pins, seed) => kitPath.run(cargo, pins, seed)),
				clear: clears(good),
				orders: good.marks.filter((m) => m.request && m.slip).length,
				damaged: damaged && {
					clear: clears(damaged), incomplete: damaged.marks.filter((m) => m.slip && !m.slip.complete).length,
				},
			};
		});

		// Keep the render submission, key, deadline and price. Size the cargo
		// so it takes as much work as the job it replaces.
		const { kitLine } = await import(src + 'kit-line.ts');
		const farm = junior.filter((s) => s.card.id === 'render-farm').map(({ card, key, measure }) => {
			const msPerPiece = 500;
			const work = card.load.work.map((job) => {
				const count = job.work / msPerPiece;
				if (count !== 1 && count !== 12) throw Error('Changed job sizes');
				const shape = (i) => piece(count === 1 ? 0 : 1 + i % 5, job.key);
				const box = {
					wanted: Array.from({ length: count }, (_, i) => shape(i)),
					payload: Array.from({ length: count }, (_, i) => shape(i)),
				};
				// Neither the old job duration nor the name should decide its lane or service time.
				return { ...job, work: 0, kind: 'Cargo', box };
			});
			const cargo = { ...card, cargo: 'order', load: { ...card.load, msPerPiece, priority: '0', work } };
			const win = fixtures.get(key);
			const result = kitLine.run(cargo, win, seeds[0]);
			// Shorten one final by one piece. Its new spare time cannot buy credit for a missing part.
			const broken = {
				...work[0], box: { ...work[0].box, payload: work[0].box.payload.slice(0, -1) },
			};
			const short = kitLine.run(
				{ ...cargo, load: { ...cargo.load, work: [broken, ...work.slice(1)] } }, win, seeds[0],
			);
			if (!clears(result) || clears(short)) throw Error(key + ' cargo checks lost');
			return {
				key, ...compareScores({ card, measure }, (pins, seed) => kitLine.run(cargo, pins, seed)),
				jobs: work.length,
				orders: new Set(result.marks.flatMap((m) => m.request ? [m.key] : [])).size,
				full: values(result), missingPiece: values(short),
			};
		});
		const intake = junior.find((s) => s.key === 'upload-intake/2');
		const upload = [[0, 0], [0, 2], [1, 2], [1, 3]].map(([write, interval]) => {
			const run = intake.measure([1, write, interval, 0, 0, 0], seeds[0]);
			return { write, interval: intake.card.sockets[2].options[interval], checks: values(run) };
		});

		// Two cross-goal checks. Restore a simultaneous burst, then try a verified
		// migration schedule on a different fleet with its own background traffic.
		const budget = junior.find((s) => s.key === 'request-path/3').card;
		const load = { ...budget.load, requests: budget.load.requests.map((d) => ({ ...d, at: 0 })) };
		const renewal = layouts(budget).map((pins) => values(path.run({ ...budget, load }, pins, seeds[0])));
		const migration = ['hash-ring/3', 'growing-pains/1'].map((key) => {
			const board = junior.find((s) => s.key === key);
			return [0, 1].map((replay) => ({
				key, replay: board.card.sockets[3].options[replay],
				results: seeds.map((seed) => values(board.measure([1, 1, 1, replay, 3, 3], seed))),
			}));
		});

		// Resize the bursts in the existing two-host lab. The platform, fiber and
		// service time stay fixed. Count each incident independently using its dispatch time.
		const { platform } = await import(src + 'kit-platform.ts');
		const { runModules } = await import(src + 'modules.ts');
		const packages = platform.visits.filter((v) => v.at === 0 && v.subject === 'Package');
		const search = platform.visits.find((v) => v.subject === 'Blueprint');
		const waves = [0, 320, 620];
		const burst = (orders) => ({
			...platform,
			visits: waves.flatMap((at) => orders.map((v) => ({ ...v, at }))),
			goals: [['normal', 'Healthy', orders.length], ['outage', 'Maintenance', 2 * orders.length], ['lease', 'CPUs', 4, true]],
		});
		const four = burst(packages);
		const even = burst([...packages.slice(0, 2), search, search]);
		const skew = burst([...packages.slice(0, 3), search]);
		function run(card, pins) {
			const answers = runModules(card, pins, seeds[0]).marks.filter((m) => m.pad === 0 && m.slip);
			if (answers.length !== card.visits.length) throw Error('Missing dispatch');
			return waves.map((at) => {
				const group = answers.filter((m) => m.request.at === at);
				return {
					timely: group.filter((m) => m.slip.complete && !m.slip.late).length,
					elapsed: group.map((m) => m.at - at),
				};
			});
		}
		const placements = [[2, 2, 0, 0], [2, 0, 2, 0], [2, 2, 2, 0], [2, 2, 2, 2]];
		const failure = placements.map((sockets) => run(four, [2, 2, ...sockets]));
		const mix = [even, skew].map((card) => {
			let wins = 0;
			const options = layouts(card);
			for (const pins of options) {
				if (clears(runModules(card, pins, seeds[0]))) wins++;
			}
			return { space: options.length, wins, sample: run(card, [2, 2, 1, 2, 1, 2]) };
		});
		return {
			chapters: chapters.length, goals, kits: kitShifts.filter((s) => s.rank === 'Junior').length,
			rows, feedTest, projection, paths, farm, upload, renewal, migration, failure, mix,
		};
	});
	assert.deepEqual(audit.rows.map((r) => r.key), audit.goals);
	for (const r of [...audit.farm, ...audit.paths, ...audit.projection])
		assert.equal(r.differences, 0, r.key + ' changed score');
	assert.equal(audit.feedTest.revision.correct, audit.feedTest.revision.count);
	assert.equal(audit.feedTest.reversedAsPage, false);
	for (const goal of audit.farm) assert.equal(goal.orders, goal.jobs);
	console.log(JSON.stringify(audit, null, 2));
} finally {
	await browser.close();
}
