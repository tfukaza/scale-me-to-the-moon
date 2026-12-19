import { gridCargo, gridLoad } from './works/grid-cargo';
import { labels } from './works/grid-cargo.json';
import { kitCargoArt, kitBox, prepareKitCargo } from './kit-cargo';
// This register is consumed only by the review bench. The floor owns the
// painters and generated atlas rectangles. No second set of color tables.
import { box, cargoArt, fitting, packet, prepareCargo, stamp, tray } from './cargo';
import { cargoFinishes } from './cargo-colors';
import { queueCarton } from './queue-carton';
import { receiptArt } from './receipt-art';
import { statusArt } from './status-art';
import { jobs, paper } from './receipts.json';
import status from './status.json';
import { partArt, jointArt, returnArt } from './works/returns';
import { film, frames as parts, names, ghosts } from './works/parts.json';
import { stampPart } from './works/loose-part';
import { coupled, tags, bands } from './works/joints.json';
import { cones, engines, modelArt, prepareModels, rockets } from './works/model-art';
import { links } from './works/models.json';
import { stampKey } from './works/record-key';
import { frames as returns } from './works/returns.json';
import { localArt } from './works/local-machine';
import { icons, brake } from './works/local-machine.json';
import { logArt } from './works/log-floor';
import logPaper from './works/log-paper.json';

export const cargoSources = {
	grid: { url: gridCargo, bake: 'bake-grid-cargo.mjs' },
	kits: { url: kitCargoArt, bake: 'bake-kit-cargo.mjs' },
	yard: { url: cargoArt, bake: 'bake-pallet.mjs' },
	parts: { url: partArt, bake: 'bake-parts.mjs' },
	joints: { url: jointArt, bake: 'bake-joints.mjs' },
	models: { url: modelArt, bake: 'bake-models.mjs' },
	receipts: { url: receiptArt, bake: 'bake-receipts.mjs' },
	status: { url: statusArt, bake: 'bake-status.mjs' },
	returns: { url: returnArt, bake: 'bake-return.mjs' },
	local: { url: localArt, bake: 'bake-local.mjs' },
	log: { url: logArt, bake: 'bake-log.mjs' },
};
type Sheet = keyof typeof cargoSources;
export type CargoSheets = Record<Sheet, HTMLImageElement>;
export const shelves = ['Packages', 'Records', 'Parts', 'Hardware'] as const;

type Pen = CanvasRenderingContext2D;
type Frame = readonly number[];
export interface Sample {
	readonly name: string;
	readonly poses: number;
	paint(c: Pen, sheet: HTMLImageElement, x: number, y: number, pose: number): void;
}
export interface CargoFamily {
	readonly name: string;
	readonly shelf: (typeof shelves)[number];
	readonly source: Sheet;
	readonly change: 'Key mask' | 'Assembly' | 'State' | 'Hardware' | 'Shape' | 'Finish';
	readonly note: string;
	readonly samples: readonly Sample[];
}

function painted(name: string, draw: (c: Pen, x: number, y: number) => void): Sample {
	return { name, poses: 1, paint: (c, _, x, y) => draw(c, x, y) };
}

// Use the same registration for every pose of one item. A loose machine
// fitting keeps its size but needs a local origin outside its full housing.
function frames(name: string, cells: readonly Frame[], loose = false): Sample {
	const [, , w, h, dx, dy] = cells[0];
	return {
		name, poses: cells.length,
		paint(c, sheet, x, y, pose) {
			const u = loose ? x - Math.floor(w / 2) - dx : x;
			const v = loose ? y - h - dy : y;
			stamp(c, sheet, u, v + 16, cells[pose]);
		},
	};
}

const colors = cargoFinishes.map(f => f.color);
const seals = cargoFinishes.map(f => f.shape);
const enginesByName = ['Single', 'Twin', 'Triple'];
const conesByName = ['Orange', 'Blue'];
const connections = ['Blue diamond', 'Gold circle'];
const tools: Record<keyof typeof icons, string> = { ffmpeg: 'FFmpeg', blender: 'Blender', celery: 'Celery', sqlite: 'SQLite' };

export const cargoIndex: readonly CargoFamily[] = [
	{
		name: 'Roof pallets', shelf: 'Packages', source: 'grid', change: 'Shape',
		note: 'The same half-tile pallet rides the lifts and belts. A wide binder carries a feed page and one upright proof carries a headline edition.',
		samples: labels.map((name, frame) => ({
			name, poses: 1, paint: (c, sheet, x, y) => gridLoad(c, sheet, frame, x, y - 7),
		})),
	},
	{
		name: 'Kit carriers', shelf: 'Records', source: 'kits', change: 'Shape',
		note: 'The cradle exposes the interchangeable part in a kit. A raised catch marks an update. A clone leaves the original in its pocket.',
		samples: names.flatMap((name, part) => [1, 2].map(v =>
			painted(name + (v === 1 ? ' · v1' : ' · v2+'), (c, x, y) => kitBox(c, x, y, part, part, v)))),
	},
	{
		name: 'Record cartons', shelf: 'Packages', source: 'yard', change: 'Key mask',
		note: 'The key selects tape and a punched seal. Every third key repeats the finish. A raised tab marks revision 2 and later.',
		samples: [1, 2].flatMap(v => colors.map((color, key) =>
			painted(color + (v === 1 ? ' · v1' : ' · v2+'), (c, x, y) => box(c, x, y, key, v)))),
	},
	{
		name: 'Pallets', shelf: 'Packages', source: 'yard', change: 'Assembly',
		note: 'A read starts empty. A hit adds a copy of the carton. A write arrives loaded and leaves the carton in storage.',
		samples: [false, true].flatMap(write => [
			painted(write ? 'Write in' : 'Read in', (c, x, y) => tray(c, x, y, 0, 1, write, write)),
			painted(write ? 'Unloaded' : 'Hit', (c, x, y) => tray(c, x, y, 0, 1, !write, write)),
			painted(write ? 'Update in' : 'Revised hit', (c, x, y) => tray(c, x, y, 0, 2, true, write)),
		]),
	},
	{
		name: 'Encoded media', shelf: 'Packages', source: 'yard', change: 'Assembly',
		note: 'A film strip marks an encoded output. Forwarding, waiting and copying leave the lid alone.',
		samples: colors.flatMap((color, key) => [false, true].map(encoded =>
			painted(color + (encoded ? ' · encoded' : ' · input'), (c, x, y) => box(c, x, y, key, 1, encoded)))),
	},
	{
		name: 'Rendered film', shelf: 'Packages', source: 'parts', change: 'Shape',
		note: 'One frame rises for each finished render. The original order still holds all the source parts.',
		samples: [frames('Launch film', film)],
	},
	{
		name: 'Pallet seals', shelf: 'Packages', source: 'yard', change: 'Key mask',
		note: 'Match the punched seal to the carton. The side lamp shows the operation independently of the key.',
		samples: [false, true].flatMap(write => seals.map((seal, key) =>
			painted(seal + (write ? ' · write' : ' · read'), (c, x, y) => tray(c, x, y, key, 1, false, write)))),
	},
	{
		name: 'Intake pallets', shelf: 'Packages', source: 'status', change: 'Shape',
		note: 'The three waiting slots take compact pallets. A full rack ejects the same empty pallet with its original seal.',
		samples: status.intake.pallet.map((cell, i) => frames(seals[i], [cell], true)),
	},
	{
		name: 'Request slips', shelf: 'Packages', source: 'yard', change: 'State',
		note: 'The low carrier has a folded label for a read and a sealed label for a write. Tape follows the same key.',
		samples: [false, true].flatMap(write => colors.map((color, key) =>
			painted(color + (write ? ' · write' : ' · read'), (c, x, y) => packet(c, x, y, key, write)))),
	},
	{
		name: 'RabbitMQ rail', shelf: 'Packages', source: 'yard', change: 'State',
		note: 'The rail shows a bar for urgent work or two ticks for a delayed retry. The carton keeps its seal and revision.',
		samples: (['waiting', 'urgent', 'delayed'] as const).map(kind =>
			painted(kind[0].toUpperCase() + kind.slice(1), (c, x, y) => queueCarton(c, kind, x, y - 7, 0, 0, {
				id: 1, stockKey: 1, version: 2, kind, delayed: kind === 'delayed', from: -1, movedAt: 0, order: 0,
			}))),
	},
	{
		name: 'Task records', shelf: 'Records', source: 'receipts', change: 'State',
		note: 'An ID lets the caller poll for status. The empty clip means the lookup returned no record.',
		samples: Object.entries(jobs).map(([name, cell]) => frames(name, [cell])),
	},
	{
		name: 'Claim checks and receipts', shelf: 'Records', source: 'receipts', change: 'Shape',
		note: 'A held stub identifies a delivery. A filing press stores a slip with the corresponding mark.',
		samples: paper.map((cell, i) => frames((i < 2 ? 'Claim' : 'Filed') + ' · ' + seals[i % 2], [cell])),
	},
	{
		name: 'Kafka log entries', shelf: 'Records', source: 'log', change: 'State',
		note: 'One or two marks identify the revision. Pickup copies the record. The original stays put until expiry.',
		samples: [logPaper.original, logPaper.revised].map((strip, i) => frames('Revision ' + (i + 1), strip, true)),
	},
	{
		name: 'Shared row keys', shelf: 'Records', source: 'models', change: 'Shape',
		note: 'Pips identify a shared part. A numbered plate points to a linked row. A lookup fetches the contents.',
		samples: [
			...links.map((cell, i) => frames('Reference ' + (i + 1), [cell])),
			{ name: 'Linked row', poses: 1, paint: (c, sheet, x, y) => stampKey(c, sheet, x, y + 16, { key: 216 }) },
		],
	},
	{
		name: 'Loose parts', shelf: 'Parts', source: 'parts', change: 'Shape',
		note: 'Twin ivory bands travel with a revised tank. The latch on the well shows whether it fits the order.',
		samples: [
			...parts.map((poses, i) => frames(names[i], poses)),
			{
				name: 'Fuel tank · revised', poses: parts[4].length,
				paint: (c, sheet, x, y, pose) => stampPart(c, sheet, x, y + 16, 4, pose, 2),
			},
		],
	},
	{
		name: 'Missing parts', shelf: 'Parts', source: 'parts', change: 'State',
		note: 'An outline marks a requested part that still needs to arrive.',
		samples: ghosts.map((cell, i) => frames(names[i], [cell])),
	},
	{
		name: 'Matching hardware', shelf: 'Parts', source: 'joints', change: 'Assembly',
		note: 'A connector can match a fuel tank to a nozzle. A stripe adds a second field to the join.',
		samples: [
			...tags.map((cell, i) => frames(connections[i], [cell])),
			...bands.map((cell, i) => frames(i ? 'Two stripes' : 'One stripe', [cell])),
			...coupled.map((poses, i) => frames('Engine · ' + (i + 1), poses)),
		],
	},
	{
		name: 'Blueprint ingredients', shelf: 'Parts', source: 'models', change: 'Shape',
		note: 'The cone uses one enamel mask. One, two or three exhaust bells require different engine geometry.',
		samples: [
			...cones.map((cell, i) => frames(conesByName[i] + ' cone', [cell])),
			...engines.map((cell, i) => frames(enginesByName[i], [cell])),
		],
	},
	{
		name: 'Finished rockets', shelf: 'Parts', source: 'models', change: 'Finish',
		note: 'The cone seats on the engine flange. Compare the two finishes on each engine. Only cone enamel changes.',
		samples: rockets.map((poses, i) => frames(conesByName[Math.floor(i / engines.length)] + ' · ' +
			enginesByName[i % engines.length], poses)),
	},
	{
		name: 'Return indicators', shelf: 'Hardware', source: 'returns', change: 'Hardware',
		note: 'The receiving well shows who served a copy. Its stop marks a missing item and a separate flag marks lateness.',
		samples: ['Primary', 'Replica', 'Cache', 'Missing', 'Late'].map((name, i) => frames(name, returns[i + 1])),
	},
	{
		name: 'Tracking fittings', shelf: 'Hardware', source: 'yard', change: 'Hardware',
		note: 'The clamp follows a selected request. A separate sleeve identifies its editor.',
		samples: [false, true].flatMap(small => [false, true].map(editor =>
			painted((small ? 'Slip' : 'Pallet') + (editor ? ' · sleeve' : ' · clamp'),
				(c, x, y) => fitting(c, x, y, small, editor)))),
	},
	{
		name: 'Status spindles', shelf: 'Hardware', source: 'status', change: 'Hardware',
		note: 'A filing spindle exposes one tab for each stored version, up to three.',
		samples: status.store.slips.flatMap((row, i) => row.map((cell, j) =>
			frames('Slot ' + (i + 1) + ' · ' + (j + 1), [cell], true))),
	},
	{
		name: 'Node.js fittings', shelf: 'Hardware', source: 'local', change: 'Hardware',
		note: 'A brake stops an incoming pallet while the CPU is busy. The badges identify tools mounted on the platform.',
		samples: [
			frames('Intake brake', brake, true),
			...Object.entries(tools).map(([id, name]) => frames(name, [icons[id as keyof typeof icons]], true)),
		],
	},
];

export async function loadCargoIndex(): Promise<CargoSheets> {
	const sheets = {} as CargoSheets;
	await Promise.all((Object.keys(cargoSources) as Sheet[]).map(async id => {
		const img = new Image();
		img.src = cargoSources[id].url;
		await img.decode();
		if (id === 'yard') prepareCargo(img);
		if (id === 'kits') prepareKitCargo(img);
		sheets[id] = id === 'models' ? await prepareModels(img) : img;
	}));
	return sheets;
}
