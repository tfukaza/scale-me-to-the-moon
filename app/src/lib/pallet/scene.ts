import { moduleArt, paintService, serviceArt } from './works/service-grid';
import { intakeShutterArt } from './works/grid-floor';
import { sqliteMountArt } from './sqlite-mount';
import { kitCargoArt, prepareKitCargo } from './kit-cargo';
import { statusArt } from './status-art';
import { machineColumn } from '../factory/machine-cycle';
import { receiptArt } from './receipt-art';
import { wheelArt } from './wheel';
import { vaultArt } from './vault';
import { sorterArt } from './sorter';
import { edgeArt } from './edge';
import { prepareCargo, cargoArt } from './cargo';
import type { CrateFinish } from '../factory/lunar-crates';
import { conveyorPainter } from '../factory/floor-conveyor';
import { queueCarton } from './queue-carton';
import { paintSheet, paintCell } from '../factory/yard-paint';
import { deckShadowSheet, deckVariant, stampCompactShadow, stampShadow } from '../factory/deck-sprites';
import { ethernetArt } from '../factory/ethernet-jack';
import type { Foundation } from '$lib/render/workshop-camera';
type Pen = CanvasRenderingContext2D;
const round = Math.round;
// The exposed plinth and its pointer surface share a contact at the feet.
export const foundationPlate = [0, 0, 160, 160, -80, -110] as const;
const images = ['client', 'stack/rabbitmq', 'stack/celery'];
export async function assets(crateFinish?: CrateFinish) {
	const all: Record<string, HTMLImageElement> = {};
	await Promise.all(
		[
			...ethernetArt,
			paintSheet,
			deckShadowSheet,
			cargoArt,
			kitCargoArt,
			sqliteMountArt,
			vaultArt,
			edgeArt,
			wheelArt,
			receiptArt,
			statusArt,
			sorterArt,
			...serviceArt,
			'/machines/pallet-frames.png',
			...images.map(
				(k) => '/machines/' + (k === 'client' ? 'motion/client' : k.replace('stack/', 'stack/motion/')) + '.png',
			),
			'/machines/foundation.png',
			'/machines/deck-repeat.png',
			'/lunar/rabbit-rim.png',
			'/machines/sorter.png',
		].map(async (path) => {
			const img = new Image();
			img.src = path;
			await img.decode();
			all[path] = img;
			all[path.split('/').at(-1)!.split('.')[0]] = img;
		}),
	);
	prepareCargo(all[cargoArt]);
	prepareKitCargo(all[kitCargoArt]);
	return { all, conveyor: await conveyorPainter(all['rabbit-rim'], 'Dither', crateFinish === 'steel' ? queueCarton : undefined) };
}
export interface Board {
	w: number;
	h: number;
	dock: number;
	gate: number;
	store: number;
	link: number;
	mid: number;
	rows: [number, number];
	compact: boolean;
}
export function board(w: number, h: number, single = false): Board {
	const compact = w < 660;
	// With no expansion pad the press and crane can share the middle of
	// the deck. Leave a stagger on narrow floors to expose both sockets.
	if (single) {
		const mid = round(h * (compact ? 0.65 : 0.62));
		return {
			w,
			h,
			compact,
			mid,
			dock: compact ? 67 : round(w * 0.15),
			gate: round(w * (compact ? 0.48 : 0.45)),
			store: round(w * (compact ? 0.75 : 0.8)),
			rows: [compact ? Math.max(176, mid - 116) : mid - 60, mid + 40],
			link: round(w * 0.91),
		};
	}
	return {
		w,
		h,
		dock: compact ? 67 : round(w * 0.126),
		gate: round(w * (compact ? 0.49 : 0.365)),
		store: round(w * (compact ? 0.735 : 0.692)),
		link: round(w * (compact ? 0.91 : 0.894)),
		mid: round(h / 2),
		rows: [Math.max(compact ? 173 : 143, round(h / 2) - round(h * 0.236)), round(h / 2) + round(h * 0.236)],
		compact,
	};
}

export type YardArt = Awaited<ReturnType<typeof assets>>;

// Four tiles across. Move the tips of the baked shadow out by (24, 14)
// in native pixels while preserving the texture on the existing
// dither grid. Meet halfway along the diagonals without stacking alpha.
// The four-tile plate covers the 80×28 opening between these strips.
function platformShadow(a: Pen, sheet: HTMLImageElement, x: number, y: number) {
	a.drawImage(sheet, 0, 0, 80, 128, x - 120, y - 76, 80, 128);
	a.drawImage(sheet, 112, 0, 80, 128, x + 40, y - 76, 80, 128);
	a.drawImage(sheet, 56, 0, 80, 76, x - 40, y - 90, 80, 76);
	a.drawImage(sheet, 56, 76, 80, 52, x - 40, y + 14, 80, 52);
}

export function deck(canvas: HTMLCanvasElement, b: Board, { all }: YardArt) {
	const { w, h, compact } = b;
	const c = canvas.getContext('2d')!;
	canvas.width = w;
	canvas.height = h;
	c.imageSmoothingEnabled = false;
	const ground = document.createElement('canvas');
	ground.width = w;
	ground.height = h;
	const a = ground.getContext('2d')!;
	a.imageSmoothingEnabled = false;
	a.fillStyle = '#0b1825';
	a.fillRect(0, 0, w, h);
	for (let i = 0; i < 170; i++) {
		a.fillStyle = i % 4 ? '#486180' : '#a9c7cd';
		a.fillRect((i * 191) % w, (i * i * 73) % h, i % 6 ? 1 : 2, 1);
	}
	const cut = compact ? 18 : 74;
	for (let y = 0; y < h; y++) {
		const margin = Math.max(0, cut - 2 * Math.min(y, h - y));
		a.fillStyle = '#213543';
		a.fillRect(margin, y, w - 2 * margin, 1);
	}
	a.fillStyle = a.createPattern(all['deck-repeat'], 'repeat')!;
	a.beginPath();
	a.moveTo(cut, 5);
	a.lineTo(w - cut, 5);
	a.lineTo(w - 5, cut / 2 + 5);
	a.lineTo(w - 5, h - cut / 2 - 7);
	a.lineTo(w - cut, h - 7);
	a.lineTo(cut, h - 7);
	a.lineTo(5, h - cut / 2 - 7);
	a.lineTo(5, cut / 2 + 5);
	a.closePath();
	a.fill();
	// Cool peripheral falloff and a restrained pool of work light on the steel.
	const shade = a.createRadialGradient(w / 2, h * 0.48, 0, w / 2, h * 0.48, Math.max(w, h) * 0.63);
	shade.addColorStop(0, '#14263b38');
	shade.addColorStop(0.56, '#0c192b7b');
	shade.addColorStop(1, '#081224de');
	a.fillStyle = shade;
	a.fill();
	function frame(ctx: Pen, index: number, x: number, y: number) {
		ctx.drawImage(all['pallet-frames'], index * 160, 0, 160, 224, x - 80, y - 178, 160, 224);
	}
	const pad = (x: number, y: number, empty = false, platform = false, overhang = false, task = false,
		footprint?: Pick<Foundation, 'tiles' | 'depth'>) => {
		// This plate has its own wall and feet. Its bottom projects two
		// pixels below the 3×3 mount datum. The cables are laid afterward.
		if (task) {
			stampCompactShadow(a, all[deckShadowSheet], x, y);
			return;
		}
		if (platform) return platformShadow(a, all[deckShadowSheet], x, y + 2);
		// The crane cantilevers beyond the deck. A painted allocation
		// there would float in space and cross the suspended fiber pair.
		const width = overhang ? 0 : footprint?.tiles ?? (compact ? 4 : 5);
		const depth = footprint?.depth ?? width;
		a.globalAlpha = empty ? 0.93 : 0.58;
		for (let i = 0; i < width; i++)
			for (let j = 0; j < depth; j++) {
				const edges = Number(!j) + 2 * Number(i === width - 1) + 4 * Number(j === depth - 1) + 8 * Number(!i);
				if (!edges) continue;
				const cell = paintCell(edges, deckVariant(i, j), empty ? 'owned' : 'allocation');
				a.drawImage(
					all[paintSheet],
					cell.x,
					cell.y,
					48,
					28,
					x + 24 * (i - j - (width - depth) / 2) - 24,
					y + 14 * (i + j - (width + depth) / 2),
					48,
					28,
				);
			}
		a.globalAlpha = 1;

		stampShadow(a, all[deckShadowSheet], x, y);
		const [sx, sy, w, h, dx, dy] = foundationPlate;
		a.drawImage(all.foundation, sx, sy, w, h, x + dx, y + dy, w, h);
		stampShadow(a, all[deckShadowSheet], x, y, true);
	};
	function machine(name: string, x: number, y: number, work: boolean, screenMs: number, hot = false) {
		if (!name) return;
		const frame = machineColumn(screenMs, work);
		c.drawImage(all[name], frame * 136, (hot ? 2 : work ? 1 : 0) * 132, 136, 132, x - 68, y - 116, 136, 132);
	}
	function service(x: number, y: number, progress = -1) {
		paintService(c, { atlas: all[moduleArt], shutters: all[intakeShutterArt] }, x, y, progress);
	}
	return { c, a, ground, frame, pad, machine, service };
}
