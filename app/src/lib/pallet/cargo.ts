// All mounts are bottom-centred, in the floor's native art pixels. Draw into
// one small atlas on first use so a busy rack only needs texture copies.
type Pen = CanvasRenderingContext2D;
type Parcel = { key: number; version: number };

const ink = '#101823';
const steel = '#536774';
const silver = '#95a7ab';
const glint = '#d8dccc';
const light = ['#75f9df', '#ffb85d', '#dfc3ff'];
const tape = ['#20998d', '#ce6730', '#8366bc'];
const marks = [
	['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
	['..###..', '.#####.', '#######', '#######', '#######', '.#####.', '..###..'],
	['...#...', '...#...', '..###..', '..###..', '.#####.', '.#####.', '#######'],
];

function paint(c: Pen, color: string, x: number, y: number, w = 1, h = 1) {
	c.fillStyle = color;
	c.fillRect(x, y, w, h);
}

function mark(c: Pen, x: number, y: number, k: number) {
	for (const [j, row] of marks[k].entries()) {
		const edge = row.indexOf('#');
		paint(c, light[k], x + edge - 3, y + j - 3, 7 - 2 * edge);
	}
}

function ticket(c: Pen, k: number) {
	paint(c, ink, -5, -13, 10, 13);
	paint(c, ink, -6, -12, 12, 11);
	paint(c, silver, -5, -12, 10, 11);
	paint(c, glint, -4, -12, 8);
	paint(c, '#172530', -4, -11, 8, 9);
	mark(c, 0, -7, k);
}

function carton(c: Pen, k: number, revised: boolean) {
	// Warm kraft on the lit face, scored timber on the shadow side. Register
	// the tape to the same isometric steps on the lid and the right wall.
	for (let x = -11; x <= 11; x++) {
		const edge = Math.floor(Math.abs(x) / 2);
		const top = -23 + edge;
		const corner = -12 - edge;
		const side = x > 0 ? '#865036' : '#cf8851';
		paint(c, ink, x, top, 1, 23 - edge * 2);
		if (Math.abs(x) === 11) continue;
		paint(c, '#e9b579', x, top + 1, 1, corner - top);
		paint(c, side, x, corner, 1, 11);
		paint(c, x > 0 ? '#59342d' : '#875033', x, corner + 9, 1, 2);
		paint(c, x > 0 ? '#bd7749' : '#f6c487', x, corner + 1);
		paint(c, '#ffe4a0', x, corner - 1);
		paint(c, '#a76141', x, corner + 6);
		if ((x + 11) % 4 === 1) paint(c, x > 0 ? '#63382f' : '#b36b41', x, corner + 2, 1, 7);
		const stripe = -17 + Math.floor(x / 2);
		for (let y = stripe - 2; y <= stripe; y++) {
			if (y > top && y < corner) paint(c, y === stripe - 2 ? light[k] : tape[k], x, y);
		}
		if (x >= 4 && x <= 6) paint(c, x === 4 ? light[k] : tape[k], x, corner, 1, 10);
	}
	paint(c, '#fee4ac', -9, -14, 10, 10);
	paint(c, ink, -8, -13, 9, 9);
	mark(c, -4, -9, k);
	if (revised) {
		// Twin white bands on a red tamper seal also distinguish the revision
		// when two goods share the same hue or the floor is viewed in mono.
		paint(c, ink, 2, -23, 9, 9);
		paint(c, '#fb5053', 3, -22, 7, 7);
		paint(c, '#fff7cf', 4, -21, 2, 5);
		paint(c, '#fff7cf', 7, -21, 2, 5);
	}
}

function pallet(c: Pen, k: number, write: boolean) {
	for (let j = 0; j < 11; j++) {
		const inset = Math.abs(j - 5);
		const w = 38 - inset * 2;
		paint(c, ink, -19 + inset, -15 + j, w, 5);
		paint(c, j > 5 ? steel : silver, -18 + inset, -15 + j, w - 2, 4);
		if (j > 0 && j < 10) paint(c, glint, -19 + inset, -15 + j, w);
		if (j >= 2 && j <= 8) paint(c, j <= 3 ? '#23303d' : '#3c505d', -16 + inset, -15 + j, w - 6);
	}
	for (let x = -8; x <= 10; x += 4) paint(c, '#75858b', x, -11, 2, 4);
	paint(c, steel, -13, -5, 26, 3);
	paint(c, glint, -13, -5, 26);
	paint(c, ink, -11, -3, 6, 3);
	paint(c, ink, 5, -3, 6, 3);
	paint(c, write ? '#ff8a55' : '#9edaf2', -4, -4, 8, 3);
	c.translate(-13, -4);
	ticket(c, k);
	c.translate(13, 4);
}

function rack(c: Pen) {
	paint(c, ink, -52, -42, 104, 40);
	paint(c, steel, -51, -41, 102, 38);
	paint(c, '#18262e', -49, -39, 98, 33);
	for (const x of [-31, 0, 31]) {
		paint(c, '#293b46', x - 14, -35, 29, 25);
		for (let y = -31; y <= -13; y += 4) paint(c, '#1a2a34', x - 14, y, 29);
		paint(c, steel, x - 14, -10, 29, 4);
		paint(c, silver, x - 13, -8, 27);
		for (const dx of [-16, 15]) {
			paint(c, steel, x + dx, -36, 2, 29);
			paint(c, silver, x + dx, -36, 1, 29);
		}
	}
	paint(c, ink, -51, -7, 102, 5);
	paint(c, silver, -51, -7, 102);
	paint(c, steel, -51, -6, 102, 3);
	for (const x of [-49, -17, 14, 46]) {
		paint(c, ink, x - 1, -3, 6, 3);
		paint(c, silver, x, -6, 4, 3);
		paint(c, glint, x + 1, -5);
	}
	paint(c, glint, -50, -41, 100);
	paint(c, ink, -50, -38, 100);
	for (const x of [-45, 36]) paint(c, '#e8af56', x, -40, 9, 2);
}

let sheet: HTMLCanvasElement | undefined;
function atlas() {
	if (sheet) return sheet;
	sheet = document.createElement('canvas');
	sheet.width = 240;
	sheet.height = 96;
	const c = sheet.getContext('2d')!;
	for (let index = 0; index < 6; index++) {
		const k = index % 3;
		c.setTransform(1, 0, 0, 1, index * 40 + 20, 24);
		carton(c, k, index >= 3);
		c.setTransform(1, 0, 0, 1, index * 40 + 20, 44);
		pallet(c, k, index >= 3);
		if (index < 3) {
			c.setTransform(1, 0, 0, 1, index * 40 + 20, 60);
			ticket(c, k);
		}
	}
	c.setTransform(1, 0, 0, 1, 180, 96);
	rack(c);
	return sheet;
}

export function badge(c: Pen, x: number, y: number, key: number) {
	c.drawImage(atlas(), key * 40 + 14, 47, 12, 13, x - 6, y - 13, 12, 13);
}

export function box(c: Pen, x: number, y: number, key: number, version: number) {
	const index = key + (version >= 2 ? 3 : 0);
	c.drawImage(atlas(), index * 40 + 9, 1, 23, 23, x - 11, y - 23, 23, 23);
}

export function tray(c: Pen, x: number, y: number, key: number, version: number, loaded: boolean, write: boolean) {
	const index = key + (write ? 3 : 0);
	c.drawImage(atlas(), index * 40 + 1, 27, 38, 17, x - 19, y - 17, 38, 17);
	if (loaded) box(c, x + 2, y - 5, key, version);
}

export function shelf(c: Pen, x: number, y: number, items: readonly Parcel[]) {
	c.drawImage(atlas(), 128, 54, 104, 42, x - 52, y - 42, 104, 42);
	for (let i = 0; i < items.length && i < 3; i++) {
		const item = items[i];
		box(c, x + (i - 1) * 31, y - 8, item.key, item.version);
	}
}
