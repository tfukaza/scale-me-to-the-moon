import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';
import { raster } from './raster.mjs';
import { out } from './release-catalog.mjs';
import { padSteps, padFilm, portFaces, portY } from '../../../app/src/lib/factory/yard-atlas.ts';

export async function bakePads(page, yard) {
	for (const [i, face] of portFaces.entries()) {
		const data = await page.evaluate(async (f) => (await import('/jacks.js')).curbSocket(f), face);
		const img = raster(PNG.sync.read(Buffer.from(data, 'base64')), 8, face);
		PNG.bitblt(img, yard, 0, 0, 48, 40, 48 * i, portY);
	}
	const pads = new PNG({ width: 4 * 160, height: 2 * 160 });
	for (let step = 0; step < padSteps; step++) {
		const data = await page.evaluate(async (step) => {
			const { releaseFrame } = await import('/models.js');
			const { foundation } = await import('/infrastructure.js');
			const { finish } = await import('/clockwork.js');
			return releaseFrame((m, count, move, scene) => {
				const groups = [];
				foundation(m, finish, (stage) => groups.push([count(), stage]));
				// Foot, hollow casing, retaining walls, flange and equipment tray.
				for (const [i, [start, stage]] of groups.entries()) {
					const age = step - [0, 1, 2, 4, 5][stage];
					const end = groups[i + 1]?.[0] ?? count();
					for (let j = start; j < end; j++) {
						const part = scene.children[j];
						part.visible = age >= 0;
						part.position.y += age === 0 ? (stage ? 12 : 5) : age === 1 ? 3 : 0;
					}
				}
			}, 160, 160, 80, 110, 8).data;
		}, step);
		const img = raster(PNG.sync.read(Buffer.from(data, 'base64')), 8, 'pad ' + step);
		PNG.bitblt(img, pads, 0, 0, 160, 160, (step % 4) * 160, Math.floor(step / 4) * 160);
	}
	writeFileSync(out + padFilm.split('/').pop(), PNG.sync.write(pads));
}
