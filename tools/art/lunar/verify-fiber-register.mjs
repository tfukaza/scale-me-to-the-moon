// Compare the exact painted pixels of each supported cable after bundling,
// recoloring, hovering the scissors and changing the number of neighbors.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(site + '/preview/fibers', { waitUntil: 'networkidle' });
	const result = await page.evaluate(async () => {
		const { ethernetArt } = await import('/src/lib/factory/ethernet-jack.ts');
		const { fiber } = await import('/src/lib/pallet/fiber.ts');
		const { fiberColors, planFibers } = await import('/src/lib/pallet/works/fiber-bundles.ts');
		const art = {};
		await Promise.all(ethernetArt.map(async url => {
			const image = new Image();
			image.src = url;
			await image.decode();
			art[url] = image;
		}));
		const canvas = document.createElement('canvas');
		canvas.width = 240;
		canvas.height = 180;
		const c = canvas.getContext('2d', { willReadFrequently: true });
		c.imageSmoothingEnabled = false;
		const clear = () => c.clearRect(0, 0, canvas.width, canvas.height);
		const column = () => new Uint32Array(c.getImageData(120, 0, 1, canvas.height).data.buffer);
		const alpha = () => c.getImageData(0, 0, canvas.width, canvas.height).data.filter((_, i) => i % 4 === 3);
		let combinations = 0, swatches = 0, moved = 0;
		for (const route of [
			[{ x: 24, y: 154 }, { x: 216, y: 42 }],
			[{ x: 24, y: 42 }, { x: 216, y: 154 }],
			[{ x: 24, y: 126 }, { x: 120, y: 70 }, { x: 216, y: 126 }],
		]) {
			for (let count = 1; count <= 6; count++) {
				const rows = Array(count).fill(route);
				const { paths } = planFibers(rows, Array(count).fill(fiberColors[0]));
				const palette = paths.map(path => fiberColors.map(dye => {
					const strand = fiber(c, art, dye, path);
					clear();
					strand.install();
					const pixels = column(), original = alpha();
					for (const color of ['#ff907f', '#8fffc5']) {
						clear();
						strand.install(c, color);
						if (alpha().some((a, i) => a !== original[i])) moved++;
					}
					return { strand, pixels };
				}));
				const tops = palette.map(variants => variants[0].pixels.findIndex(v => v));
				for (let i = 1; i < count; i++)
					if (tops[i] - tops[i - 1] !== 7) throw Error('Changed pitch at lane ' + i);
				if (count === 6 && route.length === 2) {
					// A break on a loaded route opens only the middle jacket.
					const cut = palette[2][0].strand.switchable();
					clear();
					for (const [i, variants] of palette.entries()) {
						if (i === 2) cut(c, true);
						else variants[0].strand.install();
					}
					const broken = column();
					if (broken[tops[2] + 3]) throw Error('Cut left a bridge');
					for (const i of [1, 3]) {
						for (let y = tops[i]; y < tops[i] + 7; y++)
							if (broken[y] !== palette[i][0].pixels[y]) throw Error('Cut moved a neighbor');
					}
				}
				for (let code = 0; code < 3 ** count; code++) {
					const leads = palette.map((colors, i) => colors[Math.floor(code / 3 ** i) % 3]);
					clear();
					for (const { strand } of leads) strand.install();
					const installed = column();
					for (const [i, lead] of leads.entries()) {
						// All seven body pixels remain. Only cast shadows can overlap.
						for (let y = tops[i]; y < tops[i] + 7; y++)
							if (!installed[y] || installed[y] !== lead.pixels[y]) throw Error('Hidden jacket at ' + y);
						swatches++;
					}
					combinations++;
				}
			}
		}
		return { combinations, swatches, moved };
	});
	console.log(result);
	assert.equal(result.combinations, 3 * 1092);
	assert.equal(result.moved, 0);
	await page.goto(site + '/workshops/eclipse-relay', { waitUntil: 'networkidle' });
	const click = name => page.getByRole('button', { name, exact: true }).click();
	const remove = () => click('Remove building or cable');
	await remove();
	const cuts = page.locator('[data-cut]');
	const before = await cuts.count();
	const lead = page.getByRole('button', { name: /Cut RabbitMQ A → FFmpeg A1/ });
	await lead.hover();
	await lead.click();
	await remove();
	assert.equal(await cuts.count(), before - 1);
	assert.equal(await lead.count(), 0);
	await click('Undo');
	await remove();
	assert.equal(await cuts.count(), before);
	assert.equal(await lead.count(), 1);
	assert.deepEqual(errors, []);
	console.log('Eclipse relay cuts', before, '→', before - 1, '→', before);
} finally {
	await browser.close();
}
