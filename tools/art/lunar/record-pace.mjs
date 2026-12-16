// Capture the actual 1× button in Chromium at fixed intervals. Give each
// comparison an isolated save, then let the shell drive every frame.
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack, trace } from './construction.mjs';
import { fps, frameAt, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const output = resolve(import.meta.dirname, '../../../app/.svelte-kit/pace-study');
const name = process.argv[2] ?? 'after';
const modes = [
	'before',
	'after',
	'compare',
	'modules',
	'platform',
	'router',
	'swap',
	'chain',
	'adjacent',
	'mounts',
	'through',
	'floors',
	'opener',
	'jobs',
	'encoder',
	'queues',
	'disks',
	'cores',
	'printer',
	'cache',
	'handoffs',
	'loss',
	'construction',
	'access',
	'crafting',
	'rockets',
	'repairs',
	'rush',
	'pods',
	'job-template',
	'pod-fit',
	'hosts',
	'writes',
	'sites',
	'stale',
	'modem',
	'sender',
	'readers',
	'echo',
	'dispatch',
	'local',
	'chambers',
	'banks',
];
if (!modes.includes(name)) throw Error('Choose ' + modes.join(', '));
mkdirSync(output, { recursive: true });
const browser = await chromium.launch();
const towerHeight = name === 'local' ? 348 : name === 'cores' ? 256 : name === 'queues' ? 304 : name === 'disks' ? 274 : 246;
const followPlate = ['local', 'encoder', 'queues', 'printer', 'cache', 'disks', 'cores'].includes(name);
const swap = name === 'swap';
const adjacent = name === 'adjacent';
const floors = name === 'floors';
const closeup = name === 'mounts' || name === 'through';
const build = name === 'platform' || name === 'router' || swap || adjacent;
const reel = adjacent ? name : swap ? 'reverse-lead' : name === 'router' ? 'filter-router' : 'node-platform';
const tile = (page, pad, position) => page.locator(`[data-module-pad="${pad}"][data-tile="${position}"]`);
async function film(chapter, goal, sec, { extra = false, pins, skip = 0, clip = chapter, pad } = {}) {
	const wide = {
		deviceScaleFactor: swap ? 2.5 : 1,
		viewport: swap
			? { width: 400, height: 848 }
			: name === 'modules' || build
				? { width: 1160, height: 826 }
				: { width: 980, height: 936 },
	};
	const close = ['hosts', 'writes', 'rockets', 'stale', 'handoffs', 'loss'].includes(name)
		? { deviceScaleFactor: 3, viewport: { width: 1440, height: 900 } }
		: name === 'cores'
			? { deviceScaleFactor: 2, viewport: { width: 930, height: 812 } }
			: { deviceScaleFactor: name === 'disks' ? 2 : 4, viewport: { width: 1060, height: 976 } };
	const deck = { deviceScaleFactor: 1.5, viewport: { width: 1200, height: 880 } };
	const tower = { deviceScaleFactor: 4, viewport: { width: 1360, height: 747 } };
	const opener = { deviceScaleFactor: 2, viewport: { width: 960, height: 540 } };
	const phone = { deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, hasTouch: true };
	const port = {deviceScaleFactor:1.25, viewport:{width:1360,height:816}};
	const camera =
		clip === 'cuts' ? { ...close, deviceScaleFactor: 1.5 } :
		['local', 'chambers', 'banks'].includes(name) ? { deviceScaleFactor: 2, viewport: { width: 1440, height: 880 } } :
		name === 'sites' ? { deviceScaleFactor: 1.25, viewport: { width: 1440, height: 880 } } :
		name === 'stale' || name === 'handoffs' || name === 'loss' ? close :
		name === 'sender' ? { deviceScaleFactor: 1.25, viewport: { width: 1440, height: 900 } } :
		name === 'modem' ? port : name === 'jobs' ? phone : name === 'opener' ? opener : floors ? tower : pad ? close : adjacent ? deck : wide;
	const page = await browser.newPage(
		['crafting', 'repairs', 'rush', 'pods', 'job-template', 'pod-fit', 'construction'].includes(name) ? { viewport: { width: 1360, height: 840 }, deviceScaleFactor: 1 } : camera,
	);
	const tutorial = name === 'construction';
	const path = tutorial ? site + '/tutorial' : site + '/campaign?chapter=' + chapter + '&goal=' + goal + (extra ? '&extra=1' : '');
	const key = chapter + '/' + goal;
	await page.routeWebSocket('**/*', () => {});
	await page.goto(path, { waitUntil: 'networkidle' });
	if (!tutorial) await page.evaluate(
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
	await installCaptureClock(page);
	await page.reload({ waitUntil: 'networkidle' });
	await page.locator(tutorial ? '[data-build="0"]' : '[data-pad="1"]').waitFor();
	const tap = (control) => control.evaluate((b) => b.click());
	if (closeup || floors || (build && name !== 'router')) {
		await buildMissing(page, tap);
		await openRack(page, pad ?? 1, tap);
	}
	await pauseForCapture(page);
	// Anchor to the installed platform's nameplate. Keep the native pixel
	// grid, including the fiber approaches and the entire return jack.
	let crop;
	// Pull back far enough to see both broken fibers in the same frame.
	if (clip === 'cuts') crop = { x: 806, y: 192, width: 584, height: 464 };
	if (name === 'sites') crop = { x: 544, y: 232, width: 680, height: 400 };
	if (name === 'stale') {
		const dock = await page.locator('[data-pad="0"]').boundingBox();
		crop = { x: Math.round(dock.x + dock.width / 2) - 124, y: Math.round(dock.y) - 258, width: 248, height: 288 };
	}
	if (name === 'sender') {
		// Keep both sides of the fiber visible, including the sender
		// capacity and the Node.js intake, at the native desktop pitch.
		crop = { x: 80, y: 256, width: 856, height: 440 };
	}
	const abovePlate = name === 'local' && clip !== 'stacked' ? 246
		: name === 'cores' && clip === 'chain' ? 196 : towerHeight;
	if (pad !== undefined) {
		const plate = await page.locator(`[data-pad="${pad}"]`).boundingBox();
		if (!plate) throw Error('Missing machine');
		crop = {
			x: Math.round(plate.x + plate.width / 2) - 200,
			y: Math.round(plate.y) - (floors ? 277 : 225),
			width: 400,
			height: floors ? 320 : 225,
		};
		if (name === 'dispatch') crop.y -= 11; // Include both route badges.
		if (name === 'loss' || name === 'chambers' || name === 'banks') {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 146,
				y: Math.round(plate.y) - (name === 'banks' ? 276 : clip === 'wave' ? 206 : 192),
				width: 292,
				height: name === 'banks' ? 298 : name === 'chambers' ? 214 : 232,
			};
		}
		if (name === 'handoffs') {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 180,
				y: Math.round(plate.y) - 290,
				width: 360,
				height: 348,
			};
		}
		if (name === 'rockets') {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 128,
				y: Math.round(plate.y) - 312,
				width: 256,
				height: 312,
			};
		}
		if (name === 'hosts' || name === 'writes') {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 132,
				y: Math.round(plate.y) - (name === 'writes' ? 300 : 224),
				width: 264,
				height: name === 'writes' ? 330 : 254,
			};
		}
		if (name === 'access') {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 185,
				y: Math.max(0, Math.round(plate.y) - 209),
				width: 370,
				height: 288,
			};
		}
		if (followPlate) {
			crop = {
				x: Math.round(plate.x + plate.width / 2) - 154,
				y: Math.round(plate.y) - abovePlate,
				width: 308,
				height: towerHeight + (name === 'cores' ? 90 : 70),
			};
		}
	}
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
			build
				? resolve(import.meta.dirname, '../../../docs/game/recordings/' + reel + '.mp4')
				: resolve(output, clip + '-' + name + '.mp4'),
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
	const done = once(encoder, 'exit');
	try {
		if (!tutorial && !build && !closeup && !floors && name !== 'modem' && name !== 'sender' && name !== 'crafting' && name !== 'repairs' && name !== 'pod-fit')
			await page.getByRole('button', { name: '▶ Run', exact: true }).evaluate((b) => b.click());
		if (skip) await page.clock.runFor(skip * 1000);
		// Start both runs at 1×. Then use Replay to follow just the first job.
		const stops = clip === 'early' ? [22] : [66, 106, 1472, 1478];
		const start = clip === 'early' ? fps : 3 * fps;
		for (let f = 0; f < sec * fps; f++) {
			if (tutorial) {
				// Follow the actual tutorial targets. The first run saves the
				// part. The second fits Clone to meet the two read orders.
				if ((f > 0 && f <= frameAt(12800) && f % frameAt(800) === 0) ||
					(f >= fps * 16 && f <= fps * 19 && f % fps === 0)) {
					await tap(page.locator('button[data-cue]'));
				}
				if (f === fps * 15 || f === fps * 22) {
					await tap(page.locator('.finish'));
					assert.equal(await page.locator('.result.passed').count(), Number(f === fps * 22));
				}
			}
			if (name === 'jobs' && f >= start && (f - start) % (2 * fps) === 0) {
				const elapsed = f - start;
				const stop = stops[elapsed / (2 * fps)];
				if (stop !== undefined) {
					await page.getByRole('slider', { name: 'Replay', exact: true }).evaluate((el, ms) => {
						el.valueAsNumber = ms;
						el.dispatchEvent(new Event('input', { bubbles: true }));
					}, stop);
					if (!elapsed) await page.getByRole('button', { name: 'Enlarge packet' }).click();
					console.log(clip, stop, await page.locator('.cutaway canvas').getAttribute('aria-label'));
				}
			}
			if ((name === 'modem' || name === 'sender') && f === fps)
				await page.getByRole('button', { name: '▶ Run', exact: true }).click();
			if (name === 'crafting') await craft(page, f);
			if (name === 'repairs') await repair(page, f);
			if (name === 'pod-fit') await sizeWorkers(page, f);
			if (name === 'platform') await demonstrate(page, f);
			if (name === 'router' || swap) await owners(page, f);
			if (adjacent) await placeRouter(page, f);
			if (floors) {
				if (f === frameAt(560)) {
					const scale = page.locator('[data-floor-scale="' + pad + '"]');
					await scale.click();
					assert.equal(await scale.getAttribute('aria-pressed'), 'true');
				}
				// One edit on the roof should change the complete stack.
				if (f === frameAt(1440)) await tile(page, pad, 0).click();
				if (f === frameAt(1840)) await tile(page, pad, 1).hover();
				if (f === frameAt(2520)) {
					await tile(page, pad, 1).click();
					await page.mouse.move(5, 5);
					assert.match(
						await tile(page, pad, 1).getAttribute('aria-label'),
						goal === 2 ? /Assembler/ : /Filter/,
					);
				}
				if (f === frameAt(3200)) await page.getByRole('button', { name: '▶ Run', exact: true }).click();
			}
			if (closeup) {
				const front = tile(page, pad, 2);
				if (f === frameAt(480)) await tile(page, pad, pad === 1 ? 0 : 1).click();
				if (f === frameAt(880)) await front.hover();
				if (f === frameAt(1520)) {
					await front.click();
					await page.mouse.move(5, 5);
					assert.match(await front.getAttribute('aria-label'), /Filter → (Router|Assembler|Clone)/);
				}
				if (f === frameAt(2000)) {
					await page.getByRole('button', { name: '▶ Run', exact: true }).click();
					// The launch log opens with a publication. Start the close-up on the first read.
					if (chapter === 'celebrity') await page.clock.runFor(4500);
				}
			}
			await page.clock.runFor(frameStep(f));
			// The result strip can move the entire floor. Keep the camera
			// registered to the same label through the final handoff.
			if (followPlate) {
				const plate = await page.locator('[data-pad="' + pad + '"]').boundingBox();
				assert(plate && crop);
				const viewport = page.viewportSize();
				crop.x = Math.max(0, Math.min(viewport.width - crop.width, Math.round(plate.x + plate.width / 2) - crop.width / 2));
				crop.y = Math.max(0, Math.min(viewport.height - crop.height, Math.round(plate.y) - abovePlate));
			}
			if (f % fps === 0) console.log(clip, skip + f / fps, await page.locator('output').first().innerText());
			const data = await page.screenshot({ clip: crop });
			if (!swap && !adjacent && build && f === (name === 'router' ? frameAt(21890) : 21 * fps))
				await page.screenshot({
					path: resolve(import.meta.dirname, '../../../docs/game/art/' + reel + '.png'),
				});
			if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain');
		}
	} finally {
		encoder.stdin.end();
	}
	if ((await done)[0] !== 0) throw Error(chapter);
	await page.close();
}
// Same rack, same orders. First overbook the host, then redistribute
// its slots by dragging the real machine contacts. Keep the 1× clock.
async function sizeWorkers(page, frame) {
	const aim = async (key) => {
		const b = await page.locator('[data-gauge="' + key + '"]').boundingBox();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
	};
	const hit = name => page.getByRole('button', { name, exact: true }).evaluate(b => b.click());
	const release = async () => {
		await page.mouse.up();
		await page.mouse.move(5, 5);
	};
	switch (frame) {
		case frameAt(500): await aim('copies-2'); return page.mouse.down();
		case frameAt(800): return aim('copies-4');
		case frameAt(1600): return release();
		case frameAt(2200): return hit('▶ Run');
		case frameAt(11100): return hit('Finish');
		case frameAt(13000):
			assert.match(await page.locator('main').innerText(), /4 < 10/);
			await aim('units-4');
			return page.mouse.down();
		case frameAt(13300): return aim('units-2');
		case frameAt(13700): return aim('units-1');
		case frameAt(14400): return release();
		case frameAt(14900): await aim('copies-4'); return page.mouse.down();
		case frameAt(15200): return aim('copies-5');
		case frameAt(15600): return aim('copies-10');
		case frameAt(16300): return release();
		case frameAt(17000): return hit('▶ Run');
		case frameAt(31500): assert.match(await page.locator('main').innerText(), /10 ≥ 10/);
	}
}
// Compare both clocks, then tap the actual engine output to move
// assembly ahead of the rush. Follow the full new workload at 1×.
async function repair(page, frame) {
	const hit = (name) => page.getByRole('button', { name, exact: true }).first().evaluate((b) => b.click());
	switch (frame / fps) {
		case 1: return hit('Finish');
		case 4:
			assert.match(await page.locator('#recipe-times').innerText(), /60 ms/);
			return page.locator('[data-switch="4"]').evaluate((b) => b.click());
		case 5: return hit('▶ Run');
		case 30:
			assert.match(await page.locator('#recipe-times').innerText(), /60 → 48 ms/);
			assert.equal(await page.locator('.result.passed').count(), 1);
	}
}
// Start with copies, trace the write fan-out, then leave a key inside
// each engine. The launch plays at the game's normal speed.
async function craft(page, frame) {
	const tap = (target) => target.evaluate((button) => button.click());
	const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
	switch (frame / fps) {
		case 1: return hit('Finish');
		case 3:
			assert.equal(await page.locator('.result.passed').count(), 0);
			return trace(page, tap);
		case 4: return hit('Next step');
		case 5: return hit('Next step');
		case 6:
			await hit('Back to floor');
			return hit('Starter');
		case 7: return tap(page.locator('[data-switch="1"]'));
		case 8: return hit('▶ Run');
		case 32.5: return page.locator('.result.passed').waitFor({ timeout: 1500 });
		case 33: return hit('Enlarge packet');
		case 35: return hit('Rocket plan');
		case 37: return hit('Inside engine');
		case 40: return hit('Delivery');
	}
}
// Keep the stamp rules and both disks fixed. First try parallel modules,
// then the right order and the wrong order on the very same front tile.
async function placeRouter(page, frame) {
	const hit = (name) => page.getByRole('button', { name, exact: true }).click();
	const finish = async (pass) => {
		await hit('Finish');
		assert.equal(await page.locator('.result.passed').count(), Number(pass));
	};
	// Let the placement preview appear before committing each move.
	if (frame === frameAt(2400)) return tile(page, 1, 2).hover();
	if (frame === frameAt(5400)) return tile(page, 1, 0).hover();
	switch (frame / fps) {
		case 0:
			return finish(false);
		case 2:
			return tile(page, 1, 1).click();
		case 3:
			return tile(page, 1, 2).click();
		case 4:
			return finish(true);
		case 5:
			return tile(page, 1, 2).click();
		case 6:
			return tile(page, 1, 0).click();
		case 7:
			return finish(false);
		case 9:
			return hit('Undo');
		case 10:
			return hit('▶ Run');
		case 15:
			return finish(true);
	}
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
			return slot(3);
		case 7:
			return tap(tile(page, 2, 2));
		case 10:
			return hit('Finish');
		case 12:
			return slot(1);
		case 13:
			return tap(page.locator('[data-pad="2"]'));
		case 14:
			return hit('▶ Run');
		case 24:
			return hit('Finish');
		case 25:
			await page.locator('.result.passed').waitFor();
			break;
	}
}
// Build on the untouched floor. Split the saves first, inspect the wrong
// shelf, then match the reads. Show the opening saves at the normal 1x pace.
async function owners(page, frame) {
	const tap = (button) => button.evaluate((b) => b.click());
	const fit = (key, value) => tap(page.locator('[data-' + key + '="' + value + '"]'));
	const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
	// Swap the same two modules on a phone, then restore the order.
	if (swap) {
		switch (frame / fps) {
			case 0:
				return hit('Finish');
			case 2:
				return fit('module-slot', 3);
			case 3:
				return fit('module-slot', 4);
			case 4:
				return hit('Finish');
			case 6:
				return trace(page, tap);
			case 8:
				return tap(tile(page, 1, 2));
			case 9:
				return tap(tile(page, 1, 0));
			case 10:
				return page.getByRole('slider', { name: 'Replay' }).evaluate((input) => {
					input.valueAsNumber = 0;
					input.dispatchEvent(new Event('input', { bubbles: true }));
				});
			case 11:
				return hit('▶ Run');
			case 16:
				return hit('Finish');
			case 17:
				return page.locator('.result.passed').waitFor();
		}
		return;
	}
	switch (frame / fps) {
		case 1:
			return fit('build', 3);
		case 2:
			return fit('foundation', 3);
		case 3:
			return tap(page.locator('[data-fiber]'));
		case 4:
			return fit('pad', 3);
		case 5:
			return fit('pad', 1);
		case 6:
			return openRack(page, 1, tap);
		case 7:
			return fit('module-part', 'Router');
		case 8:
			return fit('module-slot', 4);
		case 9:
			return fit('stamp', '1-2');
		case 10:
			return fit('stamp', '1-8');
		case 11:
			return hit('Finish');
		case 13:
			assert.match(await page.locator('.inspect').innerText(), /Filter isolated/);
			return openRack(page, 1, tap);
		case 14:
			return tap(tile(page, 1, 1));
		case 15:
			return tap(tile(page, 1, 2));
		case 16:
			return hit('Finish');
		case 18:
			assert.match(await page.locator('.inspect').innerText(), /Owner B.*Owner A/);
			return openRack(page, 1, tap);
		case 19:
			return fit('stamp', '2-2');
		case 20:
			return fit('stamp', '2-8');
		case 21:
			return hit('▶ Run');
		case 22:
			return hit('Pause');
		case 23:
			assert.equal(await page.locator('[data-reading]').getAttribute('data-owner'), 'A');
			return hit('Resume');
		case 25:
			assert.equal(await page.locator('[data-reading]').getAttribute('data-owner'), 'B');
			break;
		case 31:
			return hit('Finish');
		case 32:
			await page.locator('.result.passed').waitFor();
			break;
	}
}
async function mounts() {
	// Keep both side modules in sight as one slides into the adjacent well.
	// These are the actual full-difficulty decks. Only the camera is cropped.
	await film('sharding', 1, 7, { pins: [1, 10, 10, 2, 2, 0], pad: 1 });
	await film('night', 3, name === 'through' ? 9 : 7, {
		extra: true,
		pins: [0, 1, 1, 2, 2, 0, 0, 0, 0, 0],
		pad: 2,
	});
	const shots = ['sharding', 'night'];
	if (name === 'through') {
		await film('celebrity', 2, 13, { pins: [2, 1, 2, 0, 1, 1, 0, 0, 0], pad: 1 });
		shots.push('celebrity');
	}
	await stitch(shots, name);
}
async function chain() {
	// Mount the Router in front of the right-side Filter. In the CPU
	// lab, direct packages go to B, leaving A's two-stage line in clear view.
	await film('sharding', 1, 6, { pins: [1, 10, 10, 2, 2, 2], pad: 1 });
	await film('night', 3, 7, { extra: true, pins: [0, 1, 1, 2, 2, 0, 1, 0, 0, 0], pad: 2 });
	await stitch(['sharding', 'night'], 'chain');
}
async function modules() {
	// First follow a complete write and the next read. Then repeat the
	// outage with identical CPU spend and a different placement.
	await film('first-server', 1, 8);
	await film('night', 1, 12, { extra: true, pins: [1, 0, 2, 2, 1, 0], clip: 'vertical' });
	await film('night', 1, 5, { extra: true, pins: [1, 2, 2, 0, 1, 2], skip: 8, clip: 'split' });
	await stitch(['first-server', 'vertical', 'split'], 'module-paths');
}
async function stitch(shots, title) {
	const clips = shots.flatMap((clip) => ['-i', resolve(output, clip + '-' + name + '.mp4')]);
	const path = resolve(import.meta.dirname, '../../../docs/game/recordings/' + title + '.mp4');
	const video = spawn(
		'ffmpeg',
		[
			'-y',
			'-loglevel',
			'error',
			...clips,
			'-filter_complex',
			shots.map((_, i) => '[' + i + ':v]').join('') + 'concat=n=' + shots.length + ':v=1:a=0',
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
	return path;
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
	if (name === 'banks') {
		await film('catalog', 2, 6, { pad: 1, pins: [1, 2], clip: 'twenty' });
		await film('morning-edition', 2, 3, { pad: 1, skip: 3, clip: 'readback' });
		await stitch(['twenty', 'readback'], 'waiting-chambers');
	} else if (name === 'chambers') {
		// Let the lookup clear the stop. Follow the full service on each
		// task bed and cut to the receiving drum before either upload lands.
		await film('render-farm', 2, 3, { extra: true, pad: 0, pins: [1, 0, 0, 0, 0], clip: 'jam' });
		await film('render-farm', 2, 8, { extra: true, pad: 2, pins: [0, 0, 2, 1, 0], skip: 1, clip: 'worker' });
		await film('premiere', 2, 8, { pad: 2, clip: 'encoding' });
		await film('premiere', 2, 2, { pad: 4, clip: 'bucket', skip: 8 });
		await stitch(['jam', 'worker', 'encoding', 'bucket'], 'integrated-handoffs');
		for (const [rule, clip] of ['overwrite', 'atomic'].entries())
			await film('seats', 1, 4, { pad: 2, pins: [rule, 7], skip: 2.75, clip });
		for (const [resume, clip] of ['skipped', 'resumed'].entries())
			await film('knowledge-assistant', 2, 3, { pad: 4, pins: [1, 1, 2, 1, 1, 1, resume, 1, 1], skip: 8.75, clip });
		await stitch(['overwrite', 'atomic', 'skipped', 'resumed'], 'holds-and-edits');
	} else if (name === 'local') {
		await film('render-farm', 2, 4, { extra: true, pad: 0, pins: [1, 0, 0, 0, 0], clip: 'overrun' });
		await film('upload-intake', 2, 6, { extra: true, pad: 0, pins: [1, 2, 0, 0, 0], clip: 'stacked' });
		await film('guestbook', 1, 4, { pad: 1, pins: [1, 1], clip: 'file' });
		await film('video-site', 1, 3, { pad: 1, skip: 4, clip: 'inline' });
		await film('agent-platform', 2, 4, { pad: 1, skip: 2.5, clip: 'refund' });
		await film('request-path', 3, 5, { extra: true, pad: 0, pins: [1, 1, 1, 2], skip: 4, clip: 'mixed' });
		await film('render-farm', 2, 3, { extra: true, pad: 2, pins: [0, 0, 2, 1, 0], clip: 'dedicated' });
		await film('upload-intake', 2, 3, { extra: true, pad: 2, pins: [0, 0, 2, 1, 0], clip: 'agent' });
		await film('premiere', 1, 4, { pad: 2, pins: [1, 1, 1, 0, 0], clip: 'reel' });
		const path = await stitch(['overrun', 'stacked', 'file', 'inline', 'refund', 'mixed', 'dedicated', 'agent', 'reel'], 'inside-node');
		// All four examples at exactly one image pixel per native art pixel.
		const strip = spawn('ffmpeg', [
			'-y', '-loglevel', 'error', '-i', path, '-vf',
			"select='eq(n,39)+eq(n,840)+eq(n,922)+eq(n,1020)',crop=534:488:40:158,scale=267:244:flags=neighbor,tile=4x1",
			'-frames:v', '1', resolve(import.meta.dirname, '../../../docs/game/art/platform-roles.png'),
		], { stdio: ['ignore', 'ignore', 'inherit'] });
		if ((await once(strip, 'exit'))[0] !== 0) throw Error('Platform comparison failed');
	} else if (name === 'construction') {
		await film('first-server', 1, 24);
		await stitch(['first-server'], 'build-and-wire');
	} else if (name === 'loss') {
		await film('first-server', 1, 1.5, { pad: 1, pins: [1, 0, 1, 1, 1], clip: 'unsent' });
		await film('breaking-news', 3, 1.5, { pad: 2, pins: [1, 0, 0, 0], skip: 13.5, clip: 'offline' });
		await film('app-outages', 2, 3, { pad: 1, pins: [1, 0, 0, 0], clip: 'wave' });
		await film('second-region', 3, 3, { pins: [0, 1, 1, 1, 2, 1, 2], skip: 16, clip: 'cuts' });
		await film('first-server', 1, 1.5, { pad: 1, clip: 'sent' });
		await film('first-server', 1, 3.5, { pad: 2, skip: 0.7, clip: 'saved' });
		await stitch(['unsent', 'offline', 'wave', 'cuts', 'sent', 'saved'], 'packet-loss');
	} else if (name === 'rockets') {
		// The first order and the post-edit batch run on the same press.
		const setup = { extra: true, pins: [0, 1, 0, 0], pad: 1 };
		await film('product-catalog', 2, 3, { ...setup, clip: 'first', skip: 1.7 });
		await film('product-catalog', 2, 10.5, { ...setup, clip: 'batch', skip: 11.5 });
		await stitch(['first', 'batch'], 'rocket-press');
	} else if (name === 'handoffs') {
		// Native desktop close-ups. Preserve the complete entry and exit
		// around each cut, including the switch between two queued copies.
		await film('first-server', 1, 1.5, { pad: 1, clip: 'store' });
		await film('first-server', 1, 3.5, { pad: 2, skip: 0.7, clip: 'hoist' });
		await film('breaking-news', 1, 2, { pad: 0, pins: [0, 0, 0, 0], skip: 4.5, clip: 'socket' });
		await film('breaking-news', 1, 3, { pad: 2, pins: [0, 0, 0, 0], skip: 3, clip: 'dispatch' });
		await film('breaking-news', 1, 3, { pad: 2, pins: [0, 0, 0, 0], skip: 8.5, clip: 'exchange' });
		await film('breaking-news', 1, 2, { pad: 3, pins: [0, 0, 0, 0], skip: 10, clip: 'receiver' });
		await film('edge-cdn', 1, 5, { pad: 3, skip: 4, clip: 'fill' });
		await stitch(['store', 'hoist', 'socket', 'dispatch', 'exchange', 'receiver', 'fill'], 'machine-handoffs');
	} else if (name === 'sites') {
		// Compare the same first write on both settings. Keep the printer
		// and both shelves in frame through the acknowledgment and cut.
		await film('breaking-news', 1, 3, { pins: [0, 0, 0, 0], skip: 3, clip: 'local' });
		await film('breaking-news', 1, 3, { pins: [1, 0, 0, 0], skip: 3, clip: 'held' });
		await film('breaking-news', 1, 4, { pins: [1, 0, 0, 0], skip: 9.5, clip: 'round-trip' });
		await film('breaking-news', 2, 9, { pins: [1, 1, 0, 0], skip: 5, clip: 'severed' });
		await stitch(['local', 'held', 'round-trip', 'severed'], 'replica-ack');
	} else if (name === 'stale') {
		await film('product-catalog', 3, 4, { pins: [33, 2, 0], skip: 5, clip: 'old' });
		await film('product-catalog', 3, 4, { pins: [33, 0, 1], skip: 5, clip: 'current' });
		await stitch(['old', 'current'], 'tank-delivery');
	} else if (name === 'hosts') {
		// Same five slots. In the second take the export Pod releases its
		// unit at 3,004 ms. Follow with a failed and a ready replacement.
		await film('overnight-farm', 2, 4, { pad: 3, pins: [1, 1, 1, 1, 1, 1, 1], clip: 'attached' });
		await film('overnight-farm', 2, 6, { pad: 3, pins: [1, 1, 1, 1, 1, 1, 2], clip: 'shared' });
		await film('release-day', 1, 3, { pad: 2, pins: [1, 1, 1, 1, 0, 0], skip: 6.5, clip: 'failed' });
		await film('release-day', 1, 3, { pad: 2, pins: [1, 1, 1, 0, 0, 0], skip: 6.5, clip: 'healthy' });
		await stitch(['attached', 'shared', 'failed', 'healthy'], 'kubernetes-placement');
	} else if (name === 'writes') {
		await film('byline', 1, 5, { pad: 2, pins: [0, 1, 0], clip: 'recall' });
		await film('product-catalog', 3, 8, { pad: 2, pins: [33, 1, 0], clip: 'hundred' });
		await stitch(['recall', 'hundred'], 'postgres-batches');
	} else if (name === 'job-template') {
		// Same three requests. Change eligibility, then host lifetime.
		await film('overnight-farm', 1, 2, { pins: [1, 1, 0, 2, 0, 0, 0], clip: 'barred' });
		await film('overnight-farm', 1, 7, { pins: [1, 0, 1, 2, 0, 0, 0], skip: 3.5, clip: 'reclaim' });
		await film('overnight-farm', 1, 5, { pins: [1, 1, 1, 2, 0, 0, 0], skip: 3, clip: 'owned' });
		await film('overnight-farm', 1, 3, { pins: [1, 1, 1, 2, 0, 0, 0], skip: 9, clip: 'delivery' });
		await stitch(['barred', 'reclaim', 'owned', 'delivery'], 'job-template');
	} else if (name === 'pod-fit') {
		await film('shared-machine', 2, 32, { pins: [2, 1], clip: 'fit' });
		await stitch(['fit'], 'pod-fit');
	} else if (name === 'pods') {
		// Hold the workload and host fixed. Compare one, five and ten
		// independently running motors at the same point in the batch.
		await film('shared-machine', 2, 5, { pins: [2, 0], clip: 'wide' });
		await film('shared-machine', 2, 5, { pins: [1, 3], clip: 'pairs' });
		await film('shared-machine', 2, 5, { pins: [0, 4], clip: 'singles' });
		await stitch(['wide', 'pairs', 'singles'], 'host-pods');
	} else if (name === 'rush') {
		// Keep the actual edit, read, commit and delivery in each clip.
		await film('shared-machine', 1, 16, { extra: true, pins: [0, 1, 0, 0, 1], skip: 5.5, clip: 'stale' });
		await film('shared-machine', 2, 19, { extra: true, pins: [0, 0, 0, 0, 1], skip: 5, clip: 'fresh' });
		await stitch(['stale', 'fresh'], 'orders-during-rebuild');
	} else if (name === 'repairs') {
		await film('indexes', 2, 32, { extra: true, pins: [0, 0, 1, 0, 0], clip: 'spares' });
		await stitch(['spares'], 'repairs-first');
	} else if (name === 'crafting') {
		await film('product-catalog', 2, 42, { extra: true, pins: [0, 0, 0, 0], clip: 'nozzle' });
		await stitch(['nozzle'], 'rocket-crafting');
	} else if (name === 'sender') {
		for (const [i, clip] of ['two', 'four', 'eight'].entries())
			await film('request-path', 2, i === 2 ? 7 : 4, { pins: [2, 1, 2, i], clip });
		await stitch(['two', 'four', 'eight'], 'sender-buffer');
		// Hold the sender at eight places. The CPU count and port speed
		// stay fixed. Only the ground-level waiting rail changes.
		for (const [i, clip] of ['bare', 'short'].entries())
			await film('request-path', 2, 6, { pins: [2, 1, i, 2], clip });
		await stitch(['bare', 'short', 'eight'], 'receiving-rack');
	} else if (name === 'dispatch') {
		// One Three CPUs run. Skip the quiet intervals before each outage.
		const setup = { extra: true, pad: 1, pins: [1, 2, 0, 2, 1, 2] };
		await film('night', 1, 6, { ...setup, clip: 'wave' });
		await film('night', 1, 3, { ...setup, clip: 'to-b', skip: 9 });
		await film('night', 1, 3, { ...setup, clip: 'to-a', skip: 15.5 });
		await stitch(['wave', 'to-b', 'to-a'], 'nginx-routing');
	} else if (name === 'echo') {
		// Same wiring and incoming load. Echo sends it straight back.
		// Only the final build receives a committed save from storage.
		const bypass = { pad: 1, pins: [1, 1, 0, 0, 1] };
		await film('first-server', 1, 2, { ...bypass, clip: 'loaded' });
		await film('first-server', 1, 2, { ...bypass, clip: 'empty', skip: 5.7 });
		await film('first-server', 1, 5, { pad: 1, clip: 'stored', pins: [1, 1, 1, 1, 1] });
		await stitch(['loaded', 'empty', 'stored'], 'echo-and-save');
	} else if (name === 'readers') {
		// Cut straight to the first visit. Same crew, records, index
		// and two reader CPUs. The front mount makes a serial handoff.
		const pins = [2, 1, 2, 0, 1, 1, 0, 0];
		await film('celebrity', 2, 5, { pad: 1, clip: 'parallel', skip: 5.4, pins: [...pins, 0] });
		await film('celebrity', 2, 10, { pad: 1, clip: 'chained', skip: 4.2, pins: [...pins, 2] });
		await stitch(['parallel', 'chained'], 'reader-cpus');
	} else if (name === 'modem') {
		await film('first-server',1,13);
		await film('catalog',1,6);
		await stitch(['first-server','catalog'],'modem-dock');
	} else if (name === 'access') {
		// First a miss behind Filter, then the same restricted hit in each orientation.
		await film('knowledge-assistant', 2, 5, { clip: 'check', pad: 1 });
		await film('knowledge-assistant', 2, 6, {
			clip: 'leak', pad: 1, skip: 14, pins: [1, 0, 2, 1, 1, 1, 1, 2, 1],
		});
		// Stay for the next allowed tray so the idle Clone and the active
		// handoff can be compared on the same corrected platform.
		await film('knowledge-assistant', 2, 7, { clip: 'stopped', pad: 1, skip: 15 });
		await stitch(['check', 'leak', 'stopped'], 'access-check');
	} else if (name === 'cache') {
		// Follow the same shelf through both bursts. Only the quiet gap
		// between the first burst and the edit is cut.
		await film('viral-link', 2, 7, { clip: 'original', pad: 3, skip: 7.7 });
		await film('viral-link', 2, 8, { clip: 'replacement', pad: 3, skip: 16 });
		await stitch(['original', 'replacement'], 'redis-revision');
	} else if (name === 'printer') {
		// One reserved socket, then three long renders overlapping
		// with the preview in the fourth socket of an over-budget build.
		await film('render-farm', 1, 5, { pad: 3, clip: 'dedicated' });
		await film('render-farm', 1, 6, { pad: 3, clip: 'loaded', pins: [2, 1, 1, 2] });
		await stitch(['dedicated', 'loaded'], 'optical-printer');
	} else if (name === 'cores') {
		// Same read burst, first queued and then split across the deck.
		// The writes at the end use a second copy of the complete floor.
		await film('on-call', 1, 5, { pad: 1, clip: 'alone', pins: [0, 0] });
		await film('on-call', 1, 5, { pad: 1, clip: 'pair', pins: [1, 0] });
		await film('request-path', 2, 6, { pad: 1, clip: 'stack', pins: [2, 2, 2, 2] });
		await film('sharding', 1, 4, { pad: 1, clip: 'chain', pins: [1, 10, 10, 1, 1, 1] });
		await stitch(['alone', 'pair', 'stack', 'chain'], 'node-platform-cpus');
	} else if (name === 'disks') {
		// Same deliveries and 32 ms reads. Only the fitted disk lanes change.
		for (const [setting, clip] of ['single', 'double', 'four'].entries())
			await film('catalog', 1, 6, { pad: 2, clip, pins: [setting, 0] });
		await stitch(['single', 'double', 'four'], 'postgres-lanes');
	} else if (name === 'queues') {
		// A dedicated lane with and without borrowing, then weighted dispatch
		// from a single line. The crop stays registered to RabbitMQ.
		await film('render-farm', 1, 6, { pad: 1, clip: 'borrow', pins: [1, 0, 1, 0] });
		await film('render-farm', 1, 6, { pad: 1, clip: 'reserve' });
		await film('dispatch', 1, 7, { pad: 1, clip: 'weighted' });
		// Repeat the opening on the worker so direct pickups are visible.
		await film('dispatch', 1, 5, { pad: 3, clip: 'pickup' });
		await stitch(['borrow', 'reserve', 'weighted', 'pickup'], 'broker-lanes');
	} else if (name === 'encoder') {
		// Watch a read, pickup, encode and storage commit. Compare the
		// last two seconds and final positions under the same surge.
		await film('video-site', 2, 7, { clip: 'master', pad: 4, skip: 1 });
		await film('video-site', 6, 3, {
			clip: 'four', pad: 4, skip: 22, pins: [1, 1, 2, 0, 1, 3, 1, 2, 1, 1],
		});
		await film('video-site', 6, 3, { clip: 'six', pad: 4, skip: 22 });
		await stitch(['master', 'four', 'six'], 'encode-and-store');
	} else if (name === 'jobs') {
		await film('agent-platform', 2, 3, { clip: 'early', pins: [1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1] });
		await film('agent-platform', 2, 11, { clip: 'registered' });
		await stitch(['early', 'registered'], 'job-slips');
	} else if (name === 'opener') {
		// All three journeys, at the same rate a player sees on Run.
		await film('first-server', 1, 20);
		await stitch(['first-server'], 'save-and-clone');
	} else if (name === 'compare') await compare();
	else if (adjacent) await film('sharding', 1, 17, { pins: [1, 10, 10, 1, 1, 0] });
	else if (name === 'chain') await chain();
	else if (floors) {
		await film('night', 2, 10, {
			extra: true,
			pins: [0, 1, 1, 0, 2, 0, 0, 0, 0, 0],
			pad: 3,
			clip: 'assembler',
		});
		await film('night', 3, 10, {
			extra: true,
			pins: [0, 2, 1, 2, 2, 0, 1, 0, 0, 0],
			pad: 2,
			clip: 'assembly',
		});
		await stitch(['assembler', 'assembly'], name);
	} else if (closeup) await mounts();
	else if (name === 'modules') await modules();
	else if (swap) await film('sharding', 1, 18, { pins: [1, 10, 10, 1, 1, 1] });
	else if (name === 'router') await film('sharding', 1, 34, { pins: [0, 0, 0, 1, 0, 0] });
	else if (name === 'platform')
		await film('night', 3, 27, { extra: true, pins: [0, 2, 1, 0, 2, 0, 0, 0, 0, 0] });
	else await Promise.all([film('first-server', 1, 6), film('celebrity', 2, 10)]);
} finally {
	await browser.close();
}
