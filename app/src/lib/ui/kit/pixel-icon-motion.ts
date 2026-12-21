import { iconFaces, iconInks, iconSize, isInk, type ColorGlyph, type Face, type Ink } from './pixel-icons';

// Every colour face has a short loop that plays while its control is hovered,
// focused or selected. The first frame of a loop is the resting face, so the
// icon returns to it without a jump when the pointer leaves.

type Box = readonly [x0: number, y0: number, x1: number, y1: number];
type Swap = Partial<Record<Ink, Ink | '.'>>;
type Dot = readonly [x: number, y: number, ink: Ink | '.'];
const whole: Box = [0, 0, iconSize - 1, iconSize - 1];

function inside(box: Box, x: number, y: number) {
	return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
}

function redraw(face: Face, pixel: (x: number, y: number, ink: string) => string): Face {
	return face.map((row, y) => {
		let next = '';
		for (let x = 0; x < row.length; x++) next += pixel(x, y, row[x]);
		return next;
	});
}

/** Move the pixels in a box. Whatever they uncover is left clear. */
function shift(face: Face, dx: number, dy: number, box: Box = whole): Face {
	return redraw(face, (x, y, ink) => {
		const fromX = x - dx;
		const fromY = y - dy;
		if (inside(box, fromX, fromY)) return face[fromY][fromX];
		return inside(box, x, y) ? '.' : ink;
	});
}

function recolor(face: Face, swap: Swap, box: Box = whole): Face {
	return redraw(face, (x, y, ink) => (isInk(ink) && inside(box, x, y) ? (swap[ink] ?? ink) : ink));
}

function dots(face: Face, ...marks: readonly Dot[]): Face {
	const drawn = new Map(marks.map(([x, y, ink]) => [y * iconSize + x, ink]));
	return redraw(face, (x, y, ink) => drawn.get(y * iconSize + x) ?? ink);
}

/** Lay a patch over the face. A space in the patch keeps what is underneath. */
function put(face: Face, left: number, top: number, patch: readonly string[]): Face {
	return redraw(face, (x, y, ink) => {
		const pixel = patch[y - top]?.[x - left];
		return pixel === undefined || pixel === ' ' ? ink : pixel;
	});
}

function span(x0: number, x1: number, y: number, ink: Ink | '.'): Dot[] {
	const run: Dot[] = [];
	for (let x = x0; x <= x1; x++) run.push([x, y, ink]);
	return run;
}

/** A quarter turn about one pixel. Exact on a pixel grid. */
function turn(face: Face, clockwise: boolean, cx: number, cy: number): Face {
	return redraw(face, (x, y) => {
		const fromX = clockwise ? cx + y - cy : cx - y + cy;
		const fromY = clockwise ? cy - x + cx : cy + x - cx;
		return face[fromY]?.[fromX] ?? '.';
	});
}

function spin(face: Face, clockwise: boolean, cx: number, cy: number): Face[] {
	const frames = [face];
	for (let quarter = 1; quarter < 4; quarter++) frames.push(turn(frames[quarter - 1], clockwise, cx, cy));
	return frames;
}

/** A slanted highlight crossing the named inks from left to right. */
function glint(face: Face, inks: readonly Ink[], light: Ink = 'w'): Face[] {
	const shiny = new Set<string>(inks);
	let low = Infinity;
	let high = -Infinity;
	face.forEach((row, y) => {
		for (let x = 0; x < row.length; x++) {
			if (!shiny.has(row[x])) continue;
			low = Math.min(low, x + y);
			high = Math.max(high, x + y);
		}
	});
	const frames = [face];
	for (let slant = low; slant <= high; slant += 3) {
		frames.push(redraw(face, (x, y, ink) => (shiny.has(ink) && x + y >= slant && x + y < slant + 2 ? light : ink)));
	}
	return frames;
}

function hold(frames: readonly Face[], beats: number): Face[] {
	return frames.flatMap(frame => Array.from({ length: beats }, () => frame));
}

const art = iconFaces;

function moonPhases(): Face[] {
	const frames: Face[] = [];
	for (let phase = 0; phase < 12; phase++) {
		frames.push(redraw(art.Scenarios, (x, _y, ink) =>
			(ink === 'w' || ink === 's') && (((x - 5 - phase) % 12) + 12) % 12 >= 7 ? 'D' : ink));
	}
	return frames;
}

function chart(tops: readonly [number, number, number], arrow: 'none' | 'half' | 'whole'): Face {
	const fills: readonly Ink[] = ['a', 'b', 'm'];
	return redraw(art.Campaign, (x, y, ink) => {
		if (ink === 'r') return arrow === 'whole' || (arrow === 'half' && x < 9) ? ink : '.';
		const column = Math.floor((x - 1) / 5);
		if (y < 6 || y > 13 || column < 0 || column > 2 || x - 1 - column * 5 > 3) return ink;
		const top = tops[column];
		if (y < top) return '.';
		const edge = x - 1 - column * 5;
		return y === top || edge === 0 || edge === 3 ? 'k' : fills[column];
	});
}

function menu(selected: number): Face {
	const lines = new Map([[3, 9], [6, 10], [9, 11], [11, 8]]);
	return redraw(art.Menu, (x, y, ink) => {
		if (x < 2 || x > 13 || y < 2 || y > 12) return ink;
		const chosen = Math.abs(y - selected) <= 1;
		const end = lines.get(y);
		const written = end !== undefined && x >= 3 && x <= end;
		if (chosen) return written ? 'w' : 'B';
		return written ? 'D' : 'w';
	});
}

function pane(x0: number, y0: number, x1: number, y1: number, title: number): Face {
	return redraw(art.Maximize, (x, y) => {
		if (x < x0 || x > x1 || y < y0 || y > y1) return '.';
		if (x === x0 || x === x1 || y === y0 || y === y1 || y === y0 + title + 1) return 'k';
		return y <= y0 + title ? 'B' : 'w';
	});
}

function hand(...marks: readonly Dot[]): Face {
	return dots(recolor(art.Timer, { R: 'w' }), ...marks);
}

function tick(across: boolean, from: number, to: number): Dot[] {
	const marks: Dot[] = [];
	for (let at = from; at <= to; at++) marks.push(across ? [at, 9, 'R'] : [8, at, 'R']);
	return marks;
}

function typed(lines: number): Face {
	const rows = [6, 8, 10, 12];
	return redraw(art.FileText, (_x, y, ink) => (ink === 'D' && rows.indexOf(y) >= lines ? 'w' : ink));
}

function checked(upTo: number): Face {
	return redraw(art.ShieldCheck, (x, _y, ink) => (ink === 'w' && x > upTo ? (x <= 8 ? 'b' : 'B') : ink));
}

function paperFeed(): Face[] {
	const frames: Face[] = [];
	for (let fed = 0; fed < 10; fed += 2) {
		frames.push(redraw(art.Receipt, (x, y, ink) =>
			x >= 3 && x <= 12 && y >= 3 && y <= 12 ? art.Receipt[3 + ((y - 3 + fed) % 10)][x] : ink));
	}
	return frames;
}

const leftUser: Box = [0, 0, 8, 13];
const rightUser: Box = [9, 0, 15, 13];
const layerTurn: Swap = { a: 'm', m: 'b', b: 'a' };
const lifted = put(shift(art.Boxes, 0, -1, [4, 1, 11, 6]), 4, 6, ['kkkkkkkk']);
const smallPlus = redraw(art.ZoomIn, (x, y, ink) =>
	ink === 'w' && (x < 5 || x > 8 || y < 5 || y > 8) ? 'b' : ink);
const drawnBack = shift(art.LogOut, -1, 0, [10, 4, 15, 11]);
const band = (y0: number, y1: number) => recolor(art.Database, { b: 'c', B: 'b', w: 'c' }, [0, y0, 15, y1]);
const pulse = (y: number) => dots(art.Cable, [7, y, 'b'], [8, y, 'w']);

const loops: Record<ColorGlyph, readonly Face[]> = {
	Scenarios: moonPhases(),
	Campaign: [
		art.Campaign,
		art.Campaign,
		chart([12, 12, 12], 'none'),
		chart([10, 12, 12], 'none'),
		chart([10, 8, 12], 'none'),
		chart([10, 8, 6], 'none'),
		chart([10, 8, 6], 'half'),
	],
	Gallery: hold([
		art.Gallery,
		dots(art.Gallery, [5, 5, 'w']),
		dots(art.Gallery, [5, 5, 'w'], [11, 4, 'B'], [12, 4, 'B'], [10, 5, 'B'], [13, 5, 'B'], [11, 6, 'B'], [12, 6, 'B'], [7, 7, 'w']),
		dots(art.Gallery, [11, 4, 'B'], [12, 4, 'B'], [10, 5, 'B'], [13, 5, 'B'], [11, 6, 'B'], [12, 6, 'B'], [7, 7, 'w']),
	], 2),
	Menu: hold([art.Menu, menu(9), menu(3)], 3),
	Play: [art.Play, shift(art.Play, 1, 0), art.Play, shift(art.Play, -1, 0)],
	Pause: [art.Pause, shift(art.Pause, 0, -1, [2, 2, 6, 13]), art.Pause, shift(art.Pause, 0, -1, [9, 2, 13, 13])],
	StepForward: [
		art.StepForward,
		shift(art.StepForward, -1, 0, [0, 0, 10, 15]),
		art.StepForward,
		recolor(art.StepForward, { w: 'y', s: 'a' }, [11, 0, 15, 15]),
	],
	FastForward: hold([
		art.FastForward,
		recolor(art.FastForward, { a: 'y', o: 'a' }, [0, 0, 7, 15]),
		recolor(art.FastForward, { a: 'y', o: 'a' }, [9, 0, 15, 15]),
	], 2),
	Undo: hold([art.Undo, shift(art.Undo, 1, 0)], 2),
	RotateCcw: hold(spin(art.RotateCcw, false, 8, 8), 2),
	Replay: hold(spin(art.Replay, true, 7, 8), 2),
	Receipt: paperFeed(),
	Users: [art.Users, shift(art.Users, 0, -1, leftUser), art.Users, shift(art.Users, 0, -1, rightUser)],
	Layers3: hold([art.Layers3, recolor(art.Layers3, layerTurn), recolor(recolor(art.Layers3, layerTurn), layerTurn)], 2),
	Boxes: hold([art.Boxes, lifted], 2),
	Search: glint(art.Search, ['b', 'B']),
	ZoomIn: hold([art.ZoomIn, smallPlus], 2),
	Crosshair: hold([art.Crosshair, recolor(art.Crosshair, { r: 'w', w: 'r' })], 2),
	BookOpen: [
		art.BookOpen,
		art.BookOpen,
		put(art.BookOpen, 8, 1, ['.kk.', 'kwwk', 'kwwk']),
		put(art.BookOpen, 7, 0, ['kk', 'kk', 'kk']),
		put(art.BookOpen, 4, 1, ['.kk.', 'kwwk', 'kwwk']),
	],
	LogOut: hold([art.LogOut, drawnBack], 2),
	Music: [art.Music, shift(art.Music, 0, -1), art.Music, shift(art.Music, 0, 1)],
	Speaker: hold([
		art.Speaker,
		recolor(art.Speaker, { b: '.' }),
		recolor(art.Speaker, { b: '.' }, [12, 0, 15, 15]),
	], 2),
	Maximize: hold([art.Maximize, pane(4, 5, 11, 11, 1), pane(2, 3, 13, 13, 2)], 2),
	Minimize: hold([art.Minimize, recolor(art.Minimize, { B: 'b' })], 3),
	Timer: hold([
		art.Timer,
		hand(...tick(false, 9, 12)),
		hand(...tick(true, 5, 8)),
		hand(...tick(false, 5, 9)),
	], 2),
	Coins: glint(art.Coins, ['y', 'a', 'o']),
	Cpu: hold([art.Cpu, recolor(art.Cpu, { m: 'y' }), recolor(art.Cpu, { m: 'a', s: 'w' }), recolor(art.Cpu, { m: 'y' })], 2),
	Database: [art.Database, band(1, 4), band(5, 7), band(8, 10), band(11, 14)],
	Server: hold([
		art.Server,
		dots(art.Server, [4, 3, 'y'], [2, 8, 'G'], ...span(8, 9, 3, 'm')),
		dots(art.Server, [2, 3, 'G'], [4, 8, 'R'], ...span(10, 12, 8, 'm')),
		dots(art.Server, [4, 3, 'o'], ...span(8, 12, 3, 'm'), ...span(8, 9, 8, 'm')),
	], 2),
	Tag: glint(art.Tag, ['y', 'a', 'o']),
	Trash2: hold([art.Trash2, shift(art.Trash2, 0, -1, [2, 1, 13, 3]), shift(shift(art.Trash2, 0, -1, [2, 1, 13, 3]), 1, 0, [2, 0, 14, 2])], 2),
	Blocked: hold([art.Blocked, recolor(art.Blocked, { w: 'y', R: 'r', r: 'y' })], 3),
	Pin: hold([art.Pin, shift(art.Pin, 0, 1)], 2),
	FileText: hold([art.FileText, typed(0), typed(1), typed(2), typed(3)], 2),
	Move: [art.Move, recolor(art.Move, { y: 'w', a: 'y', o: 'a' })],
	Cable: [art.Cable, pulse(1), pulse(2), pulse(3), pulse(4), recolor(art.Cable, { a: 'w', y: 'w' })],
	Wallet: glint(art.Wallet, ['y', 'a', 'o']),
	ShieldCheck: hold([art.ShieldCheck, checked(0), checked(5), checked(8)], 2),
	Pencil: hold([
		art.Pencil,
		dots(art.Pencil, ...span(3, 5, 15, 'D')),
		dots(art.Pencil, ...span(3, 8, 15, 'D')),
		dots(art.Pencil, ...span(3, 11, 15, 'D')),
	], 2),
};

interface IconLayer {
	readonly fill: string;
	readonly d: string;
}
interface IconStrip {
	readonly frames: number;
	readonly layers: readonly IconLayer[];
}

// Frames sit side by side. One path per ink covers the whole strip, with each
// horizontal run drawn as a single rectangle.
function strip(frames: readonly Face[]): IconStrip {
	const paths = new Map<Ink, string>();
	frames.forEach((face, frame) => {
		face.forEach((row, y) => {
			for (let x = 0; x < row.length; ) {
				const pixel = row[x];
				let end = x + 1;
				while (end < row.length && row[end] === pixel) end++;
				if (isInk(pixel)) {
					const run = end - x;
					paths.set(pixel, (paths.get(pixel) ?? '') + 'M' + (frame * iconSize + x) + ' ' + y + 'h' + run + 'v1h-' + run + 'z');
				}
				x = end;
			}
		});
	});
	return { frames: frames.length, layers: [...paths].map(([ink, d]) => ({ fill: iconInks[ink], d })) };
}

export const iconStrips = Object.fromEntries(
	Object.entries(loops).map(([name, frames]) => [name, strip(frames)]),
) as Record<ColorGlyph, IconStrip>;
