// Guided steps for campaign stages marked as tutorials. Each guide reads
// only the visible bench (built pads, cables, roof program, last run), and
// the measured run alone decides whether a goal passes.
import type { Shift } from './catalog';
import type { Layout, Tool } from './construction';
import type { Build, Mark, Receipt } from './types';
import type { Block, Grid } from '../../game/resources/module-grid';
import { currentStep, validateScript, type Facts, type TutorialScript } from '$lib/ui/kit/tutorial-script';
import kitService from './tutorials/kit-service.json';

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
	/** A palette card's construction, with each platform's modules. */
	build?: Build;
	/** A server platform's window is open. */
	platformOpen?: boolean;
	/** The module armed in that window. */
	moduleArm?: string;
}
export interface Lesson extends Shift {
	topic: string;
	guide: (bench: Bench) => Cue;
	watch: (mark?: Mark) => string;
}

type Guide = (bench: Bench, shift: Shift) => Cue;

// Tutorial tooltips are data: one JSON script per level (see tutorials/).
// The script names targets and facts; this file is the one place that maps
// those names onto the floor's controls and the visible bench.
const scripts: readonly TutorialScript[] = [kitService as TutorialScript];

/** The pad standing for a building type: the dock, or the first of that type. */
function padOf(shift: Shift, type: string) {
	if (type === 'dock') return 0;
	return shift.card.pads.findIndex(p => p.type === type);
}
const padTarget = (i: number) => i < 0 ? undefined : '[data-pad="' + i + '"]';

/** Stable target names to the controls that carry them. */
function target(name: string, b: Bench, shift: Shift): string | undefined {
	const [group, ...rest] = name.split('.');
	const arg = rest.join('.');
	switch (group) {
		case 'tool': return '[data-ui="tool.' + arg + '"]';
		// A building is picked in the Buildings window; the cue falls back to
		// the Buildings key while the window is closed.
		case 'picker': return '[data-build="' + arg + '"]';
		case 'floor': return arg === 'ghost' ? '[data-foundation]' : undefined;
		case 'building': return padTarget(padOf(shift, arg));
		case 'transport': return arg === 'run' ? '.transport .play' : undefined;
		case 'roof': {
			const kind = arg.replace(/^cell\./, '');
			const at = (b.receipt.program?.grid ?? []).findIndex(block => block?.kind === kind);
			return at < 0 ? undefined : '[data-cell="' + at + '"]';
		}
		case 'platform': {
			if (arg.startsWith('tab.')) return '[data-ui="platform.tab.' + arg.slice(4) + '"]';
			// A suggested cell for the armed module on the first platform, in a
			// layout that fits any platform four or more cells wide.
			const surface = firstPlatform(b);
			const role = arg.replace(/^cell\./, '');
			if (!surface || surface.width < 4) return;
			const w = surface.width;
			const cell = ({ call: 1, in: w, belt: w + 1, reply: surface.grid[w + 2] ? w + 3 : w + 2 } as Record<string, number>)[role];
			return cell === undefined ? undefined : '[data-roof-cell="' + cell + '"]';
		}
		case 'module': return '[data-ui="module.' + arg + '"]';
		case 'filter': return arg === 'empty-to-call'
			? '[aria-label="Filter destinations"] .diagram[aria-label="Empty"] label:has(canvas.machine) input:not(:checked)'
			: undefined;
	}
}
const targetGroups = ['tool', 'picker', 'floor', 'building', 'transport', 'roof', 'filter', 'platform', 'module'];

const flagNames = ['remove-tool', 'fiber-tool', 'placing', 'ran', 'attempted', 'roof-open', 'filter-fixed', 'platform-open'] as const;
const keyedNames = ['placing', 'built', 'wired', 'lead', 'cell', 'module-tool', 'fitted', 'feeds'] as const;

/** Module names in scripts, as the window's cards name them. */
const moduleKinds: Record<string, Block['kind']> = { in: 'in', call: 'read', filter: 'filter', belt: 'turn', reply: 'reply', pack: 'pack' };
/** The first server platform's surface. */
function firstPlatform(b: Bench): { grid: Grid; width: number; sqlite: boolean } | undefined {
	const p = b.build?.buildings.find(x => x.roof && x.size);
	return p && { grid: p.roof!, width: p.size!.width, sqlite: !!p.sqlite };
}
const toward = (i: number, d: number, w: number) => [i + 1, i + w, i - 1, i - w][d];

/** What a script can observe: only the visible bench and the last run. */
function facts(b: Bench, shift: Shift): Facts {
	const pads = shift.card.pads;
	const grid = b.receipt.program?.grid ?? [];
	const filter = grid.find(block => block?.kind === 'filter');
	const typeOf = (i: number) => i === 0 ? 'dock' : pads[i]?.type;
	const count = (type: string) => type === 'dock' ? 1 : pads.filter(p => p.type === type).length;
	const linked = (x: string, y: string) => !!shift.card.links?.some(([i, j]) =>
		(typeOf(i) === x && typeOf(j) === y) || (typeOf(i) === y && typeOf(j) === x));
	return {
		flags: {
			'remove-tool': b.tool === 'remove',
			'fiber-tool': b.tool === 'fiber',
			placing: typeof b.tool === 'string' && b.tool.startsWith('build:'),
			ran: b.ran,
			attempted: b.attempted,
			'roof-open': !!b.deckOpen,
			'filter-fixed': !!filter && filter.miss === filter.found,
			'platform-open': !!b.platformOpen,
		},
		keyed: {
			placing: type => b.tool === 'build:' + type,
			built: arg => typeof arg === 'string' ? count(arg) > 0
				: Object.entries(arg as Record<string, number>).every(([type, n]) => count(type) >= n),
			wired: arg => linked(...(arg as [string, string])),
			lead: arg => arg === 'none' ? b.lead < 0 : b.lead >= 0 && typeOf(b.lead) === arg,
			cell: kind => b.deckOpen === true && b.cell !== undefined && b.cell >= 0 && grid[b.cell]?.kind === kind,
			'module-tool': id => b.moduleArm === id,
			// "fitted": "reply" or { "reply": 2 } on the first platform.
			fitted: arg => {
				const surface = firstPlatform(b);
				const counts = typeof arg === 'string' ? { [arg]: 1 } : arg as Record<string, number>;
				return !!surface && Object.entries(counts).every(([name, n]) => name === 'sqlite' ? surface.sqlite
					: surface.grid.filter(block => block?.kind === moduleKinds[name]).length >= n);
			},
			// "feeds": ["belt", "call"]: a module of the first kind sends into one of the second.
			feeds: arg => {
				const surface = firstPlatform(b);
				const [from, to] = arg as [string, string];
				return !!surface && surface.grid.some((block, i) => {
					if (block?.kind !== moduleKinds[from]) return false;
					const j = toward(i, block.direction, surface.width);
					const sameRow = block.direction % 2 === 1 || Math.floor(j / surface.width) === Math.floor(i / surface.width);
					return sameRow && surface.grid[j]?.kind === moduleKinds[to];
				});
			},
		},
	};
}

for (const script of scripts) {
	const problems = validateScript(script, flagNames, keyedNames, name => targetGroups.includes(name.split('.')[0]));
	if (problems.length) throw new Error('Tutorial script errors:\n' + problems.join('\n'));
}

function scripted(script: TutorialScript): Guide {
	return (b, shift) => {
		const step = currentStep(script, shift.card.goal, facts(b, shift));
		return step ? { text: step.text, target: step.target && target(step.target, b, shift) } : { text: '' };
	};
}

const guides = new Map<string, Guide>(scripts.flatMap(script =>
	script.goals.map(g => [script.level + '/' + g.goal, scripted(script)] as const)));

function watch(mark?: Mark) {
	if (mark?.slip && !mark.slip.complete) return mark.deliverySummary ?? mark.text;
	if (mark?.op === 'reply') return 'A tray reached the crew. Did it carry the right part?';
	return 'Follow each tray from the crane through the server platform and back.';
}

/** A tutorial stage's current goal as a lesson for the floor coach. */
export function campaignLesson(shift: Shift): Lesson | undefined {
	if (!shift.tutorial) return;
	const guide = guides.get(shift.card.id + '/' + shift.card.goal);
	if (!guide) return;
	return { ...shift, topic: shift.chapter, guide: (bench) => guide(bench, shift), watch };
}
