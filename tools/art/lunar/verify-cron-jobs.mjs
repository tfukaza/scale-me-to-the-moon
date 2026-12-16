// Exercise the actual stamp fitter, schedule and replay in an isolated browser.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = (process.env.YARD_URL || 'http://127.0.0.1:5197') + '/preview/pallet-works';
const browser = await chromium.launch();
async function play(width, height, deviceScaleFactor) {
	const phone = width < 500;
	const p = await browser.newPage({
		viewport: { width, height },
		deviceScaleFactor,
		hasTouch: phone,
		reducedMotion: 'reduce',
	});
	const errors = [];
	p.on('pageerror', (e) => errors.push(e.message));
	p.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	p.setDefaultTimeout(5000);
	const hit = (name) => {
		const b = p.getByRole('button', { name, exact: true });
		return phone ? b.tap() : b.click();
	};
	const note = async (pattern) => assert.match(await p.locator('.order').innerText(), pattern);
	const grade = async (ok, pattern) => {
		await hit('Finish packet');
		assert.equal(await p.locator('.result.passed').count(), Number(ok));
		await note(pattern);
		assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	};
	const fit = async (letter, ...choices) => {
		await hit('Cron ' + letter + ' · Fit parts');
		for (const option of choices) await hit(option);
		await hit('Close parts');
	};
	await p.goto(base, { waitUntil: 'networkidle' });
	await p.locator('.pick').click();
	await hit('Cron jobs');
	await hit('Next box');
	await note(/Lookup stamps/);
	assert.doesNotMatch(await p.locator('.contents').innerText(), /v1/);
	await hit('Next box');
	await note(/Read at 8 ms/);
	await hit('Next box');
	await note(/need v2 since 100 ms/);
	await grade(false, /0\/4 current/);
	await fit('A', 'First dispatch', '+300 ms');
	await grade(false, /reached Redis at 628 ms/);
	await fit('A', 'First dispatch', '+150 ms');
	await hit('Run packet');
	await p.waitForTimeout(250);
	await hit('Pause packet');
	await hit('Speed');
	await hit('Run packet');
	await grade(true, /4\/4 current/);
	await hit('Next goal →');
	await note(/carried over/);
	await grade(false, /0\/12 current/);
	await fit('A', 'Cone X', 'Tank T', 'Repeat', 'Every 500 ms');
	await fit('B', 'Cone X', 'Tank T', 'First dispatch', '+300 ms');
	await grade(true, /12\/12 current/);
	await hit('Undo');
	await grade(false, /current/);
	await fit('B', 'First dispatch', '+300 ms');
	await grade(true, /2000 ms CPU/);
	await hit('Next goal →');
	await grade(false, /4\/8 current/);
	await fit('A', 'Nozzle B', 'Cone X', 'Repeat', 'Every 1 s');
	await fit('B', 'Cone X', 'Nozzle B');
	await grade(false, /8\/8 current.*4 unchanged copies/);
	await note(/2 unchanged/);
	await fit('B', 'Repeat', 'Every 2 s');
	await grade(true, /1000 ms CPU/);
	await fit('B', 'Nozzle B');
	await fit('A', 'Nozzle B');
	await grade(true, /1160 ms CPU · longest wait 73 ms/);
	await fit('B', 'First dispatch', '+450 ms');
	await grade(false, /6\/8 current.*reached Redis at 610 ms/);
	await p.reload({ waitUntil: 'networkidle' });
	await grade(false, /4\/8 current/);
	await hit('Cron A · Fit parts');
	await hit('2650');
	await note(/Lookup stamps.*Read Receipt/);
	assert.doesNotMatch(await p.locator('.contents').innerText(), /v1/);
	await hit('Next receipt');
	await hit('Next receipt');
	await note(/v3 ready/);
	assert.deepEqual(errors, []);
	console.log(width, 'ok · Cron jobs, 3 goals, both final schedules, tracing, pause, undo, reload');
	await p.close();
}
try {
	await play(1280, 900, 1.25);
	if (!process.argv.includes('--desktop')) await play(390, 844, 2.625);
} finally {
	await browser.close();
}
