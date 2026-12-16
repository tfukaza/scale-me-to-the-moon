// Select the moving die, the press, the raised carton and the wide deck.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { sample } from './sample-cadence.mjs';

const browser = await chromium.launch();
try {
	for (const dpr of [1.25, 2]) {
		const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: dpr });
		await page.routeWebSocket('**/*', () => {});
		page.setDefaultTimeout(9000);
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
		const press = page.locator('[data-pad="3"]');
		const inspect = () => press.evaluate(el => {
			const canvas = document.querySelector('.field canvas');
			const field = canvas.getBoundingClientRect(), scale = field.width / canvas.width;
			const plate = el.querySelector('[aria-hidden]').getBoundingClientRect();
			// Atlas frame relative to the four-tile plate, independent of the head target.
			const x = Math.round((plate.left - field.left) / scale) + 48;
			const y = Math.round((plate.top - field.top) / scale) - 41;
			const point = (u, v) => [field.left + (x + u + 0.5) * scale, field.top + (y + v + 0.5) * scale];
			const pixels = canvas.getContext('2d').getImageData(x, y, 160, 160).data;
			const alpha = (u, v) => pixels[(v * 160 + u) * 4 + 3];
			let solid = 0, air = 0, wrong = 0;
			// Stop at the housing’s east edge before the fiber. Ignore anti-aliased shadows and any
			// one-pixel boundaries that a CSS pointer might round across.
			for (let v = 21; v < 75; v++) probe: for (let u = 8; u < 126; u++) {
				const opacity = alpha(u, v);
				if (opacity !== 0 && opacity !== 255) continue;
				for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
					if (alpha(u + dx, v + dy) !== opacity) continue probe;
				const target = document.elementFromPoint(...point(u, v))?.closest('[data-pad]');
				if (opacity) solid++;
				else air++;
				if ((target === el) !== !!opacity) wrong++;
			}
			return { solid, air, wrong, tip: point(68, 34), tipAlpha: alpha(68, 34),
				housing: point(80, 78), wing: point(-5, 120), carton: point(34, 73), cartonAlpha: alpha(34, 73),
				ink: pixels.reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), -2128831035) };
		});
		const verify = state => {
			assert(state.solid > 1500 && state.air > 2200, JSON.stringify(state));
			assert.equal(state.wrong, 0, JSON.stringify(state));
		};
		const select = async point => {
			await page.mouse.click(...point);
			assert.equal(await press.getAttribute('aria-pressed'), 'true', JSON.stringify(point));
			await hit('Close parts');
			await page.mouse.move(1, 1);
		};
		assert.equal(await page.getByRole('button', { name: 'Speed' }).innerText(), '1×');
		await hit('▶ Run');
		if (dpr === 1.25) await sample(page, ['.field canvas'], 1650);
		else await page.waitForTimeout(1250);
		await hit('Pause');
		const moving = await inspect();
		verify(moving);
		await page.waitForTimeout(175);
		assert.deepEqual(await inspect(), moving);
		await hit('Resume');
		await page.waitForTimeout(500);
		await hit('Pause');
		assert.notEqual((await inspect()).ink, moving.ink);
		await seek(278);
		const raised = await inspect();
		verify(raised);
		assert.equal(raised.tipAlpha, 255);
		await select(raised.tip);
		await seek(152);
		const loaded = await inspect();
		verify(loaded);
		assert.equal(loaded.cartonAlpha, 255);
		await select(loaded.carton);
		await seek(460);
		const rest = await inspect();
		verify(rest);
		assert.equal(rest.tipAlpha, 0);
		assert.equal(rest.cartonAlpha, 0);
		await page.mouse.click(...rest.tip);
		assert.equal(await press.getAttribute('aria-pressed'), 'false');
		await select(rest.housing);
		await select(rest.wing);
		await seek(278);
		assert.deepEqual(await inspect(), raised);
		await page.setViewportSize({ width: 1024, height: 680 });
		await page.waitForTimeout(200);
		verify(await inspect());
		await hit('Finish');
		assert.match(await page.locator('.console').innerText(), /12 < 15/);
		await page.mouse.click(...(await inspect()).housing);
		await hit('Express slots');
		await hit('1');
		await hit('Close parts');
		await hit('Finish');
		await page.locator('.result.passed').waitFor();
		assert.deepEqual(errors, []);
		console.log({ dpr, solid: raised.solid, air: raised.air, wrong: raised.wrong });
		await page.close();
	}
} finally {
	await browser.close();
}
