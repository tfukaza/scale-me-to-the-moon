import { existsSync, readFileSync } from 'node:fs';

export async function artStudio(browser) {
	const page = await browser.newPage();
	await page.route('http://studio/**', (route) => {
		const path = new URL(route.request().url()).pathname.slice(1);
		if (/^[\w-]+\.png$/.test(path) && existsSync(path))
			return route.fulfill({ body: readFileSync(path), contentType: 'image/png' });
		return route.fulfill(
			path
				? {
						body: readFileSync(
							/^[\w-]+\.js$/.test(path) && existsSync(path) ? path
								: 'node_modules/three/build/' + path,
						),
						contentType: 'text/javascript',
					}
				: {
						body: '<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>',
						contentType: 'text/html',
					},
		);
	});
	await page.goto('http://studio/');

	return page;
}
export const colors =
	'101520 18202b 232c38 2d3946 374656 485868 586b79 72828b 8f9c9c aab6b4 d9ded3 37242a 543533 794337 a85537 c07044 e49455 654930 856139 a47842 c79a54 e9bb73 f9da97 5e5548 807464 a29881 bfb395 dbd0af f3e7c9 fff9e6 104150 19717d 37a9a6 8cead5'
		.split(' ')
		.map((c) => c.match(/../g).map((v) => parseInt(v, 16)));
export const detailed = [
	...colors,
	...'131e23 293739 596655 73877f 99b3a8 d7e1d8 713932 9a4839 bf6142 da7950 f1996c ffb993 624333 975d38 bc834a e5aa68 f7d295 4bb486 81e7a3 a3f2b6 5bb3f3 a1daff e56d2d ff9320 f24c4a b5a0db'
		.split(' ')
		.map((c) => c.match(/../g).map((v) => parseInt(v, 16))),
];
// Dedicated enamel ramps keep Celery's yellow-green separate from the
// green event loop. The approved broker and optical cables keep their palette.
export const enamel = [
	...detailed,
	...'31462d 466137 627f3d 7c9f49 9cbc61 b9d37f dcf09e 18372b 22563e 347355 46915e 62b575 9cdea3 192f46 213f5e 305379 3d6c96 5184b2 66a1ca 8cbce3 b6dcf0 237098 4294b0 68bdce 452934 653039 8b404a b45b5e d48470'
		.split(' ')
		.map((c) => c.match(/../g).map((v) => parseInt(v, 16))),
];
export const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function nearest(a, palette, d) {
	let best = Infinity,
		match;
	for (const c of palette) {
		const error = (c[0] - a[0] - d) ** 2 + (c[1] - a[1] - d) ** 2 + (c[2] - a[2] - d) ** 2;
		if (error < best) {
			best = error;
			match = c;
		}
	}
	return [...match, 255];
}
