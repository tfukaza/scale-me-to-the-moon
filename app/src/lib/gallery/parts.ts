import { cargoIndex, cargoSources, loadCargoIndex } from '../pallet/cargo-index';
import { stockCells, registerMachine, paintCasting, paintBeltJoint, intakeShutterArt, moduleArt, packHatchArt, paintPackHatch, conveyorPhase } from '../pallet/works/grid-floor';
import { at, backlog, hopMs, shutterFrames, span, stroke, workMs } from './timing';
import { clockwise, opposite, type Block } from '../game/resources/module-grid';
import type { Entry } from './types';

// The cargo register prepares the same key masks and paint tables used on
// the floor. Keep finishes together so each item has one searchable home.
export const cargo: Entry[] = cargoIndex.map((family) => {
	const { url, bake } = cargoSources[family.source];
	return {
		id: 'cargo-' + family.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
		name: family.name,
		group: family.shelf === 'Parts' ? 'Parts' : 'Cargo',
		family: family.shelf,
		description: family.note,
		source: 'tools/art/lunar/' + bake,
		play: { href: '/preview/cargo', label: 'Cargo register' },
		art: [url],
		width: 56,
		height: 66,
		// Multi-pose cargo follows its host's progress over the floor's worker stroke.
		frames: family.samples.some((item) => item.poses > 1) ? span(workMs) : 1,
		variants: family.samples.map((item) => item.name),
		draw(c, images, frame, variant = 0) {
			const item = family.samples[variant];
			item.paint(c, images[url], 28, 52, frame ? Math.min(item.poses - 1, Math.floor(item.poses * stroke(frame, workMs))) : 0);
		},
	};
});

export async function cargoImages() {
	const sheets = await loadCargoIndex();
	return Object.fromEntries(
		Object.entries(sheets).map(([id, img]) => [cargoSources[id as keyof typeof cargoSources].url, img]),
	);
}

const stock: [Block['kind'], string, string][] = [
	['in', 'Intake', 'Receives tickets at the roller berth. Amber shutters show how many are waiting to start.'],
	[
		'read',
		'Call / SQL',
		'Sends via the left lift on the rim. The round well returns Found and the square well returns Miss.',
	],
	['query', 'Query Builder', 'Stamps the key and match fields onto the query ticket. The prepared ticket continues on the belt to Send.'],
	['filter', 'Filter', 'Compares an arriving value with the fitted condition and diverts the pallet.'],
	['splitter', 'Splitter', 'Sends a copy down each of its two belt outlets. The fixed fork keeps both paths visible.'],
	['turn', 'Belt / Turn', 'Follow the moving ivory stencils between the orange guides. The belt carries the pallet toward the next fitting.'],
	['merge', 'Merge', 'Parks both lanes of one request in separate seats, then releases them together to Pack.'],
	['pack', 'Pack / Assembler', 'The die files partial orders below its nickel sill. The jaws assemble matched rows or the named inputs of a fitted recipe.'],
	['reply', 'Reply', 'Sends the actual result back to the customer.'],
	['empty', 'Empty reply', 'Returns an empty result when there is no value to send.'],
];
// Spin the actual castings in deck coordinates. Belts run on the floor's
// 3-frame conveyor hold; tools and hatches make one stroke at the detail
// rate for a short transfer; intake shutters fill as a backlog arrives.
const beltLoop = 12;
const toolFrames = span(hopMs);
const toolPose = (frame: number) => frame ? Math.min(3, Math.floor(4 * (1 - Math.abs(2 * stroke(frame, hopMs) - 1)))) : -1;
const intakeFrames = Math.ceil(Math.max(shutterFrames, toolFrames) / beltLoop) * beltLoop;
const intakeShutters = backlog(intakeFrames);
const directions = [0, 1, 2, 3] as const;
const facings = ['SE', 'SW', 'NW', 'NE'];
export const modules: Entry[] = stock.map(([kind, name, description]) => {
	const machines = directions.map((direction) => stockCells(kind === 'splitter'
		? { kind, direction, found: clockwise[direction], miss: opposite[clockwise[direction]] }
		: { kind, direction }, kind === 'in' ? 0 : 1 << opposite[direction] | (kind === 'merge' ? 1 << clockwise[direction] : 0)));
	const bends = kind === 'turn' ? directions.map((direction) =>
		stockCells({ kind, direction }, 1 << clockwise[direction]),
	) : undefined;
	const sideIntakes = kind === 'in' ? directions.map(inlet => [{
		machine: registerMachine({ kind, direction: clockwise[inlet] }, 0, undefined, undefined, inlet), x: 0, y: 0,
	}]) : [];
	const controls = kind === 'turn' ? ['bend', 'belt'] : kind === 'read' ? ['inlet', 'send', 'hit', 'miss', 'hit-belt', 'miss-belt']
		: kind === 'filter' ? ['sort3', 'sort0', 'out3', 'out0']
		: kind === 'splitter' ? ['inlet', 'out1', 'out3']
		: kind === 'merge' ? ['left-seat', 'right-seat', 'both-seats', 'belt']
		: kind === 'in' ? ['tool', 'belt', 'shutters']
		: kind === 'pack' ? ['tool', 'belt', 'hatch']
		: ['tool', 'belt'];
	const names = kind === 'turn' ? ['Turn', 'Straight'] : kind === 'read' ? ['Inlet belt', 'Send lift', 'Found lift', 'Miss lift', 'Found belt', 'Miss belt']
		: kind === 'filter' ? ['Match', 'Miss', 'Match belt', 'Miss belt']
		: kind === 'splitter' ? ['Feed', 'First lane', 'Second lane']
		: kind === 'query' ? ['Stamp', 'Outlet belt']
		: kind === 'merge' ? ['First lane parked', 'Second lane parked', 'Both lanes ready', 'Outlet belt']
		: kind === 'in' ? ['Lift', 'Outlet belt', 'Buffered tickets']
		: kind === 'pack' ? ['Jaws', 'Outlet belt', 'Filing hatch']
		: ['Mechanism', kind === 'reply' || kind === 'empty' ? 'Inlet belt' : 'Outlet belt'];
	const variants = facings.flatMap((side) => names.map((name) => name + ' · ' + side));
	const straightVariants = variants.length;
	if (sideIntakes.length) variants.push(...facings.map(side => 'Buffered tickets on a side outlet · ' + side));
	return {
		id: 'module-' + kind,
		name,
		description,
		group: 'Modules',
		family: kind === 'read' ? 'Node.js · 1 × 3 edge' : 'Node.js · 1 × 1',
		source: 'app/src/lib/pallet/works/grid-floor.ts',
		play: kind === 'pack' ? { href: '/workshops/launch-grid?size=100&hybrid=1&roof-study=audience', label: 'Audience study' }
			: kind === 'splitter' || kind === 'merge' ? { href: '/workshops/launch-grid?size=100&hybrid=1&roof-study=parallel', label: 'Parallel study' }
			: kind === 'query' ? { href: '/workshops/launch-grid?size=100&hybrid=1&roof-study=batch', label: 'Batch study' }
			: kind === 'empty' ? { href: '/preview/blueprint-library/node', label: 'Node.js workshop' }
			: { href: '/campaign?chapter=kit-service&goal=1', label: 'Learn the Basics' },
		art: kind === 'in' ? [moduleArt, intakeShutterArt] : kind === 'pack' ? [moduleArt, packHatchArt] : [moduleArt],
		width: 104,
		height: 80,
		variants,
		frames: kind === 'in' ? intakeFrames : Math.ceil(toolFrames / beltLoop) * beltLoop,
		draw(c, images, frame, variant = 0) {
			const side = variant >= straightVariants;
			const index = side ? variant - straightVariants : Math.floor(variant / controls.length);
			const name = side ? 'shutters' : controls[variant % controls.length];
			const facing = directions[index];
			const outlet = kind === 'reply' || kind === 'empty' || kind === 'read' ? opposite[facing] : facing;
			const cells = side ? sideIntakes[index] : name === 'bend' && bends ? bends[index] : machines[index];
			for (const { machine, x, y } of cells) {
				const drive = name === 'belt' || name.endsWith('-belt') ? 'belt' + outlet
					: name === 'hit' || name === 'miss' ? 'return' : name === 'bend' || name.endsWith('-seat') || name === 'both-seats' ? 'tool' : name;
				const layer = machine.port && !name.startsWith(machine.port) ? undefined : machine.controls.get(drive);
				if (layer) layer.pose = drive === 'inlet' || drive.startsWith('belt') || drive.startsWith('out') ? conveyorPhase(at(frame + 1), false) : toolPose(frame);
				if (layer && kind === 'merge' && drive === 'tool') layer.pose = frame === 0 ? 0 : 1 + variant % controls.length;
				const shutter = name === 'shutters' ? intakeShutters[frame] : 0;
				paintCasting(c, { atlas: images[moduleArt], shutters: images[intakeShutterArt] }, machine, 52 + x, 46 + y, shutter);
				if (name === 'hatch') paintPackHatch(c, images[packHatchArt], facing, Math.max(0, 1 - Math.abs(2 * stroke(frame, hopMs) - 1)), 52 + x, 46 + y);
				if (layer) layer.pose = -1;
			}
		},
	};
});

modules.push({
	id: 'module-joint', name: 'Conveyor joint', family: 'Node.js', group: 'Modules',
	description: 'Two nickel shoes bridge a working connection. A crossbar caps an outlet where a pallet cannot continue.',
	source: 'tools/art/lunar/module-grid.js', art: [moduleArt],
	play: { href: '/workshops/launch-grid?size=100&hybrid=1', label: 'Everything app' },
	width: 104, height: 80, frames: 1,
	variants: ['Joined', 'Open outlet'],
	draw(c, images, _frame, variant = 0) {
		const art = { atlas: images[moduleArt] };
		const block = { kind: 'turn', direction: 0 } as const;
		const machine = stockCells(block)[0].machine;
		const center = { x: 40, y: 47 };
		paintCasting(c, art, machine, center.x, center.y);
		if (variant === 0) paintCasting(c, art, machine, 64, 61);
		paintBeltJoint(c, art, center.x, center.y, block.direction, variant === 0);
	},
});
