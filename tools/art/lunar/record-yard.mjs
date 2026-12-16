// Start the study app on port 5197. "node record-yard.mjs" renders the
// close-ups. "--play" also captures the interactive page at normal speed.
import { chromium } from 'playwright';
import { fps, frameAt, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = resolve(import.meta.dirname, '../../../docs/game/recordings');
mkdirSync(dir, { recursive: true });
const url = (process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-yard';
const browser = await chromium.launch();
function encoder(path, gameplay = false) {
	return spawn(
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
			...(gameplay ? [] : ['-vf', 'scale=1920:1080:flags=neighbor']),
			'-an',
			'-c:v',
			'libx264',
			'-preset',
			'fast',
			'-crf',
			gameplay ? '21' : '15',
			'-pix_fmt',
			'yuv420p',
			'-movflags',
			'+faststart',
			path,
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
}
const actions = [
	['Build on pad A', 'PostgreSQL', 'Read ↘ B'],
	['Build on pad B', 'PostgreSQL', 'Save ● ↗ A', 'Read ● ↗ A'],
	['Build on pad B', 'Read replica', '+ Link', 'Copy', 'Read ↗ A'],
	['Build on pad B', 'CDN cache', '+ Link', 'Purge', 'Read ↗ A'],
	['Turn 1 Regular', 'Turn 2 Regular'],
	['Build on pad B', 'CDN cache', '+ Link', 'Copy', 'Read ◆ ↗ A'],
	['ACK before write', 'Stamp die Blank', 'Purchase'],
];
async function gameplay() {
	// Browser video records at its own cadence. Step the live page and
	// sample it directly, including the clicks and the gaps between runs.
	const page = await browser.newPage({ viewport: { width: 1120, height: 840 } });
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto(url + '?level=1', { waitUntil: 'networkidle' });
	await pauseForCapture(page);
	// Keep the last verified playthrough if any of the level checks fails.
	const tmp = mkdtempSync(resolve(tmpdir(), 'study-play-'));
	const path = resolve(tmp, 'playthrough.mp4');
	const ff = encoder(path, true);
	const exit = once(ff, 'exit');
	let frame = 0;
	async function capture() {
		await page.clock.runFor(frameStep(frame++));
		if (!ff.stdin.write(await page.screenshot())) await once(ff.stdin, 'drain');
	}
	// Accumulate the fractional frames of short holds across the whole film.
	let held = 0;
	async function hold(ms) {
		const first = frameAt(held);
		held += ms;
		for (let i = first; i < frameAt(held); i++) await capture();
	}
	const button = (name) => page.getByRole('button', { name, exact: true }).first();
	async function run(pass) {
		await page.mouse.move(16, 24);
		await button('▶ Run').click();
		await page.mouse.move(16, 24);
		const replay = button('Replay');
		const end = frame + 35 * fps;
		while (!(await replay.isVisible())) {
			assert(frame < end, 'Expected Replay within 35 seconds');
			await capture();
		}
		const result = await page.locator('.notice').innerText();
		assert.equal(result.startsWith('✓'), pass, result);
		console.log(result);
		await hold(1150);
	}
	try {
		for (let i = 0; i < actions.length; i++) {
			if (i) await page.locator('nav button').nth(i).click();
			await hold(550);
			if (i === 1) await run(false);
			for (const name of actions[i]) {
				await button(name).click();
				await hold(380);
			}
			await run(true);
		}
		assert.deepEqual(errors, []);
		ff.stdin.end();
		assert.equal((await exit)[0], 0);
		copyFileSync(path, resolve(dir, 'playthrough.mp4'));
	} finally {
		if (!ff.stdin.writableEnded) {
			ff.stdin.end();
			await exit;
		}
		await page.close();
		rmSync(tmp, { recursive: true, force: true });
	}
}
// [duration in seconds, speed, heading, caption, [level, focus, first simulated ms, label, use starter]]
const shots = [
	[
		5,
		0.25,
		'PostgreSQL',
		'The fork stores one carton. A read brings a copy down and leaves the original upstairs.',
		[0, 'A', 64, 'Write'],
		[0, 'A', 274, 'Read'],
	],
	[
		6,
		0.5,
		'Dispatch desk',
		'RabbitMQ picks two rush jobs and one regular job. PostgreSQL reads from two shelves.',
		[4, 'gate', 85, 'RabbitMQ'],
		[4, 'A', 85, 'PostgreSQL'],
	],
	[
		4,
		0.25,
		'First delivery',
		'The crane lowers a loaded pallet. The Node.js switch sends the write to A.',
		[0, 'dock', 4, 'Client'],
		[0, 'gate', 4, 'Node.js'],
	],
	[
		5,
		0.5,
		'Two busy studios',
		'The same eight requests arrive. One disk drops ticket 8. Two disks finish all eight on time.',
		[1, 'A', 310, 'One disk', true],
		[1, 'both', 310, 'Split by shape'],
	],
	[
		5,
		0.75,
		'The morning edition',
		'The editor needs the new seal right away. The replica gets its copy at 366 ms.',
		[2, 'A', 82, 'Primary'],
		[2, 'B', 82, 'Read replica'],
	],
	[
		6,
		0.75,
		'Festival poster',
		'A purge clears the old poster. The next visit fetches it again. Later visits use the cache.',
		[3, 'A', 685, 'Origin'],
		[3, 'B', 685, 'CDN cache'],
	],
	[
		5,
		0.5,
		'Encore',
		'The updated poster reaches the cache before the next visitor. Watch the red seal.',
		[5, 'A', 710, 'Origin'],
		[5, 'B', 710, 'CDN cache'],
	],
];
// Matched editor reads. Keep the two physical deliveries synchronized and
// hold the same inspection point as Show pickup before letting the copy land.
const editorShots = [
	[
		4,
		0.25,
		'Follow the editor',
		'Watch the brass clips. Which tray will leave with the sealed correction?',
		[2, 'B', 258, 'B   Read replica', false, 1],
		[2, 'A', 258, 'A   PostgreSQL', false, 0],
	],
	[
		2,
		0,
		'At pickup',
		'The replica still holds the original. The editor needs the red seal.',
		[2, 'B', 343, 'B   Read replica', false, 1],
		[2, 'A', 343, 'A   PostgreSQL', false, 0],
	],
	[
		3,
		0.15,
		'Copy arrives',
		'The replica catches up at 366 ms. The reply is already on its way.',
		[2, 'B', 343, 'B   Read replica', false, 1],
		[2, 'A', 343, 'A   PostgreSQL', false, 0],
	],
	[
		4,
		0.2,
		'Back at the dock',
		'Both reads took 184 ms. Only the tray on the right brought back the correction.',
		[2, 'dock', 378, 'Via B   Original', false, 1],
		[2, 'dock', 378, 'Via A   Sealed', false, 0],
	],
];
// Pin the same ordinary request on each wheel. Both start with the
// priority deck empty. Only the final pin differs between runs.
function dispatchShot(seconds, speed, title, note, at, left, right, focus = 'gate') {
	const pane = (rush, label) => [4, focus, at, label, false, undefined, [true, true, rush]];
	return [seconds, speed, title, note, pane(true, left), pane(false, right)];
}
const dispatchShots = [
	dispatchShot(
		3,
		0.3,
		'One deck waiting',
		'Regular #1 goes straight through. Neither wheel has spent its first turn.',
		21,
		'All rush',
		'Third pin regular',
	),
	dispatchShot(
		4,
		0.5,
		'Both decks waiting',
		'Two rush pickups. Watch the brass clips on regular #2 in the lower row.',
		98,
		'All rush',
		'Third pin regular',
	),
	dispatchShot(
		2,
		0,
		'Turn 3',
		'Only the third pin changed. The white lamp shows which deck opened.',
		268,
		'Rush #7',
		'Regular #2',
	),
	dispatchShot(
		3,
		0.3,
		'The next pickup',
		'On the left, #2 waits again. On the right, #2 leaves the queue.',
		268,
		'Rush #8 next',
		'Rush #7 next',
	),
	dispatchShot(
		5,
		0.5,
		'Regular #2   /   415 ms allowed',
		'Same disk, same requests. One pin cut the queue wait from 365 to 215 ms.',
		370,
		'549 ms   Late',
		'399 ms   On time',
		'dock',
	),
];
// Each pane plays the same two arrivals. Keep the early ACK experiment
// separate from the insert-key comparison.
function receipt(focus, at, label, die = 'append', ack = 'commit') {
	return [6, focus, at, label, false, null, null, { ack, die }];
}
const receiptShots = [
	[
		4,
		0.6,
		'Crash before the first write',
		'Only the broker on the right still holds the diamond after the crash.',
		receipt('gate', 30, 'ACK before write', 'append', 'handoff'),
		receipt('gate', 30, 'ACK after write'),
	],
	[
		4,
		0.4,
		'The diamond returns',
		'The retained slip makes a second trip. The first stamp prints on the right.',
		receipt('A', 216, 'Early ACK', 'append', 'handoff'),
		receipt('A', 216, 'Late ACK'),
	],
	[
		4,
		0.4,
		'Second purchase',
		'The circle commits. The worker disconnects before RabbitMQ gets an ACK.',
		receipt('gate', 397, 'RabbitMQ'),
		receipt('A', 397, 'PostgreSQL'),
	],
	[
		2,
		0,
		'Lost acknowledgement',
		'The same circle is waiting in the jaws and printed on a receipt.',
		receipt('gate', 533, 'Waiting for retry'),
		receipt('A', 533, 'Already saved'),
	],
	[
		5,
		0.4,
		'Same retry, different die',
		'The blank die prints another circle. The purchase die checks the existing slip.',
		receipt('A', 599, 'Blank'),
		receipt('A', 599, 'Purchase', 'once'),
	],
	[
		3,
		0,
		'One buyer, two purchases',
		'A buyer key blocks the second purchase. A purchase key skips only the extra stamp.',
		receipt('A', 782, 'Buyer', 'group'),
		receipt('A', 782, 'Purchase', 'once'),
	],
];
async function closeups() {
	const compare = process.argv.includes('--editor');
	const dispatch = process.argv.includes('--dispatch');
	const receipts = process.argv.includes('--receipts');
	const page = await browser.newPage();
	await page.goto(url, { waitUntil: 'networkidle' });
	const name = resolve(
		dir,
		receipts ? 'receipts.mp4' : dispatch ? 'dispatch.mp4' : compare ? 'editor.mp4' : 'machines.mp4',
	);
	const ff = encoder(name);
	const result = once(ff, 'exit');
	try {
		await page.evaluate(async () => {
			const { assets, scene, board } = await import('/src/lib/pallet/scene.ts');
			const { Yard } = await import('/src/lib/pallet/yard.ts');
			const { levels } = await import('/src/lib/pallet/levels.ts');
			const art = await assets();
			await document.fonts.load('16px "Super Pixel Bitmap"');
			const design = [
				{ pads: ['primary', 'empty'], paths: { write: 0, read: 0 } },
				{ pads: ['primary', 'primary'], paths: { save0: 0, save1: 1, diamond: 0, orange: 1 } },
				{ pads: ['primary', 'replica'], paths: { write: 0, editor: 0, read: 1 }, track: 'copy' },
				{ pads: ['primary', 'edge'], paths: { write: 0, read: 1 }, track: 'purge' },
				{ turns: [true, true, false] },
				{ pads: ['primary', 'edge'], paths: { write: 0, diamond: 1, orange: 0, editor: 0 }, track: 'copy' },
			];
			const B = board(1040, 650);
			const out = document.createElement('canvas');
			out.width = 960;
			out.height = 540;
			const c = out.getContext('2d');
			c.imageSmoothingEnabled = false;
			const cream = '#ffeed0',
				mint = '#8ee6d4',
				gold = '#ffd084',
				steel = '#acc9da';
			function text(s, x, y, size, col, align = 'left') {
				c.font = size + 'px "Super Pixel Bitmap"';
				c.fillStyle = col;
				c.textAlign = align;
				c.fillText(s, x, y);
			}
			function pane([id, focus, start, label, starter, editor, turns, delivery], k) {
				const l = levels[id];
				const layout = starter ? l.start : { ...l.start, ...design[id] };
				if (delivery) layout.delivery = delivery;
				if (turns) layout.turns = turns;
				if (editor != null) layout.paths = { ...layout.paths, editor };
				const yard = new Yard(l, layout);
				const selected = turns ? 1 : editor == null ? -1 : yard.trays.findIndex((t) => t.order.editor);

				const can = document.createElement('canvas');
				const render = scene(can, B, art, yard);
				const cx = focus === 'gate' ? B.gate : focus === 'dock' ? B.dock : B.store;
				const cy =
					focus === 'gate'
						? B.mid - (l.interval ? 52 : 38)
						: focus === 'dock'
							? B.mid - 89
							: B.rows[Number(focus === 'B')] - (focus === 'B' && design[id].pads[1] === 'edge' ? 39 : 52);
				const x = k * 480;
				return (dt) => {
					const ms = start + dt;
					yard.engine.advanceTo(ms);
					if (delivery && ms > 750) {
						const marks = yard.book.slips.map((s) => s.mark).join('');
						const expected = { Blank: '011', Buyer: '0', Purchase: '01' }[label];
						if (marks !== expected) throw new Error(label + ' expected ' + expected + ' got ' + marks);
					}
					render(false, selected);
					c.save();
					c.beginPath();
					c.rect(x + 1, 50, 478, 440);
					c.clip();
					if (focus === 'both') {
						for (const side of [0, 1]) {
							const y = 50 + 220 * side;
							c.save();
							c.beginPath();
							c.rect(x + 1, y, 478, 219);
							c.clip();
							c.drawImage(can, x + 240 - B.store, y + 161 - B.rows[side]);
							text(side ? 'B' : 'A', x + 130, y + 107, 16, side ? gold : mint);
							c.restore();
						}
					} else c.drawImage(can, x + 240 - 2 * cx, 270 - 2 * cy, B.w * 2, B.h * 2);
					text(label, x + 17, 76, 16, k ? mint : gold);
					text(Math.floor(ms) + ' ms', x + 462, 477, 12, steel, 'right');
					c.restore();
				};
			}
			window.shot = (shot, index) => {
				const [seconds, speed, title, note, left, right] = shot;
				const paintL = pane(left, 0),
					paintR = pane(right, 1);
				window.capture = (sec) => {
					c.fillStyle = '#0b1622';
					c.fillRect(0, 0, 960, 540);
					text('0' + (index + 1), 18, 34, 21, gold);
					text(title, 66, 34, 21, cream);
					text(speed ? speed + 'x' : 'Paused', 942, 33, 16, steel, 'right');
					paintL(sec * 85 * speed);
					paintR(sec * 85 * speed);
					let size = 16;
					while (size > 10) {
						c.font = size + 'px "Super Pixel Bitmap"';
						if (c.measureText(note).width <= 922) break;
						size--;
					}
					text(note, 18, 520, size, cream);
					c.fillStyle = gold;
					c.fillRect(0, 537, Math.round((960 * sec) / seconds), 3);
					return out.toDataURL().split(',')[1];
				};
			};
		});
		for (const [index, shot] of (receipts
			? receiptShots
			: dispatch
				? dispatchShots
				: compare
					? editorShots
					: shots
		).entries()) {
			console.log(shot[2]);
			await page.evaluate(([s, i]) => window.shot(s, i), [shot, index]);
			for (let f = 0; f < shot[0] * fps; f++) {
				const data = await page.evaluate((sec) => window.capture(sec), f / fps);
				if (!ff.stdin.write(Buffer.from(data, 'base64'))) await once(ff.stdin, 'drain');
			}
		}
	} finally {
		ff.stdin.end();
		await page.close();
	}
	assert.equal((await result)[0], 0);
}
try {
	if (!process.argv.includes('--play-only')) await closeups();
	if (process.argv.includes('--play') || process.argv.includes('--play-only')) await gameplay();
} finally {
	await browser.close();
}
