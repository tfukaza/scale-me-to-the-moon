// Sample the same painters, native atlas pixels and runtime recoloring as
// the playable floor. A ghost is a request for an absent part, not stock.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/preview/factory-art/catalog', { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: /Cargo register/ }).click();
	await page.getByRole('button', { name: '1×', exact: true }).click();
	await page.locator('figure canvas').first().waitFor();
	// At the smallest scale each native art cell is one display pixel.
	const pitch = await page.locator('figure canvas').first().evaluate(el =>
		el.getBoundingClientRect().width * devicePixelRatio / el.width);
	assert(Math.abs(pitch - 1) < 0.001, 'Unexpected native step ' + pitch);
	const stats = await page.evaluate(async () => {
		const { cargoIndex, loadCargoIndex } = await import('/src/lib/pallet/cargo-index.ts');
		const sheets = await loadCargoIndex();
		const { prepareColors } = await import('/src/lib/pallet/cargo-colors.ts');
		const yard = prepareColors(sheets.yard).getContext('2d');
		// Every finish uses the same graded ink around its native silhouette.
		for (const y of [224, 260, 296]) {
			for (const x of [0, 132]) {
				const base = yard.getImageData(x, y, 44, 36).data;
				for (const offset of [44, 88]) {
					const next = yard.getImageData(x + offset, y, 44, 36).data;
					for (let i = 0; i < base.length; i += 4) {
						if (base[i + 3] === 255) continue;
						for (let channel = 0; channel < 4; channel++) {
							if (base[i + channel] !== next[i + channel])
								throw new Error('Tint changed the outline at ' + [x, y, offset, i / 4]);
						}
					}
				}
			}
		}
		const canvas = document.createElement('canvas');
		canvas.width = 48;
		canvas.height = 70;
		const c = canvas.getContext('2d', { willReadFrequently: true });
		c.imageSmoothingEnabled = false;
		return cargoIndex.map(group => {
			let checked = 0, poses = 0;
			const missing = [], clipped = [];
			for (const sample of group.samples) {
				for (let pose = 0; pose < sample.poses; pose++) {
					poses++;
					c.clearRect(0, 0, 48, 70);
					sample.paint(c, sheets[group.source], 24, 58, pose);
					const px = c.getImageData(0, 0, 48, 70).data;
					let dark = false, faint = false;
					for (let i = 0; i < px.length; i += 4) {
						const a = px[i + 3];
						if (!a) continue;
						const x = (i / 4) % 48, y = Math.floor(i / 192);
						if (x === 0 || x === 47 || y === 0 || y === 69) clipped.push([sample.name, pose]);
						if (a === 255 || Math.max(px[i], px[i + 1], px[i + 2]) > 20) continue;
						if (a > 135) dark = true;
						if (a < 65) faint = true;
					}
					if (group.shelf === 'Hardware' && !['Status spindles', 'Tracking fittings'].includes(group.name)) continue;
					if (group.name === 'Missing parts' || (group.name === 'Task records' && sample.name === 'Empty')) continue;
					checked++;
					if (!dark || !faint) missing.push([sample.name, pose, dark, faint]);
				}
			}
			return { name: group.name, samples: group.samples.length, poses, checked, missing, clipped };
		});
	});
	console.log('Cargo', stats.length, 'families,', stats.reduce((n, g) => n + g.samples, 0), 'samples,',
		stats.reduce((n, g) => n + g.poses, 0), 'poses,', stats.reduce((n, g) => n + g.checked, 0), 'ink checks');
	const problems = stats.filter(s => s.missing.length || s.clipped.length);
	assert.deepEqual(problems, [], JSON.stringify(problems));
} finally {
	await browser.close();
}
