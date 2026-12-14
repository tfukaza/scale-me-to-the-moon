// Run against the isolated Vite preview. Solve through the actual chapter and
// part buttons, then sample every event with the in-game renderer.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.YARD_URL ?? 'http://127.0.0.1:5197';
const browser = await chromium.launch();
async function verifyKits(p, phone) {
	const hit = async (name) => {
		const button = p.getByRole('button', { name, exact: true });
		if (phone) await button.tap();
		else await button.click();
	};
	const pad = async (i) => p.locator('[data-pad="' + i + '"]').click();
	const grade = async (expected) => {
		await hit('Finish');
		assert.equal(await p.locator('.result.passed').count(), expected ? 1 : 0);
	};
	const note = async (match) => assert.match(await p.locator('.order').innerText(), match);
	p.setDefaultTimeout(3600);
	await p.goto(base + '/preview/pallet-works?chapter=rocket-kits', { waitUntil: 'networkidle' });
	await grade(false);
	await pad(2);
	await hit('None');
	await pad(1);
	await hit('Skip box');
	await hit('Add on read');
	await hit('All');
	await grade(true);
	await hit('Next goal →');
	const pitch = () =>
		p.locator('.cutaway canvas').evaluate((c) => (c.getBoundingClientRect().width / c.width) * devicePixelRatio);
	const before = await pitch();
	await hit('Enlarge packet');
	const after = await pitch();
	assert(after > before, 'Packet should actually enlarge');
	for (const n of [before, after]) assert(Math.abs(n - Math.round(n)) < 0.001, 'Subpixel pitch ' + n);
	assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	await hit('Reduce packet');
	await hit('▶ Run');
	await p.waitForTimeout(700);
	assert(
		await p.evaluate(() => {
			const top = document.querySelector('.cutaway').getBoundingClientRect();
			const app = document.querySelector('[data-pad="1"]').getBoundingClientRect();
			const dock = document.querySelector('[data-pad="0"]').getBoundingClientRect();
			return top.top >= -1 && top.bottom < innerHeight && app.bottom < innerHeight && dock.bottom < innerHeight;
		}),
		'Run keeps the packet, launch dock and Node.js visible',
	);
	await hit('Pause packet');
	await grade(false);
	await hit('Trace late reply');
	await note(/58 ms late/);
	await hit('Next box');
	await note(/Crew 5/);
	await hit('Previous box');
	await note(/Crew 4/);
	await pad(2);
	await hit('All');
	await hit('Nose cone');
	await pad(1);
	await hit('Clone box');
	await hit('Add on read');
	await hit('None');
	await grade(false);
	await hit('Trace gap');
	await note(/Nose cone missing/);
	await pad(1);
	await hit('Add on read');
	await hit('Nose cone');
	await grade(true);
	await note(/5 prepacked · 1 direct/);
	const box = p.locator('.cutaway canvas');
	const pixels = () => box.evaluate((c) => c.toDataURL());
	const delivered = await pixels();
	await hit('Saved box');
	await note(/5\/6 current before lookup/);
	assert.notEqual(await pixels(), delivered);
	await hit('Delivery');
	assert.equal(await pixels(), delivered);
	await hit('Extra shift · A bigger fleet');
	await grade(false);
	await pad(2);
	await hit('Fuel tank');
	await pad(1);
	await hit('Add on read');
	await hit('Fuel tank');
	await grade(false);
	await pad(5);
	await hit('Keep 8 s');
	await grade(false);
	await hit('Trace gap');
	await note(/Nose cone outdated/);
	await pad(5);
	await hit('Purge');
	await grade(true);
	await hit('Goal 3');
	await grade(false);
	await note(/0 correct pairs · 2 shipped/);
	await hit('Trace joint');
	await note(/connectors differ/);
	await pad(1);
	await hit('Same stamp');
	await hit('Nozzle key');
	await hit('Same stamp');
	await grade(false);
	await note(/2 correct pairs · 4 shipped/);
	await pad(1);
	await hit('Connector');
	await hit('Nozzle key');
	await hit('Connector');
	await grade(true);
	const seated = await pixels();
	await hit('Inspect return');
	await note(/2 correct pairs · 2 shipped/);
	assert.equal(await pixels(), seated, 'Inspect return should show the seated engine');
	await hit('Finish');
	await hit('Extra shift · The spare nozzle');
	await grade(false);
	await note(/2 correct pairs · 3 shipped/);
	await hit('Trace joint');
	await note(/stripe counts differ/);
	const trace = await pixels();
	await hit('Next pair');
	await hit('Previous pair');
	await note(/stripe counts differ/);
	assert.equal(await pixels(), trace, 'Back should restore the same incompatible joint');
	await hit('Fit marks');
	await hit('Position');
	await hit('Stripes');
	await grade(false);
	await note(/0 correct pairs · 0 shipped/);
	await hit('Trace joint');
	await note(/positions differ/);
	await hit('Fit marks');
	await hit('Position');
	await grade(true);
	await note(/2 correct pairs · 2 shipped/);
	await hit('Original load');
	await grade(true);
	await hit('Goal 4');
	await grade(false);
	await hit('Trace edit');
	await note(/2 pips · Rows 3 and 4/);
	await hit('Next step');
	await note(/Replace embedded cone/);
	await pad(2);
	await hit('Cone index');
	await grade(false);
	await hit('Trace edit');
	for (const match of [
		/Row 3 · Replace/,
		/Row 3 · Update cone index/,
		/Row 4 · Replace/,
		/Row 4 · Update cone index/,
		/saved/,
		/51 ms/,
	]) {
		await hit('Next step');
		await note(match);
	}
	await hit('After edit');
	await note(/After edit · Crew 1/);
	await hit('Previous box');
	await note(/Before edit · Crew 1/);
	await pad(1);
	await hit('Link');
	await pad(2);
	await hit('Scan');
	await grade(false);
	await hit('Trace reply');
	await note(/108 ms/);
	await pad(2);
	await hit('Cone index');
	await grade(true);
	await note(/92 ms · 4 models/);
	await hit('Blueprint rows');
	await note(/4\/6 checked/);
	await hit('Delivery');
	await hit('Extra shift · Engine recall');
	await grade(false);
	await pad(1);
	await hit('Embed');
	await hit('Engine');
	await hit('Link');
	await pad(2);
	await hit('Engine index');
	await grade(true);
	await note(/92 ms · 4 models/);
	await hit('Newsletter comparison');
	assert.equal(await p.locator('h1').innerText(), 'Landing day');
	console.log('Verified kits, stale stock, surge, pair replay, compound keys and both blueprint edits');
}
async function checkTouch(p) {
	await p.setViewportSize({ width: 360, height: 640 });
	await p.goto(base + '/preview/pallet-works?chapter=rocket-kits&goal=3&extra=1', { waitUntil: 'networkidle' });
	const tap = (name) => p.getByRole('button', { name, exact: true }).tap();
	await tap('Finish packet');
	await tap('Inspect joint');
	const fits = () =>
		p.evaluate(() => {
			const packet = document.querySelector('.cutaway canvas').getBoundingClientRect();
			const deck = document.querySelector('.field canvas');
			const unit = deck.getBoundingClientRect().width / deck.width;
			const label = document.querySelector('[data-pad="1"]').getBoundingClientRect();
			// The press bed ends above the machine anchor, 37 native pixels above the label.
			return (
				packet.top >= -1 &&
				label.top - 37 * unit < innerHeight &&
				document.documentElement.scrollWidth <= innerWidth
			);
		});
	assert(await fits(), 'Keep both the split parts and the press bed visible on a short phone');
	await tap('Next pair');
	assert(await fits(), 'Keep a coupled engine visible in the same space');
	await tap('Previous pair');
	await tap('Enlarge packet');
	assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	await p.goto(base + '/preview/pallet-works?chapter=marketplace', { waitUntil: 'networkidle' });
	await p.getByRole('button', { name: 'Finish', exact: true }).tap();
	const machine = p.locator('[data-pad="0"]');
	await machine.tap();
	await p.locator('[data-part="1"]').waitFor();
	const visible = await machine.evaluate((el) => {
		const label = el.getBoundingClientRect(),
			rack = document.querySelector('.fitter').getBoundingClientRect();
		return rack.top >= -1 && rack.bottom <= innerHeight && label.top >= rack.bottom && label.bottom <= innerHeight;
	});
	assert(visible, 'Keep the selected machine and the parts drawer in view at 360 × 640');
	await p.locator('[data-part="1"]').tap();
	assert.equal(await p.locator('[data-part="1"]').getAttribute('aria-pressed'), 'true');
	await p.getByRole('button', { name: 'Close parts' }).tap();
	await p.getByRole('button', { name: 'Undo' }).tap();
	await p.setViewportSize({ width: 375, height: 812 });
	await p.goto(base + '/preview/pallet-works?chapter=celebrity&goal=2', { waitUntil: 'networkidle' });
	const gap = await p.evaluate(() => {
		const app = document.querySelector('[data-pad="1"]').getBoundingClientRect();
		const store = document.querySelector('[data-pad="4"]');
		return store.getBoundingClientRect().top - parseFloat(getComputedStyle(store, '::before').height) - app.bottom;
	});
	assert(gap >= 0, 'Store and app label overlap when the floor is narrow');
	const button = (name) => p.getByRole('button', { name, exact: true }).tap();
	await button('Finish');
	await button('Trace late reply');
	const top = await p.evaluate(() => {
		const label = document.querySelector('[data-pad="0"]').getBoundingClientRect();
		const canvas = document.querySelector('.field canvas');
		const pitch = canvas.getBoundingClientRect().width / canvas.width;
		return (label.top - canvas.getBoundingClientRect().top) / pitch - 37;
	});
	assert(top > 199, 'Receiving crane clipped on phone');
}
try {
	for (const [width, height, deviceScaleFactor] of [
		[1280, 910, 1.25],
		[390, 844, 2.625],
	]) {
		const errors = [];
		const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: width < 500 });
		p.on('pageerror', (e) => errors.push(e.stack));
		p.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		await p.goto(base + '/preview/pallet-works', { waitUntil: 'networkidle' });
		await p.waitForSelector('[data-pad]');
		const report = await p.evaluate(async () => {
			const src = '/src/lib/pallet/works/';
			const { shifts, extras } = await import(src + 'catalog.ts');
			const { Playback } = await import(src + 'playback.ts');
			const { printFloor, worksArt, geometry } = await import(src + 'floor.ts');
			const art = await worksArt();
			const canvas = document.createElement('canvas');
			const wins = new Map();
			for (const [file, name] of [
				['line', 'line'],
				['path', 'path'],
				['fleet', 'fleet'],
				['records', 'record'],
			]) {
				const group = (await import(src + file + '.ts'))[file];
				const pins = (await import(src + '__tests__/' + file + '-wins.ts'))[name + 'Wins'];
				group.cards.forEach((c, i) => wins.set(c.id + '/' + c.goal, pins[i]));
			}
			const report = { total: 0, frames: 0, issues: [], crops: [], traces: [] };
			const get = (s) => document.querySelector(s);
			const tap = async (s) => {
				const el = typeof s === 'string' ? get(s) : s;
				if (!el || el.disabled) throw Error('button unavailable ' + s);
				el.click();
				await Promise.resolve();
				await Promise.resolve();
			};
			const action = async (name) =>
				tap([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name));
			for (const shift of shifts) {
				try {
					const key = shift.key;
					const c = shift.card;
					await tap('.pick');
					const body = get('dialog[open] .window-body');
					if (!body || body.scrollWidth > body.clientWidth + 1) throw Error('Chapters window');
					if (!get('[data-shift="' + key + '"]')) await action(shift.rank);
					await tap('[data-shift="' + key + '"]');
					if (get('h1').textContent !== c.title) throw Error('Did not enter goal');
					const checkCrop = () => {
						// The taller extra brief moves the board and scroll origin.
						const box = get('.field').getBoundingClientRect();
						for (const b of document.querySelectorAll('[data-pad]')) {
							const r = b.getBoundingClientRect();
							if (
								r.bottom > box.bottom + 1 ||
								r.left < box.left - 1 ||
								r.right > box.right + 1 ||
								b.scrollWidth > b.clientWidth + 2
							)
								report.crops.push(key + ' ' + b.textContent.trim() + ' ' + Math.round(r.bottom - box.bottom));
						}
					};
					checkCrop();
					await action('Finish');
					if (!get('.result') || get('.result.passed')) throw Error('Starter grade');
					await action('Receipts');
					const list = get('dialog[open] .window-body');
					if (!list || list.scrollWidth > list.clientWidth + 1) throw Error('Receipt window');
					const note = get('.entry').lastChild.textContent.trim();
					await tap('.entry');
					if (get('dialog[open]') || !get('.slip p').textContent.includes(note)) throw Error('Receipt jump');
					await action('Finish');
					const target = wins.get(key);
					let pad = -1;
					for (const [j, setting] of target.entries()) {
						if (c.start[j] === setting) continue;
						if (pad !== c.sockets[j].pad) {
							pad = c.sockets[j].pad;
							await tap('[data-pad="' + pad + '"]');
						}
						await tap('[data-slot="' + j + '"]');
						await tap('[data-part="' + setting + '"]');
					}
					await action('Finish');
					if (!get('.result.passed')) throw Error('Edited grade ' + get('.result')?.textContent);
					checkCrop();
					const layout = geometry(
						get('.field').clientWidth,
						innerHeight,
						devicePixelRatio,
						c.pads.length,
						c.pads[0].kind === 'client',
					);
					for (const pins of [c.start, target]) {
						const play = new Playback(shift, pins);
						const draw = printFloor(canvas, layout.b, layout.positions, art, play);
						const times = new Set([0, play.receipt.duration]);
						for (const m of play.receipt.marks) {
							times.add(m.at);
							times.add((m.at + (m.until ?? m.at + play.span)) / 2);
						}
						for (const t of [...times].sort((a, b) => a - b)) {
							play.seek(t);
							draw(t, false);
							report.frames++;
						}
						play.seek(0);
						draw(0, true);
						if (innerWidth >= 1000)
							report.traces.push({
								key,
								rank: shift.rank,
								title: c.title,
								win: pins === target,
								checks: play.receipt.checks,
							});
					}
					const extra = extras.get(shift);
					if (extra) {
						await action('Extra shift · ' + extra.card.title);
						if (get('h1').textContent !== extra.card.title) throw Error('No extra load');
						checkCrop();
						await action('Finish');
						if (get('.result.passed') || !get('.result').textContent.includes('85.71'))
							throw Error('Extra workload should bottleneck on reads');
						await action('Trace late reply');
						if (!get('.slip').textContent.includes('28 ms late')) throw Error('Wrong deadline');
						await action('Finish');
						await tap('[data-pad="4"]');
						await action('8 s');
						await action('Finish');
						await action('Trace gap');
						if (!get('.slip').textContent.includes('Redis still holds #9')) throw Error('Missing stale copy');
						await tap('[data-pad="4"]');
						await action('Purge');
						await action('Finish');
						if (!get('.result.passed')) throw Error('Extra workload failed');
						await action('Original load');
						await action('Finish');
						if (!get('.result.passed') || !get('[data-pad="4"]').textContent.includes('Off'))
							throw Error('Lost prior build');
					}
					report.total++;
				} catch (e) {
					report.issues.push(shift.key + ' ' + e.stack);
					document.querySelectorAll('dialog[open]').forEach((e) => e.close());
				}
			}
			return report;
		});
		await verifyKits(p, width < 500);
		if (width < 500) await checkTouch(p);
		console.log({
			width,
			total: report.total,
			frames: report.frames,
			crops: [...new Set(report.crops)].slice(0, 20),
			issues: report.issues.slice(0, 5),
			errors: errors.slice(0, 3),
		});
		if (errors.length || report.issues.length || report.crops.length) process.exitCode = 1;
		assert.equal(report.total, 88);
		if (process.env.WORKS_PROOF && report.traces.length)
			(await import('node:fs')).writeFileSync(process.env.WORKS_PROOF, JSON.stringify(report.traces));
		await p.close();
	}
} finally {
	await browser.close();
}
