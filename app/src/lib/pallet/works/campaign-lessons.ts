// Guided steps for campaign stages marked as tutorials. Each guide reads
// only the visible bench (built pads, cables, roof program, last run), and
// the measured run alone decides whether a goal passes.
import type { Shift } from './catalog';
import type { Layout, Tool } from './construction';
import type { Mark, Receipt } from './types';

export interface Cue {
	text: string;
	target?: string;
	fitting?: boolean;
	wire?: number;
}
export interface Bench {
	pins: readonly number[];
	aiming?: boolean;
	lead: number;
	tool?: Tool;
	layout?: Layout;
	deckOpen?: boolean;
	slot: number;
	selected: number;
	/** The roof cell whose settings are open, or -1. */
	cell?: number;
	ran: boolean;
	attempted: boolean;
	receipt: Receipt;
	inspectedTable: boolean;
}
export interface Lesson extends Shift {
	topic: string;
	guide: (bench: Bench) => Cue;
	watch: (mark?: Mark) => string;
}

type Guide = (bench: Bench, shift: Shift) => Cue;

const cue = (text: string, target?: string): Cue => ({ text, target });
const pad = (i: number) => '[data-pad="' + i + '"]';
const run = (text: string) => cue(text, '.transport .play');

/** Place a building: pick it from the build bar, then a spot on the floor. */
function build(b: Bench, shift: Shift, i: number, why: string): Cue {
	const name = shift.card.pads[i].name;
	if (b.tool === i) return cue('Click anywhere on the floor to place ' + name + '. A foundation appears under it.', '[data-foundation="' + i + '"]');
	return cue(why + ' Pick ' + name + ' from the build bar.', '[data-build="' + i + '"]');
}

/** Lay a fiber between two pads with the Fiber tool. */
function wire(b: Bench, shift: Shift, from: number, to: number, why: string): Cue {
	const names = shift.card.pads.map(p => p.name);
	if (b.tool !== 'fiber') return cue(why + ' Pick Fiber.', '[data-fiber]');
	if (b.lead < 0) return cue('Click ' + names[from] + ' to start the fiber.', pad(from));
	if (b.lead !== from && b.lead !== to) return cue('Click this end again to start over.', pad(b.lead));
	const end = b.lead === from ? to : from;
	return cue('Click ' + names[end] + ' to finish the fiber.', pad(end));
}

// Learn the Basics, goal 1: build the app host, wire the dock, run, then
// send empty pickups through Call on the roof.
const firstServer: Guide = (b, shift) => {
	const [outbound] = b.pins;
	if (b.tool === 'remove') return cue('Click a building or cable to remove it. Pick Remove again to cancel.', '[data-remove]');
	if (!b.layout?.[1]) return build(b, shift, 1, 'Rae’s crew sends parts up the crane. Node.js runs the app that answers them.');
	if (!outbound) return wire(b, shift, 0, 1, 'Connect the crane to Node.js so requests can reach the app.');
	if (b.tool === 'fiber') return cue('Pick Fiber again to put it away.', '[data-fiber]');
	const grid = b.receipt.program?.grid ?? [];
	const at = grid.findIndex(block => block?.kind === 'filter'), filter = grid[at];
	const fixed = filter && filter.miss === filter.found;
	if (!b.ran) return run(b.attempted
		? 'Run the orders again.'
		: 'Run the orders. Watch which belt each tray takes on the Node.js roof.');
	if (fixed) return run('Run again. Both pickups should now bring back the nozzle.');
	if (!b.deckOpen) return cue('Two pickups came back empty. Open the Node.js roof to see why.', '[aria-label="Node.js roof"]');
	if (b.cell !== at)
		return cue('The Filter splits Loaded saves from Empty pickups. Click the Filter.', '[data-cell="' + at + '"]');
	return cue('Empty pickups skip Call, so nothing is read from SQLite. Send Empty to Call.',
		'[aria-label="Filter destinations"] .diagram[aria-label="Empty"] label:has(canvas.machine) input:not(:checked)');
};

const guides = new Map<string, Guide>([['kit-service/1', firstServer]]);

function watch(mark?: Mark) {
	if (mark?.slip && !mark.slip.complete) return mark.deliverySummary ?? mark.text;
	if (mark?.op === 'reply') return 'A tray reached the crew. Did it carry the right part?';
	return 'Follow each tray from the crane through Node.js and back.';
}

/** A tutorial stage's current goal as a lesson for the floor coach. */
export function campaignLesson(shift: Shift): Lesson | undefined {
	if (!shift.tutorial) return;
	const guide = guides.get(shift.card.id + '/' + shift.card.goal);
	if (!guide) return;
	return { ...shift, topic: shift.chapter, guide: (bench) => guide(bench, shift), watch };
}
