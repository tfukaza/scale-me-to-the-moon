// On the game server, play every board from the actual title screen.
// Only this runner loads fixtures. All edits, navigation and grading use the UI.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack, trace, wire } from './construction.mjs';

const browser = await chromium.launch();
const phone = process.argv.includes('--phone');
const page = await browser.newPage({
	viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 810 },
	deviceScaleFactor: phone ? 2.625 : 1.25,
	hasTouch: phone,
	reducedMotion: 'reduce',
});
// A Vite hot reload during a gesture can replace the board mid-drag.
await page.routeWebSocket('**/*', () => {});
page.setDefaultTimeout(6500);
const errors = [];
page.on('pageerror', (error) => errors.push(error.stack));
page.on('console', (m) => {
	if (m.type() === 'error') errors.push(m.text());
});
const tap = (l) => (phone ? l.tap() : l.click());
const pick = (s) => tap(page.locator(s));
const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
const stamps = async (slot, changed) => {
	await openRack(page, 1, tap);
	for (let bit = 1; bit <= changed; bit *= 2)
		if (changed & bit) await pick('button[data-stamp="' + slot + '-' + bit + '"]');
};
const bay = (slot) => page.locator(`[data-module-slot="${slot}"]`);
const tile = (pad, position) => page.locator(`[data-module-pad="${pad}"][data-tile="${position}"]`);
const move = async (pad, from, to) => {
	await openRack(page, pad, tap);
	if (phone) {
		await tap(tile(pad, from));
		await tap(tile(pad, to));
	} else await tile(pad, from).dragTo(tile(pad, to));
};
const install = async (slot, name) => {
	await pick(`[data-module-part="${name}"]`);
	await tap(bay(slot));
	assert((await bay(slot).getAttribute('aria-label')).includes(name), `${name} in slot ${slot}`);
};
const connected = () =>
	page
		.locator('[data-module-slot][data-connected]')
		.evaluateAll((tiles) => tiles.map((t) => Number(t.dataset.moduleSlot)).sort((a, b) => a - b));
const seek = (time) =>
	page.getByRole('slider', { name: 'Replay', exact: true }).evaluate((input, t) => {
		input.valueAsNumber = t;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}, time);
const checkStampFlow = async (filter, router) => {
	assert.deepEqual(await connected(), [filter]);
	assert.equal(await bay(router).getAttribute('data-tile'), '2');
	assert.match(await bay(filter).getAttribute('aria-label'), /(Left|Right) · Filter/);
	assert.match(await bay(router).getAttribute('aria-label'), /Front · Router/);
	await tap(page.locator('[data-close-stock]'));
	for (const [time, stamp, slot, owner] of [
		[4, '1-1', filter, null],
		[7, '1-1', router, 'A'],
		[13, null, null, null],
		[23, '1-2', router, 'B'],
		[223, '2-2', router, 'B'],
	]) {
		await seek(time);
		assert.equal(await page.locator('button[data-stamp]').count(), 0, 'closed tray leaked switches');
		if (stamp) assert.equal(await page.locator('[data-reading]').getAttribute('data-owner'), owner);
		assert.deepEqual(
			await page.locator('[data-reading]').evaluateAll((keys) => keys.map((k) => k.dataset.stamp)),
			stamp ? [stamp] : [],
		);
		assert.deepEqual(
			await page
				.locator('[data-module-slot][data-working]')
				.evaluateAll((bays) => bays.map((b) => Number(b.dataset.moduleSlot))),
			slot === null ? [] : [slot],
			`active module at ${time} ms`,
		);
	}
};
const tally = async (i) => {
	await hit('Chapters');
	assert.match(
		await page.locator('dialog[open]').innerText(),
		new RegExp('^' + i + ' / 116 goals cleared', 'm'),
	);
	await hit('Close chapters');
};
const finish = async (ok) => {
	await hit('Finish');
	await page.locator('.result').waitFor();
	assert.equal(await page.locator('.result.passed').count(), Number(ok));
	assert(
		await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
		'horizontal overflow',
	);
};
const brief = page.locator('.brief');
async function checkAccess(pad) {
	await openRack(page, pad, tap);
	const policy = page.locator('[data-access-policy]');
	const left = tile(pad, 0);
	const front = tile(pad, 2);
	assert.match(await left.getAttribute('aria-label'), /Left · Clone/);
	assert.equal(await policy.count(), 0);
	await pick('[data-module-part="Filter"]');
	assert.match(await front.getAttribute('aria-label'), /Clone → Filter · Hits skip Filter/);
	assert.match(await tile(pad, 1).getAttribute('aria-label'), /Clone \+ Filter · Hits skip Filter/);
	await tap(front);
	assert.match(await policy.getAttribute('aria-label'), /Members → Deny all/);
	await finish(false);
	assert.match(await brief.innerText(), /Redis hit skipped Filter/);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);

	// Same membership policy, different path through the same machines.
	await move(pad, 2, 0);
	assert.match(await left.getAttribute('aria-label'), /Left · Filter/);
	assert.match(await front.getAttribute('aria-label'), /Front · Clone/);
	await finish(true);
	// The revoked draft stops at Filter. The public nozzle lookup
	// crosses the same Filter and continues to Clone.
	await seek(3236);
	assert.match(await left.getAttribute('aria-label'), /Blocked/);
	assert.equal(await front.getAttribute('data-working'), null);
	await seek(3328);
	assert.match(await policy.getAttribute('class'), /\bchecking\b/);
	assert.equal(await front.getAttribute('data-working'), null);
	await seek(3332);
	assert.doesNotMatch(await policy.getAttribute('class'), /\bchecking\b/);
	assert.match(await front.getAttribute('aria-label'), /Working/);
	await move(pad, 2, 1);
	await finish(false);
	assert.match(await brief.innerText(), /Redis hit skipped Filter/);
	await hit('Undo');
	// Either rear mount can feed the front. Removing Clone bypasses
	// Redis entirely; correct but repeated generations cost more.
	await move(pad, 0, 1);
	assert.match(await tile(pad, 1).getAttribute('aria-label'), /Right · Filter/);
	await finish(true);
	await openRack(page, pad, tap);
	await pick('[data-module-part="Empty"]');
	await tap(front);
	await finish(false);
	assert.match(await brief.innerText(), /Tokens · 4000 > 2800/);
	await hit('Undo');
	await move(pad, 1, 0);
	await tap(policy);
	await finish(false);
	assert.match(await brief.innerText(), /Wrong refusal/);
	await openRack(page, pad, tap);
	await tap(policy);
	await finish(false);
	assert.match(await brief.innerText(), /Private draft leaked/);
	await openRack(page, pad, tap);
	await tap(policy);
	assert.match(await policy.getAttribute('aria-label'), /Members → Deny all/);
	await pick('[data-module-part="Empty"]');
	await tap(left);
	assert.equal(await policy.count(), 0);
	await hit('Undo');
	assert.equal(await page.locator('.fitter').count(), 0);
	await finish(true);
	await page.reload({ waitUntil: 'networkidle' });
	await openRack(page, pad, tap);
	await policy.waitFor();
	assert.match(await front.getAttribute('aria-label'), /Filter → Clone/);
}
async function launchTray() {
	const button = page.getByRole('button', { name: 'Enlarge packet', exact: true });
	assert.equal(await button.getAttribute('aria-describedby'), 'packet-description');
	const summary = await page.locator('#packet-description').textContent();
	await hit('Enlarge packet');
	const packet = brief.locator('canvas').first();
	await packet.waitFor();
	const label = await packet.getAttribute('aria-label');
	assert.equal(label, summary, 'dock and enlarged packet should describe the same tray');
	await hit('Reduce packet');
	return label;
}
const checkDirect = async () => {
	assert.deepEqual(await connected(), [6]);
	assert.match(await bay(1).getAttribute('aria-label'), /Empty/);
	assert.match(await bay(6).getAttribute('aria-label'), /Filter/);
	for (const size of [1, 4]) {
		assert.equal(await page.locator(`[data-route="0-${size}"]`).getAttribute('aria-pressed'), 'false');
		assert.equal(await page.locator(`[data-route="2-${size}"]`).getAttribute('aria-pressed'), 'true');
	}
};
const checkHybrid = async (filter, clone) => {
	assert.deepEqual(await connected(), [1, 6]);
	assert.match(await bay(filter).getAttribute('aria-label'), /(Left|Right) · Filter/);
	assert.match(await bay(clone).getAttribute('aria-label'), /(Left|Right|Front) · Clone/);
	await finish(true);
	assert.match(await launchTray(), /#12 box · #11 direct/);
	assert.match(await page.locator('.result').textContent(), /32 box updates · 96 DB lookups/);
};
// CPU work can shift a queue by a fraction of a millisecond. Compare the
// traced crew, measured DB wait and deadline against that visit's receipt.
async function checkReaderDelay(crew) {
	const summary = await brief.locator('.inspect').innerText();
	const delay = summary.match(/^Crew (\d+) · DB wait ([\d.]+) ms · ([\d.]+) ms late$/);
	assert(delay, summary);
	const [, recipient, wait, late] = delay.map(Number);
	assert.equal(recipient, crew);
	assert(late > 0 && wait >= late, summary);
	await trace(page, tap);
	assert.equal(await brief.locator('.inspect').innerText(), summary);
	assert.match(await page.locator('.machine.miss').innerText(), /PostgreSQL/);
	const [time, end] = await page
		.getByRole('slider', { name: 'Replay', exact: true })
		.evaluate((slider) => [slider.valueAsNumber, Number(slider.max)]);
	assert(time > 0 && time < end, 'trace should rewind to the late delivery');
	await hit('Receipts');
	const entries = page.locator('dialog[open] .entry');
	const chosen = await page.locator('dialog[open] .entry.chosen').innerText();
	assert.equal(Number.parseFloat(chosen), time);
	assert(chosen.includes(`Crew ${crew} · ${200 + late} ms total · ${late} ms late · 10/10 present`), chosen);
	const read = await entries.filter({ hasText: `Crew ${crew} · DB read` }).last().innerText();
	assert(read.endsWith(`Wait ${wait} ms`), read);
	for (const stamp of await entries.locator('small').allInnerTexts()) {
		const match = stamp.match(/^(\d+(?:\.\d+)?) ms\b/i);
		assert(match && Number(match[1]) <= time, `unexpected receipt at ${time} ms: ${stamp}`);
	}
	await hit('Close receipts');
}
async function checkLaunchReaders() {
	await checkHybrid(6, 1);
	// Move Filter to the front. Clone fills the tray before Filter
	// can ask for more, so the lower lookup count hides a stale result.
	await move(1, 1, 2);
	assert.equal(await bay(6).getAttribute('data-tile'), '2');
	assert.equal(await bay(1).getAttribute('data-lead'), '2');
	await finish(false);
	assert.match(await brief.innerText(), /66\.67%/);
	assert.match(await page.locator('.result').textContent(), /32 box updates · 80 DB lookups/);
	assert.match(await brief.innerText(), /Missing #11 · Full tray skipped Filter/);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
	// Swapping changes the order. One direct item arrives before the
	// saved copies fill the remaining spaces in that same tray.
	await move(1, 2, 0);
	await finish(true);
	await hit('Receipts');
	const entries = page.locator('dialog[open] .entry');
	const handoff = 'Crew 1 · Filter → Clone · 1 on tray';
	const transfer = await entries.filter({ hasText: handoff }).first().innerText();
	const delivery = await entries.filter({ hasText: /Crew 1 · .*10\/10 present.*Filter → Clone/ }).first().innerText();
	const at = Number.parseFloat(transfer);
	assert(at > 0 && at < Number.parseFloat(delivery), transfer);
	await hit('Close receipts');
	await seek(at);
	assert.equal(await brief.locator('.inspect').innerText(), handoff);
	assert.equal(await launchTray(), '#9');
	await checkHybrid(1, 6);
	await move(1, 2, 1);
	assert.equal(await bay(1).getAttribute('data-lead'), '0');
	assert.equal(await bay(6).getAttribute('data-tile'), '1');
	await checkHybrid(1, 6);
	await hit('Undo');
	assert.equal(await bay(6).getAttribute('data-tile'), '2');
	await move(1, 2, 1);
	// Removing each parallel reader loses different receipts.
	for (const [slot, missing] of [
		[6, /Missing #10/],
		[1, /Missing #9/],
	]) {
		await install(slot, 'Empty');
		assert.deepEqual(await connected(), [slot === 1 ? 6 : 1]);
		await finish(false);
		assert.match(await brief.innerText(), missing);
		await hit('Undo');
	}
	await checkHybrid(1, 6);
	await hit('Extra shift · A workshop doubles');
	assert.match(await bay(1).getAttribute('aria-label'), /Filter/);
	assert.match(await bay(6).getAttribute('aria-label'), /Clone/);
	// The first build packed every workshop size, including a group of 32
	// that had no launches until now. Fetching it adds a second direct lookup.
	const newSize = page.locator('[data-route][aria-label*="New size"]');
	assert.deepEqual(await newSize.evaluateAll((keys) => keys.map((k) => k.dataset.route).sort()), ['0-2', '2-2']);
	assert.match(await brief.innerText(), /32 crews · Pack on write/);
	assert.equal(await newSize.and(page.locator('[aria-pressed="true"]')).getAttribute('data-route'), '0-2');
	await finish(false);
	assert.equal(await newSize.count(), 0);
	assert.match(await brief.innerText(), /92\.86% < 95%/);
	assert.match(await brief.innerText(), /Missing #12/);
	assert.match(await page.locator('.result').textContent(), /48 box updates .*Copy not ready at read/);
	await pick('[data-route="0-2"]');
	await pick('[data-route="2-2"]');
	assert.match(await brief.innerText(), /32 crews · Add on read/);
	assert.equal(await newSize.and(page.locator('[aria-pressed="true"]')).getAttribute('data-route'), '2-2');
	await finish(false);
	await checkReaderDelay(7);
	await pick('[data-switch="3"]'); // eight-second cache
	await finish(false);
	assert.match(await brief.innerText(), /Missing #11/);
	assert.doesNotMatch(await brief.innerText(), /Full tray skipped/);
	await pick('[data-switch="3"]'); // purge on launch
	await finish(true);
	assert.match(await brief.innerText(), /95\.24%/);
	await hit('Chapters');
	await hit('Original load');
	assert.match(await page.locator('[data-switch="3"]').getAttribute('aria-label'), /Off →/);
}
try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await page.locator('[data-build="0"]').waitFor();
	const plans = await page.evaluate(async () => {
		const dir = '/src/lib/pallet/works/';
		const { campaign } = await import(dir + 'course.ts');
		const { builds } = await import(dir + '__tests__/course-fixture.ts');
		return campaign.map(({ card, rank, key }) => ({
			title: card.title,
			key,
			rank,
			start: card.start,
			goal: card.goal,
			slots: card.sockets.map((s) => ({
				pad: s.pad,
				podGauge: s.podGauge,
				module: s.module,
				local: s.local,
				accessPolicy: s.accessPolicy,
				patch: s.patch,
				jack: s.jack,
				faces: s.faces,
				bits: (s.symbols ?? s.toggles)?.length,
			})),
			controls: card.controls,
			win: builds[card.id + '/' + card.goal],
		}));
	});
	assert.equal(plans.length, 116);
	assert.equal(await page.getByRole('button', { name: 'Goal 1', exact: true }).count(), 0);
	assert.equal(await page.getByRole('button', { name: 'Next box', exact: true }).count(), 0);
	assert.equal(await brief.locator('canvas').count(), 0);
	await hit('Hide goal');
	assert.equal(await page.getByRole('button', { name: 'Targets', exact: true }).count(), 0);
	await hit('Show goal');
	await hit('Chapters');
	for (const rank of ['Staff', 'Senior', 'Junior', 'New Grad']) {
		await hit(rank);
		assert.equal(await page.locator('[data-shift]').count(), plans.filter((p) => p.rank === rank).length);
	}
	await hit('Close chapters');
	await hit('Targets');
	assert.match(await page.locator('dialog[open]').innerText(), /80 ms/);
	assert.equal(await page.locator('dialog[open] .entry').count(), 0, 'receipts before the first run');
	await hit('Close receipts');
	for (const [i, plan] of plans.entries()) {
		console.log(i + 1, plan.key);
		assert.equal(await page.locator('h1').innerText(), plan.title);
		await tally(i);
		if (plan.key === 'kits/blog-data/1')
			assert.match(await page.locator('.ticket .target').innerText(), /20 cones by 200 ms/);
		if (plan.key === 'kits/short-links/1')
			assert.match(await page.locator('.ticket .target').innerText(), /60 ms · List by closing/);
		if (plan.key === 'kits/short-links/2')
			assert.match(await page.locator('.ticket .target').innerText(), /List at receipt · 100 ms each/);
		// Let the direct-read build continue into the busier launch workload.
		if (plan.key === 'kits/celebrity/2') {
			await checkDirect();
			// A touch player sees the two possible connections before committing either.
			await pick('[data-module-part="Clone"]');
			assert.equal(await tile(1, 0).getAttribute('data-mount-route'), 'independent');
			assert.equal(await tile(1, 2).getAttribute('data-mount-route'), 'from-right');
			assert.match(await tile(1, 0).getAttribute('aria-label'), /Clone \+ Filter/);
			assert.match(await tile(1, 2).getAttribute('aria-label'), /Filter → Clone/);
			assert.match(await page.locator('.caption .visible').innerText(), /Chain at front/);
			await pick('[data-module-part="Clone"]');
			assert.equal(await page.locator('[data-mount-route]').count(), 0);
			await checkDirect();
		} else await hit('Starter');
		if (phone && plan.key === 'kits/celebrity/2')
			await page.locator('main.flight').evaluate((floor) => floor.scrollTo(0, floor.scrollHeight));
		await finish(false);
		if (!phone && plan.key === 'kits/overnight-farm/2') {
			// Opening the lower fitter scrolls this desktop floor. The receipt
			// is beside the header, higher than the order it belongs to.
			const size = page.viewportSize();
			await page.setViewportSize({ width: 1440, height: 900 });
			await pick('[data-pad="5"]');
			await hit('Sidecar');
			await hit('Close parts');
			await finish(false);
			assert.match(await page.locator('.inspect').innerText(), /sidecars/);
			for (const selector of ['.console header', '.ticket.stamp']) {
				const rect = await page.locator(selector).boundingBox();
				assert(rect && rect.y >= -1, selector + ' clipped after Finish');
			}
			await page.setViewportSize(size);
			await hit('Starter');
		}
		if (plan.key === 'kits/celebrity/2') {
			assert.match(await brief.innerText(), /25%/);
			const order = await brief.locator('.order').boundingBox();
			assert(
				order && order.y >= -1 && order.y + order.height <= page.viewportSize().height,
				'hidden verdict',
			);
			// Check that the verdict was in view before opening the packet
			// inspector, which can scroll the board back to the order.
			assert.match(await launchTray(), /#10 direct/);
			await checkReaderDelay(3);
			await finish(false);
		}
		if (plan.key === 'kits/video-site/1') {
			assert.match(await brief.innerText(), /274 ms · Node.js A queue 217 ms/);
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
		}
		if (plan.key === 'kits/video-site/4') {
			assert.match(await brief.innerText(), /row lock on model 0/);
			assert.match(await page.locator('.machine.miss').innerText(), /PostgreSQL/);
			await trace(page, tap);
			await hit('Enlarge packet');
			assert.match(await brief.innerText(), /16 ms .*Node.js A \(3 ms waiting\) → PostgreSQL \(refused\)/);
			assert.doesNotMatch(await brief.innerText(), /Solar array|1987 ms/);
			await hit('Reduce packet');
		}
		await buildMissing(page, tap);
		let open = -1;
		const access = plan.slots.find((s) => s.module?.input === 'access-cpu');
		const ownerLead = plan.slots.find(
			(s) => s.patch && plan.slots[s.patch.from].module?.input === 'stamp-cpu',
		)?.patch;
		if (ownerLead) assert.equal(await page.locator('button[data-stamp]').count(), 0);
		for (const [j, value] of plan.win.entries()) {
			if (plan.start[j] === value) continue;
			const { pad, bits, module, patch, jack, faces, local, podGauge } = plan.slots[j];
			if (podGauge) {
				await pick('[data-gauge="' + podGauge.axis + '-' + podGauge.stops[value] + '"]');
				open = -1;
				continue;
			}
			if (access && (module || patch || plan.slots[j].accessPolicy)) continue;
			if (ownerLead && bits) {
				if (!(await page.locator('button[data-stamp]').count())) {
					await openRack(page, pad, tap);
					assert.equal(await page.locator('button[data-stamp]').count(), 0);
					await tap(bay(ownerLead.from));
					assert.equal(await page.locator('button[data-stamp]').count(), 8);
				}
				await stamps(j, plan.start[j] ^ value);
				continue;
			}
			if (patch) {
				// Parallel tools leave all writes on a single owner. Putting
				// the Router in front makes the Filter feed its chosen stamps.
				if (ownerLead) {
					await finish(false);
					assert.match(await page.locator('.inspect').innerText(), /Filter isolated/);
				}
				const next = patch.reversible && value === 2 ? patch.from : patch.to;
				await move(pad, Number(await bay(next).getAttribute('data-tile')), 2);
				continue;
			}
			const control = plan.controls?.[j];
			if (control && control.kind !== 'module') {
				if (control.kind === 'filter') {
					const changes = control.masks[plan.start[j]] ^ control.masks[value];
					for (const { bit } of control.keys) {
						if (changes & bit) await pick('[data-route="' + j + '-' + bit + '"]');
					}
				} else {
					assert.equal(Math.abs(value - plan.start[j]), 1);
					await pick('[data-switch="' + j + '"]');
				}
				assert.equal(await page.locator('.fitter').count(), 0, 'fitting opened a menu');
				continue;
			}
			if (local && jack === undefined) {
				if (open !== -1) await hit('Close parts');
				open = -1;
				await pick('[data-pad="' + local.host + '"]');
				await pick('[data-local-part="' + local.machine + '"]');
				await pick('[data-local-seat="' + local.host + '"]');
				continue;
			}
			if (module || jack !== undefined || faces) {
				if (open !== -1) await hit('Close parts');
				open = -1;
				if (module) {
					await openRack(page, pad, tap);
					await install(j, module.parts[value]);
				} else if (jack !== undefined) {
					if (!value || !plan.start[j]) await wire(page, pad, jack, tap);
					const initial = Math.max(1, plan.start[j]);
					if (value > 0) {
						for (let k = 0; k < Math.abs(initial - value); k++) {
							await pick('[data-' + (initial < value ? 'increase' : 'decrease') + '="' + j + '"]');
						}
					}
				} else await pick('[data-turn="' + j + '"]');
				continue;
			}
			if (open !== pad) {
				await pick('[data-pad="' + pad + '"]');
				open = pad;
			}
			await pick('[data-slot="' + j + '"]');
			if (bits && value < 1 << bits) {
				for (let k = 0; k < bits; k++)
					if ((value ^ (plan.start[j] < 1 << bits ? plan.start[j] : 0)) & (1 << k))
						await pick('[data-bit="' + k + '"]');
			} else await pick('[data-part="' + value + '"]');
		}
		if (access && plan.goal === 2) {
			if (open !== -1) await hit('Close parts');
			await checkAccess(access.pad);
		}
		if (ownerLead) {
			const { from, to } = ownerLead;
			await checkStampFlow(from, to);
			// Reverse only the empty-tray stamps. Both owners stay fast but
			// each lookup now goes to the opposite shelf from the save.
			await stamps(2, 15);
			await finish(false);
			assert.match(await page.locator('.inspect').innerText(), /Owner A.*Owner B/);
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
			await trace(page, tap);
			assert.equal(await page.locator('[data-reading]').getAttribute('data-stamp'), '2-1');
			const traced = await page.getByRole('slider', { name: 'Replay', exact: true }).inputValue();
			assert.equal(Number(traced), 253);
			// At the same time a different, live capsule request is being stamped.
			await seek(253);
			assert.equal(await page.locator('[data-reading]').getAttribute('data-stamp'), '2-8');
			await stamps(2, 15);
			await finish(true);
			await tally(i + 1);

			// Swap the tools in the same footprint. The Router now runs first.
			await move(1, 0, 2);
			assert.match(await bay(from).getAttribute('aria-label'), /Left · Router/);
			assert.match(await bay(to).getAttribute('aria-label'), /Front · Filter/);
			assert.deepEqual(await connected(), [from]);
			await finish(false);
			assert.match(await page.locator('.inspect').innerText(), /Router first · A only · 82\.5 ms · late/);
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
			assert.match(await bay(from).getAttribute('class'), /\bblocked\b/);
			await trace(page, tap);
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
			assert.match(await bay(from).getAttribute('class'), /\bblocked\b/);
			// Dispatch now visits one 2.5 ms stage. The traced nozzle
			// returns before the next capsule enters the Filter.
			assert.equal(await page.locator('[data-reading]').getAttribute('data-stamp'), '1-4');
			// Spread out, then put the Router in front of the right-side Filter.
			await move(1, 2, 1);
			assert.deepEqual(await connected(), []);
			await move(1, 0, 2);
			await checkStampFlow(to, from);
			await finish(true);
			await page.reload({ waitUntil: 'networkidle' });
			await tally(i + 1);
			await openRack(page, 1, tap);
			await checkStampFlow(to, from);
			assert.equal(await page.locator('.fitter').count(), 0);
		}
		if (i === 0) {
			await page.reload({ waitUntil: 'networkidle' });
			await tally(0);
		}
		if (plan.key === 'kits/celebrity/2') await checkLaunchReaders();
		if (plan.key === 'kits/capacity-plan/3') {
			if (open !== -1) await hit('Close parts');
			await pick('[data-pad="2"]');
			await pick('[data-slot="0"]');
			await pick('[data-part="2"]'); // Keep four rentals warm across three forecasts.
			await hit('Close parts');
			await finish(false);
			assert.match(await brief.innerText(), /Mean 9062.33 cr/);
			for (const traced of [false, true]) {
				if (traced) await trace(page, tap);
				if (traced) await hit('Inspect receipt');
				else await pick('.ticket .inspect');
				const bill = page.locator('dialog[open] .entry.chosen');
				assert.match(await bill.innerText(), /Billing[\s\S]+Mean 9062.33 cr · Expected 8634 · Slow 7862 · Rapid 10691/);
				assert.equal(await brief.locator('canvas').count(), 0);
				await hit('Close receipts');
			}
			await hit('Undo');
		}
		await finish(true);
		if (plan.key === 'kits/night/3')
			assert.match(await page.locator('.ticket .inspect').innerText(), /Delivery in 136 ms/);
		if (plan.key === 'kits/upload-intake/2')
			assert.match(await page.locator('.ticket .inspect').innerText(), /Last judge saw Done after 337 ms/);
		if (plan.key === 'kits/celebrity/1') {
			await checkDirect();
			assert.match(await launchTray(), /#5 direct · #4 direct/);
			assert.match(await page.locator('.result').textContent(), /0 box updates · 6 DB lookups/);
		}
		await tally(i + 1);
		const next = plans[i + 1];
		if (next) {
			await hit(
				'Next ' + (plan.rank !== next.rank ? next.rank : next.goal === 1 ? 'chapter' : 'goal') + ' →',
			);
			if (next.rank !== plan.rank) {
				await hit('Chapters');
				await tap(page.getByRole('dialog').getByRole('link', { name: 'Main menu', exact: true }));
				await page.getByRole('link', { name: 'Continue campaign' }).click();
				await page.locator('[data-pad="0"]').waitFor();
			}
		} else {
			assert.match(await page.locator('.result').innerText(), /Campaign complete/);
			await page.reload({ waitUntil: 'networkidle' });
			await tally(plans.length);
			await finish(true);
			assert.match(await page.locator('.result').innerText(), /Campaign complete/);
		}
		assert.deepEqual(errors, []);
	}
	console.log('All 116 goals cleared, progress restored.', phone ? 'phone' : 'desktop');
} catch (error) {
	console.error(errors, (await page.locator('body').innerText()).slice(-1150));
	throw error;
} finally {
	await browser.close();
}
