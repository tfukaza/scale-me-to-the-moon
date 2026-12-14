// Start the study app on port 5197. "node record-yard.mjs" renders the
// close-ups. "--play" also captures the interactive page at normal speed.
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = resolve(import.meta.dirname, '../../../docs/game/recordings');
mkdirSync(dir, { recursive: true });
const url = (process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-yard';
const browser = await chromium.launch();
const fps = 30;
const encode = [
	'-an',
	'-c:v',
	'libx264',
	'-preset',
	'fast',
	'-crf',
	'15',
	'-pix_fmt',
	'yuv420p',
	'-movflags',
	'+faststart',
];
const actions = [
	['Build on pad A', 'PostgreSQL', 'Read ↘ B'],
	['Build on pad B', 'PostgreSQL', 'Save ● ↗ A', 'Read ● ↗ A'],
	['Build on pad B', 'Read replica', '+ Link', 'Copy', 'Read ↗ A'],
	['Build on pad B', 'CDN cache', '+ Link', 'Purge', 'Read ↗ A'],
	['Turn 1 Regular', 'Turn 2 Regular'],
	['Build on pad B', 'CDN cache', '+ Link', 'Copy', 'Read ◆ ↗ A'],
];
async function gameplay() {
	const tmp = mkdtempSync(resolve(tmpdir(), 'study-play-'));
	const size = { width: 1120, height: 840 };
	const page = await browser.newPage({ viewport: size, recordVideo: { dir: tmp, size } });
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	const video = page.video();
	const button = (name) => page.getByRole('button', { name, exact: true }).first();
	async function run(pass) {
		await page.mouse.move(16, 24);
		await button('▶ Run').click();
		await page.mouse.move(16, 24);
		await button('Replay').waitFor({ timeout: 35000 });
		const result = await page.locator('.notice').innerText();
		assert.equal(result.startsWith('✓'), pass, result);
		console.log(result);
		await page.waitForTimeout(1150);
	}
	try {
		await page.goto(url + '?level=1', { waitUntil: 'networkidle' });
		for (let i = 0; i < actions.length; i++) {
			if (i) await page.locator('nav button').nth(i).click();
			await page.waitForTimeout(550);
			if (i === 1) await run(false);
			for (const name of actions[i]) {
				await button(name).click();
				await page.waitForTimeout(380);
			}
			await run(true);
		}
		assert.deepEqual(errors, []);
		await page.close();
		execFileSync('ffmpeg', [
			'-loglevel',
			'error',
			'-y',
			'-i',
			await video.path(),
			'-ss',
			'0.60',
			...encode,
			'-crf',
			'21',
			resolve(dir, 'playthrough.mp4'),
		]);
	} finally {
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
async function closeups() {
	const compare = process.argv.includes('--editor');
	const page = await browser.newPage();
	await page.goto(url, { waitUntil: 'networkidle' });
	const name = resolve(dir, compare ? 'editor.mp4' : 'machines.mp4');
	const ff = spawn(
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
			'-vf',
			'scale=1920:1080:flags=neighbor',
			...encode,
			name,
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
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
			function pane([id, focus, start, label, starter, editor], k) {
				const l = levels[id];
				const layout = starter ? l.start : { ...l.start, ...design[id] };
				if (editor !== undefined) layout.paths = { ...layout.paths, editor };
				const yard = new Yard(l, layout);
				const selected = editor === undefined ? -1 : yard.trays.findIndex((t) => t.order.editor);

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
		for (const [index, shot] of (compare ? editorShots : shots).entries()) {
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
