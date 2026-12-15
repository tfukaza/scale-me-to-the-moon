// Sweep the playable socket positions. Count distinct control vectors, including symmetric ones.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	const yard = process.env.YARD_URL ?? 'http://127.0.0.1:5197';
	await page.goto(yard + '/preview/pallet-works?mode=kits&chapter=app-outages', { waitUntil: 'networkidle' });
	const rows = await page.evaluate(async () => {
		const src = '/src/lib/pallet/works/';
		const { juniorKits } = await import(src + 'catalog.ts');
		const { passes } = await import(src + 'playback.ts');
		const { juniorWins } = await import(src + '__tests__/junior-wins.ts');
		let previous, common;
		return juniorKits.map(({ card, key, measure, total, chapter }) => {
			const name = key.slice(5);
			const settings = card.sockets.reduce((count, socket) => count * socket.options.length, 1);
			const winners = new Set();
			let fewest = Infinity;
			for (let i = 0; i < settings; i++) {
				let remaining = i;
				const pins = card.sockets.map((s) => {
					const result = remaining % s.options.length;
					remaining = Math.floor(remaining / s.options.length);
					return result;
				});
				const r = measure(pins, 7143);
				if (!r.checks.every(passes)) continue;
				winners.add(i);
				fewest = Math.min(fewest, pins.filter((n, j) => card.start[j] !== n).length);
			}
			const kept = card.goal === 1 ? null : previous.intersection(winners).size;
			common = card.goal === 1 ? winners : common.intersection(winners);
			previous = winners;
			const checks = (p) => measure(p, 7143).checks.map((c) => c.value);
			return {
				name,
				chapter,
				settings,
				winners: winners.size,
				fewest,
				kept,
				all: card.goal === total && total > 1 ? common.size : null,
				starter: checks(card.start),
				example: checks(juniorWins[name]),
			};
		});
	});
	assert.equal(rows.length, 52);
	for (const row of rows) assert(row.winners > 0 && row.fewest > 0, row.name);
	console.log(
		JSON.stringify(
			{
				layouts: rows.reduce((n, r) => n + r.settings, 0),
				oneEdit: rows.filter((r) => r.fewest === 1).length,
				mandatoryChanges: rows.filter((r) => r.kept === 0).length,
				oneDesign: rows.filter((r) => r.all > 0).length,
				rows,
			},
			null,
			2,
		),
	);
} finally {
	await browser.close();
}
