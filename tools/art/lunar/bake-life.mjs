import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { families, pitch, key, out, prefix } from './release-catalog.mjs';
const dir = out + 'life/';
mkdirSync(dir, { recursive: true });
const verify = process.argv.includes('--verify');
const browser = verify
	? null
	: await chromium.launch({ channel: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
	const page = browser && (await artStudio(browser));
	for (const [family, arts] of Object.entries(families)) {
		for (const art of [...arts, ...(family === 'workshop' ? ['pod-web-ready', 'pod-render-ready'] : [])]) {
			if (art.endsWith('-read') || (!verify && process.env.MODEL && process.env.MODEL !== art)) continue;
			const pod = art.startsWith('pod-');
			for (let tier = 1; tier <= (pitch(art) ? 4 : 1); tier++) {
				const name = key(art, tier);
				const mini =
					['nodejs', 'ffmpeg', 'postgresql', 'otel', 'kube-service', 'node-cloud', 'rabbitmq', 'client'].includes(
						art,
					) && tier === 1;
				const rise = (tier - 1) * pitch(art);
				const sizes = pod ? [64] : mini ? [136, 24, 36, 48, 72] : [136];
				const sheets = sizes.map(
					(size) => new PNG({ width: size * 7, height: 3 * (size === 136 ? 132 + rise : size) }),
				);
				const file = (i) => dir + name + (i ? '-' + sizes[i] : '') + '.png';
				const rest = PNG.sync.read(
					readFileSync(out + (pod ? 'pods/' + art.slice(4) : prefix(art) + name) + '.png'),
				);
				if (verify) {
					for (const [i, s] of sheets.entries()) {
						const a = PNG.sync.read(readFileSync(file(i)));
						if (a.width !== s.width || a.height !== s.height) throw Error(name);
						const w = a.width / 7,
							h = a.height / 3;
						for (let f = 0; f < 21; f++) {
							const cell = new PNG({ width: w, height: h });
							PNG.bitblt(a, cell, (f % 7) * w, Math.floor(f / 7) * h, w, h, 0, 0);
							if (!cell.data.some((v, j) => j % 4 === 3 && v)) throw Error('Empty ' + name + ' ' + f);
							if (!i && (f === 11 || f === 12) && !cell.data.equals(rest.data))
								throw Error('Misregistered ' + name);
						}
					}
					continue;
				}
				if (process.argv.includes('--resume') && existsSync(file(0))) continue;
				console.log(name);
				for (let stepIndex = 0; stepIndex < 21; stepIndex++) {
					const args = {
						art,
						family,
						index: 0,
						tier,
						pitch: pitch(art),
						stepIndex,
						width: pod ? 88 : 168,
						height: pod ? 88 : 164 + rise,
						ox: pod ? 44 : 84,
						oy: pod ? 53 : 116 + rise,
						scale: mini ? 3 : 2,
					};
					const data = await page.evaluate(
						async (a) => (await (await import('/release.js')).release(a)).data,
						args,
					);
					const src = PNG.sync.read(Buffer.from(data, 'base64'));
					for (const [i, size] of sizes.entries()) {
						const h = sheets[i].height / 3;
						const scale = args.scale * (i ? 144 / size : 1);
						const temp = new PNG({ width: (size + 8) * scale, height: (h + 8) * scale });
						const left = args.ox * args.scale - (size / 2 + 4) * scale,
							top = args.oy * args.scale - ((i ? Math.round(size * 0.71) : pod ? 41 : 100 + rise) + 4) * scale;
						const x = Math.max(0, -left),
							y = Math.max(0, -top);
						PNG.bitblt(
							src,
							temp,
							left + x,
							top + y,
							Math.min(src.width - left, temp.width) - x,
							Math.min(src.height - top, temp.height) - y,
							x,
							y,
						);
						const img = raster(temp, scale, name + ' ' + stepIndex);
						PNG.bitblt(img, sheets[i], 4, 4, size, h, (stepIndex % 7) * size, Math.floor(stepIndex / 7) * h);
					}
				}
				for (const f of [11, 12])
					PNG.bitblt(rest, sheets[0], 0, 0, rest.width, rest.height, (f % 7) * rest.width, rest.height);
				sheets.forEach((s, i) => writeFileSync(file(i), PNG.sync.write(s)));
			}
		}
	}
} finally {
	await browser?.close();
}
