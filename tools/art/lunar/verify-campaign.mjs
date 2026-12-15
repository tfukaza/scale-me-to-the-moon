// On the Vite study server, play every board from the actual title screen.
// Only this runner loads fixtures. All edits, navigation and grading use the UI.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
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
	for (let bit = 1; bit <= changed; bit *= 2)
		if (changed & bit) await pick('[data-stamp="' + slot + '-' + bit + '"]');
};
const bay = (slot) => page.locator(`[data-module-slot="${slot}"]`);
const output = (slot) => page.locator(`[data-output="${slot}"]`);
const swap = async (from, to) => {
	if (phone) {
		await tap(bay(from));
		await tap(bay(to));
	} else await bay(from).dragTo(bay(to));
};
const install = async (slot, name) => {
	await pick(`[data-module-part="${name}"]`);
	await tap(bay(slot));
	assert((await bay(slot).getAttribute('aria-label')).includes(name), `${name} in slot ${slot}`);
};
const connected = () =>
	page
		.locator('[data-output][data-connected]')
		.evaluateAll((ports) => ports.map((p) => Number(p.dataset.output)));
const patchLead = async (from, to) => {
	await tap(output(from));
	await tap(bay(to));
};
const toggleReply = async (slot, pad) => {
	await tap(output(slot));
	await pick(`[data-reply="${pad}"]`);
};
const seek = (time) =>
	page.getByRole('slider', { name: 'Replay', exact: true }).evaluate((input, t) => {
		input.valueAsNumber = t;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}, time);
const checkStampFlow = async (filter, router) => {
	assert.deepEqual(await connected(), [filter]);
	assert.match(await output(router).getAttribute('aria-label'), /←/);
	assert.match(await bay(filter).getAttribute('aria-label'), /Filter/);
	assert.match(await bay(router).getAttribute('aria-label'), /Router/);
	for (const [time, stamp, slot] of [
		[4, '1-1', filter],
		[7, '1-1', router],
		[13, null, null],
		[23, '1-2', router],
		[223, '2-2', router],
	]) {
		await seek(time);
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
const tally = async (i) =>
	assert.match(await page.locator('footer').innerText(), new RegExp('^' + i + ' / 116 goals', 'm'));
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
const launchTray = () => brief.locator('canvas').first().getAttribute('aria-label');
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
	assert.match(await bay(filter).getAttribute('aria-label'), /Filter/);
	assert.match(await bay(clone).getAttribute('aria-label'), /Clone/);
	await finish(true);
	assert.match(await launchTray(), /#12 box · #11 direct/);
	assert.match(await page.locator('.result').textContent(), /32 box updates · 96 DB lookups/);
};
async function checkLaunchReaders() {
	await checkHybrid(6, 1);
	// A complete saved stack can still be stale. Changing which reader
	// gets the first look changes how often the other reader runs.
	const link = async (from, to) => {
		if (phone) await patchLead(from, to);
		else await output(from).dragTo(bay(to));
		assert.equal(await output(from).getAttribute('data-lead'), '2');
	};
	await link(1, 6);
	await finish(false);
	assert.match(await brief.innerText(), /66\.67%/);
	assert.match(await page.locator('.result').textContent(), /32 box updates · 80 DB lookups/);
	assert.match(await brief.innerText(), /Missing #11/);
	// Wiring both outputs into the other reader leaves no path to Reply.
	await link(6, 1);
	assert.equal(await output(1).getAttribute('data-lead'), '2');
	await finish(false);
	assert.match(await page.locator('.result').textContent(), /32 box updates · 0 DB lookups/);
	assert.match(await brief.innerText(), /Loop · no Reply/);
	assert.match(await output(6).getAttribute('class'), /\bblocked\b/);
	await hit('Undo');
	assert.equal(await output(6).getAttribute('data-lead'), '0');
	assert.equal(await output(1).getAttribute('data-lead'), '2');
	await hit('Undo');
	assert.equal(await output(1).getAttribute('data-lead'), '0');
	await link(6, 1);
	await seek(824);
	assert.match(await brief.innerText(), /Filter → Clone/);
	assert.equal(await launchTray(), '#9');
	await checkHybrid(6, 1);
	await hit('Undo');
	assert.equal(await output(6).getAttribute('data-lead'), '0');
	// Cutting each output loses a different set of receipts on the same workload.
	for (const [slot, missing] of [
		[1, /Missing #10/],
		[6, /Missing #9/],
	]) {
		await toggleReply(slot, 1);
		assert.deepEqual(await connected(), [slot === 1 ? 6 : 1]);
		await finish(false);
		assert.match(await brief.innerText(), missing);
		await hit('Undo');
	}
	await swap(1, 6);
	await checkHybrid(1, 6);
	await hit('Extra shift · A workshop doubles');
	assert.match(await bay(1).getAttribute('aria-label'), /Filter/);
	assert.match(await bay(6).getAttribute('aria-label'), /Clone/);
	// The first build packed every workshop size, including a group of 32
	// that had no launches until now. Fetching it adds a second direct lookup.
	await finish(false);
	assert.match(await brief.innerText(), /48 > 40/);
	await pick('[data-route="0-2"]');
	await pick('[data-route="2-2"]');
	await finish(false);
	assert.match(await brief.innerText(), /28 ms late/);
	await pick('[data-switch="3"]'); // eight-second cache
	await finish(false);
	assert.match(await brief.innerText(), /Missing #11/);
	await pick('[data-switch="3"]'); // purge on launch
	await finish(true);
	assert.match(await brief.innerText(), /95\.24%/);
	await hit('Original load');
	assert.match(await page.locator('[data-switch="3"]').getAttribute('aria-label'), /Off →/);
}
try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await page.locator('[data-pad="1"]').waitFor();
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
				module: s.module,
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
	await pick('.pick');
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
		// Let the direct-read build continue into the busier launch workload.
		if (plan.key === 'kits/celebrity/2') await checkDirect();
		else await hit('Starter');
		if (phone && plan.key === 'kits/celebrity/2')
			await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await finish(false);
		if (plan.key === 'kits/celebrity/2') {
			assert.match(await brief.innerText(), /25%/);
			assert.match(await launchTray(), /#10 direct/);
			const order = await brief.locator('.order').boundingBox();
			assert(
				order && order.y >= -1 && order.y + order.height <= page.viewportSize().height,
				'hidden verdict',
			);
			assert.match(await brief.innerText(), /88 ms late/);
			await hit('Trace');
			assert.match(await brief.innerText(), /88 ms late/);
			await page.locator('.machine.miss').waitFor();
			const [time, end] = await page
				.getByRole('slider', { name: 'Replay', exact: true })
				.evaluate((slider) => [slider.valueAsNumber, Number(slider.max)]);
			assert(time > 0 && time < end, 'trace should rewind to the late delivery');
			await hit('Receipts');
			const entries = page.locator('dialog[open] .entry small');
			await entries.first().waitFor();
			for (const stamp of await entries.allInnerTexts()) {
				const match = stamp.match(/^(\d+(?:\.\d+)?) ms\b/i);
				assert(match && Number(match[1]) <= time, `unexpected receipt at ${time} ms: ${stamp}`);
			}
			await hit('Close receipts');
			await finish(false);
		}
		let open = -1;
		const ownerLead = plan.slots.find(
			(s) => s.patch && plan.slots[s.patch.from].module?.input === 'stamp-cpu',
		)?.patch;
		for (const [j, value] of plan.win.entries()) {
			if (plan.start[j] === value) continue;
			const { pad, bits, module, patch, jack, faces } = plan.slots[j];
			if (ownerLead && bits) {
				await stamps(j, plan.start[j] ^ value);
				continue;
			}
			if (patch?.peerPin === 2) {
				// Disconnect by repeating the live wire gesture.
				const target = value === 1 ? plan.start[j] : value;
				if (target === patch.peerPin) await patchLead(patch.from, patch.to);
				else await toggleReply(patch.from, pad);
				assert.equal(await output(patch.from).getAttribute('data-lead'), String(value));
				continue;
			}
			if (patch) {
				// Both modules and the second disk are present. Without a lead
				// the single owner still queues all the work.
				await finish(false);
				assert.match(await page.locator('.inspect').innerText(), /Filter disconnected/);
				await patchLead(patch.from, patch.to);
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
			if (module || jack !== undefined || faces) {
				if (open !== -1) await hit('Close parts');
				open = -1;
				if (module) {
					await install(j, module.parts[value]);
				} else if (jack !== undefined) {
					await pick('[data-connector="' + j + '"]');
					await pick('[data-pad="' + jack + '"]');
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
		if (ownerLead) {
			const { from, to } = ownerLead;
			await checkStampFlow(from, to);
			// Reverse only the empty-tray stamps. Both owners stay fast but
			// each lookup now goes to the opposite shelf from the save.
			await stamps(2, 15);
			await finish(false);
			assert.match(await page.locator('.inspect').innerText(), /Owner A.*Owner B/);
			await stamps(2, 15);
			await finish(true);
			await tally(i + 1);

			// Swapping the tools leaves the lead on the platform. Neither the
			// stamps nor the traffic change when the player reverses that lead.
			await swap(from, to);
			assert.match(await bay(from).getAttribute('aria-label'), /Router/);
			assert.match(await bay(to).getAttribute('aria-label'), /Filter/);
			assert.deepEqual(await connected(), [from], 'the lead stays in the original bay');
			await finish(false);
			assert.match(await page.locator('.inspect').innerText(), /Reverse lead · A only · 85 ms · late/);
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
			assert.equal(await page.locator('[data-output="' + from + '"].blocked').count(), 1);
			await hit('Trace');
			assert.match(await page.locator('.machine.miss').innerText(), /Node.js/);
			assert.equal(await page.locator('[data-output="' + from + '"].blocked').count(), 1);
			// The traced delivery carries the nozzle. A new capsule happens
			// to occupy the Filter at its arrival time.
			assert.equal(await page.locator('[data-reading]').getAttribute('data-stamp'), '1-4');
			await patchLead(to, from);
			await checkStampFlow(to, from);
			await finish(true);
			await page.reload({ waitUntil: 'networkidle' });
			await tally(i + 1);
			await checkStampFlow(to, from);
			assert.equal(await page.locator('.fitter').count(), 0);
		}
		if (i === 0) {
			await page.reload({ waitUntil: 'networkidle' });
			await tally(0);
		}
		if (plan.key === 'kits/celebrity/2') await checkLaunchReaders();
		await finish(true);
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
				await pick('footer a[href="/"]');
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
