// Capture the actual 1× button in Chromium at fixed intervals. Give each
// comparison an isolated save, then let the shell drive every frame.
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const output = resolve(import.meta.dirname, '../../../app/.svelte-kit/pace-study');
const name = process.argv[2] ?? 'after';
if (!['before', 'after', 'compare', 'modules', 'platform'].includes(name))
	throw Error('Choose before, after, compare, modules or platform');
mkdirSync(output, { recursive: true });
const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
const browser = await chromium.launch();
const fps = 25;
async function film(chapter, goal, sec, { extra = false, pins, skip = 0, clip = chapter } = {}) {
	const page = await browser.newPage({
		viewport:
			name === 'modules' || name === 'platform' ? { width: 1160, height: 826 } : { width: 980, height: 936 },
	});
	const path = site + '/campaign?chapter=' + chapter + '&goal=' + goal + (extra ? '&extra=1' : '');
	const key = chapter + '/' + goal;
	await page.routeWebSocket('**/*', () => {});
	await page.goto(path, { waitUntil: 'networkidle' });
	await page.evaluate(
		async ({ key, extra, pins }) => {
			const { builds } = await import('/src/lib/pallet/works/__tests__/course-fixture.ts');
			const id = 'kits/' + key + (extra ? '/extra' : '');
			localStorage.setItem(
				'moon-rocket-campaign-v1',
				JSON.stringify({ last: id, builds: { [id]: pins ?? builds[key] }, completed: [] }),
			);
		},
		{ key, extra, pins },
	);
	await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
	await page.reload({ waitUntil: 'networkidle' });
	await page.locator('[data-pad="1"]').waitFor();
	await page.clock.pauseAt(new Date('2026-01-01T10:01:00Z'));
	const encoder = spawn(
		'ffmpeg',
		[
			'-loglevel',
			'error',
			'-y',
			'-f',
			'image2pipe',
			'-framerate',
			String(fps),
			'-vcodec',
			'png',
			'-i',
			'pipe:0',
			'-an',
			'-c:v',
			'libx264',
			'-preset',
			'veryfast',
			'-crf',
			'14',
			'-pix_fmt',
			'yuv420p',
			name === 'platform'
				? resolve(import.meta.dirname, '../../../docs/game/recordings/node-platform.mp4')
				: resolve(output, clip + '-' + name + '.mp4'),
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
	const done = once(encoder, 'exit');
	try {
		if (name !== 'platform')
			await page.getByRole('button', { name: '▶ Run', exact: true }).evaluate((b) => b.click());
		if (skip) await page.clock.runFor(skip * 1000);
		for (let f = 0; f < sec * fps; f++) {
			if (name === 'platform') await demonstrate(page, f);
			await page.clock.runFor(1000 / fps);
			if (f % fps === 0) console.log(clip, skip + f / fps, await page.locator('output').first().innerText());
			const data = await page.screenshot();
			if (name === 'platform' && f === 21 * fps)
				await page.screenshot({
					path: resolve(import.meta.dirname, '../../../docs/game/art/node-platform.png'),
				});
			if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain');
		}
	} finally {
		encoder.stdin.end();
	}
	if ((await done)[0] !== 0) throw Error(chapter);
	await page.close();
}
// Start with two CPUs. Perform each edit through the same buttons as touch
// players, and use Finish between trials to skip the quiet maintenance windows.
async function demonstrate(page, frame) {
	const tap = async (target) => target.evaluate((button) => button.click());
	const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
	const slot = (n) => tap(page.locator('[data-module-slot="' + n + '"]'));
	switch (frame / fps) {
		case 1:
			return tap(page.locator('[data-module-part="Assembler"]'));
		case 2:
			return slot(3);
		case 3:
			return hit('Finish');
		case 6:
			return hit('Wire modules');
		case 7:
			return slot(2);
		case 9:
			return slot(3);
		case 10:
			return hit('Finish');
		case 13:
			return hit('Package to Node.js A');
		case 14:
			return hit('▶ Run');
		case 24:
			return hit('Finish');
		case 25:
			await page.locator('.result.passed').waitFor();
			break;
	}
}
async function modules() {
	// First follow a complete write and the next read. Then repeat the
	// outage with identical CPU spend and a different placement.
	await film('first-server', 1, 8);
	await film('night', 1, 12, { extra: true, pins: [1, 0, 2, 2, 1, 0], clip: 'vertical' });
	await film('night', 1, 5, { extra: true, pins: [1, 2, 2, 0, 1, 2], skip: 8, clip: 'split' });
	const clips = ['first-server', 'vertical', 'split'].flatMap((clip) => [
		'-i',
		resolve(output, clip + '-modules.mp4'),
	]);
	const path = resolve(import.meta.dirname, '../../../docs/game/recordings/module-paths.mp4');
	const video = spawn(
		'ffmpeg',
		[
			'-y',
			'-loglevel',
			'error',
			...clips,
			'-filter_complex',
			'[0:v][1:v][2:v]concat=n=3:v=1:a=0',
			'-an',
			'-c:v',
			'libx264',
			'-crf',
			'14',
			'-pix_fmt',
			'yuv420p',
			'-movflags',
			'+faststart',
			path,
		],
		{ stdio: ['ignore', 'ignore', 'inherit'] },
	);
	if ((await once(video, 'exit'))[0] !== 0) throw Error('Module video assembly failed');
	console.log(path);
}
async function compare() {
	const label = await browser.newPage({ viewport: { width: 1960, height: 62 } });
	await label.goto(site + '/campaign', { waitUntil: 'networkidle' });
	await label.setContent(`
		<style>
			@font-face { font-family: Pixel; src: url(/fonts/SuperPixelBitmap-Regular.woff2) }
			body { margin:0; display:grid; grid-template-columns:1fr 1fr; background:#101a24; font:21px Pixel }
			div { box-sizing:border-box; height:62px; padding:18px 24px; color:#c2d0d8; border-bottom:3px solid #4c606f }
			div + div { color:#bce4d3; border-color:#67ae95 }
		</style>
		<div>Previous 1×</div><div>Revised 1×</div>
	`);
	await label.evaluate(() => document.fonts.ready);
	const title = resolve(output, 'comparison.png');
	await label.screenshot({ path: title });
	const sources = ['first-server', 'celebrity'].flatMap((chapter) =>
		['before', 'after'].flatMap((version) => ['-i', resolve(output, chapter + '-' + version + '.mp4')]),
	);
	const filter =
		'[0:v][1:v]hstack=inputs=2[a];[2:v][3:v]hstack=inputs=2[b];[a][b]concat=n=2:v=1:a=0[shots];[4:v][shots]vstack=inputs=2:shortest=1[v]';
	const path = resolve(import.meta.dirname, '../../../docs/game/recordings/pace-comparison.mp4');
	const processVideo = spawn(
		'ffmpeg',
		[
			'-y',
			'-loglevel',
			'error',
			...sources,
			'-loop',
			'1',
			'-framerate',
			String(fps),
			'-i',
			title,
			'-filter_complex',
			filter,
			'-map',
			'[v]',
			'-an',
			'-r',
			String(fps),
			'-c:v',
			'libx264',
			'-crf',
			'15',
			'-pix_fmt',
			'yuv420p',
			'-movflags',
			'+faststart',
			path,
		],
		{ stdio: ['ignore', 'ignore', 'inherit'] },
	);
	if ((await once(processVideo, 'exit'))[0] !== 0) throw Error('Video assembly failed');
	console.log(path);
}
try {
	if (name === 'compare') await compare();
	else if (name === 'modules') await modules();
	else if (name === 'platform')
		await film('night', 3, 27, { extra: true, pins: [0, 2, 1, 0, 2, 0, 0, 0, 0, 0] });
	else await Promise.all([film('first-server', 1, 6), film('celebrity', 2, 10)]);
} finally {
	await browser.close();
}
