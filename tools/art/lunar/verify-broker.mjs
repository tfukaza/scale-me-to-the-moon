// Follow the unattended Express carton, then staff the same physical lane.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { sample } from './sample-cadence.mjs';

const browser = await chromium.launch();
try {
	for (const dpr of [1.25, 2]) {
		const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: dpr });
		await page.routeWebSocket('**/*', () => {});
		page.setDefaultTimeout(5000);
		const errors = [];
		page.on('pageerror', e => errors.push(e.message));
		await page.goto(site, { waitUntil: 'networkidle' });
		await page.evaluate(async () => {
			const { builds } = await import('/src/lib/pallet/works/__tests__/course-fixture.ts');
			const last = 'kits/agent-platform/3';
			const pins = builds['agent-platform/3'].with(9, 0);
			localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
		});
		await page.goto(site + '/campaign?chapter=agent-platform&goal=3', { waitUntil: 'networkidle' });
		const hit = name => page.getByRole('button', { name, exact: true }).click();
		const replay = page.getByRole('slider', { name: 'Replay' });
		const seek = ms => replay.evaluate((el, ms) => {
			el.valueAsNumber = ms;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		const broker = page.locator('[data-pad="2"]');
		const inspect = () => broker.evaluate(el => {
			const canvas = document.querySelector('.field canvas');
			const field = canvas.getBoundingClientRect(), scale = field.width / canvas.width;
			const plate = el.querySelector('[aria-hidden]').getBoundingClientRect();
			const x = Math.round((plate.left - field.left) / scale) + 80;
			const y = Math.round((plate.top - field.top) / scale) + 110;
			const point = (dx, dy) => [field.left + (x + dx + 0.5) * scale, field.top + (y + dy + 0.5) * scale];
			// Both ears, the copper shell and the gaps on its west side.
			const ctx = canvas.getContext('2d');
			const pixels = ctx.getImageData(x - 70, y - 145, 140, 180).data;
			let solid = 0, air = 0, wrong = 0;
			for (let v = 4; v < 70; v++) probe: for (let u = 10; u < 60; u++) {
				const opacity = pixels[(v * 140 + u) * 4 + 3];
				if (opacity !== 0 && opacity !== 255) continue;
				// A CSS pointer can round to the neighboring art pixel.
				for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
					if (pixels[((v + dy) * 140 + u + dx) * 4 + 3] !== opacity) continue probe;
				const target = document.elementFromPoint(...point(u - 70, v - 145))?.closest('[data-pad]');
				if (opacity) solid++;
				else air++;
				if ((target === el) !== !!opacity) wrong++;
			}
			return { solid, air, wrong, tip: point(-35, -130), x, y,
				ink: pixels.reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), -2128831035) };
		});
		const verify = state => {
			assert(state.solid > 1000 && state.air > 600);
			assert.equal(state.wrong, 0, JSON.stringify(state));
		};
		const rest = await inspect();
		verify(rest);
		await page.mouse.click(...rest.tip);
		assert.equal(await broker.getAttribute('aria-pressed'), 'true');
		await hit('Close parts');
		await page.mouse.move(1, 1);
		await hit('▶ Run');
		if (dpr === 1.25) await sample(page, ['.field canvas'], 1800);
		else await page.waitForTimeout(1250);
		await hit('Pause');
		const moving = await inspect();
		verify(moving);
		await page.waitForTimeout(175);
		assert.deepEqual(await inspect(), moving);
		await hit('Resume');
		await page.waitForTimeout(450);
		await hit('Pause');
		await seek(460);
		const loaded = await inspect();
		verify(loaded);
		const coverage = await page.evaluate(async ({ x, y }) => {
			// Reconstruct the isolated load and front lip, then compare to
			// the actual display. The remaining hardware is behind this bay.
			const { queueCarton } = await import('/src/lib/pallet/queue-carton.ts');
			const { worksArt } = await import('/src/lib/pallet/works/floor.ts');
			const { conveyor } = await worksArt();
			const scene = document.querySelector('.field canvas').getContext('2d').getImageData(x - 80, y - 90, 160, 180);
			const tile = document.createElement('canvas');
			tile.width = 160;
			tile.height = 180;
			const ctx = tile.getContext('2d');
			queueCarton(ctx, 'urgent', 80 + 42, 90 - 32 - 10 + 3, 0, 0, { stockKey: 35, version: 1 });
			const cargo = ctx.getImageData(0, 0, 160, 180).data;
			ctx.clearRect(0, 0, 160, 180);
			conveyor.railing(ctx, 80, 90 - 32, true);
			const lip = ctx.getImageData(0, 0, 160, 180).data;
			let exposed = 0, hidden = 0, wrong = 0;
			for (let i = 0; i < cargo.length; i += 4) {
				if (cargo[i + 3] !== 255 || (lip[i + 3] && lip[i + 3] < 255)) continue;
				const surface = lip[i + 3] ? lip : cargo;
				if (surface === lip) hidden++;
				else exposed++;
				for (let j = i; j < i + 4; j++) if (scene.data[j] !== surface[j]) wrong++;
			}
			return { exposed, hidden, wrong };
		}, loaded);
		console.log({ dpr, hits: loaded.solid, air: loaded.air, ...coverage });
		assert(coverage.exposed > 300 && coverage.hidden > 20);
		assert.equal(coverage.wrong, 0);
		await seek(126);
		const rising = await inspect();
		verify(rising);
		assert.notEqual(rising.ink, loaded.ink);
		await seek(460);
		assert.deepEqual(await inspect(), loaded);
		await page.setViewportSize({ width: 1024, height: 680 });
		await page.waitForTimeout(200);
		verify(await inspect());
		await hit('Finish');
		assert.match(await page.locator('.console').innerText(), /12 < 15/);
		await page.locator('[data-pad="3"]').click();
		await hit('Express slots');
		await hit('1');
		await hit('Close parts');
		await hit('Finish');
		await page.locator('.result.passed').waitFor();
		assert.deepEqual(errors, []);
		await page.close();
	}
} finally {
	await browser.close();
}
