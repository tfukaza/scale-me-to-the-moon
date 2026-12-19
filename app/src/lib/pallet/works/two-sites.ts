import { roofWidth, roofTiles, fork, origin } from '../../game/resources/node-program';
import type { Grid } from '../../game/resources/module-grid';
import { juniorPath } from './junior-path';
import { packPath, type KitCard } from './kit-path';
import { programPins, programSockets } from './roof-program';
import { profileGoal, type Scenario } from './scenario';

const [normal, gap, lease] = juniorPath.cards.filter(c => c.id === 'breaking-news');
const options = { paired: true, stamps: ['Cone', 'Fins'] };
const hardware = [
	{ ...normal.sockets[1], title: 'Link down' },
	{ ...normal.sockets[3], title: 'On loss' },
	normal.sockets[2],
];
const roof = { width: roofWidth, speed: 2, offset: hardware.length, options };
const sockets = [...hardware, ...programSockets(1, roofTiles, undefined, options)];
const split = fork({ kind: 'filter', direction: 0, found: 3, miss: 0, source: 'stamp', match: '0' },
	{ ...origin, source: 'paired' }, origin);
const unsorted = split.with(5, { kind: 'filter', direction: 0, found: 3, miss: 0 });
const local = unsorted.with(1, { ...origin, found: 2, miss: 2 });
const office = { id: 'draft', name: 'Iris', subject: 'the fins draft', withinMs: 80 };
const isolate = { id: 'isolate', name: 'Paz', subject: 'the isolated kit', refusal: true };
const flight = { id: 'flight', name: 'Kai', subject: 'the cone at both sites', replicated: true };
function desk(card: KitCard, grid: Grid, settings: number[], followup: string) {
	return profileGoal<KitCard>(juniorPath.run, packPath({
		...card, id: 'two-launch-sites-roof', roof, sockets, links: [[0, 1], [1, 2], [2, 3]],
		start: [...settings, ...programPins(grid, undefined, options)],
	}), followup);
}

export const sites: Scenario = {
	id: 'two-launch-sites', rank: 'Junior', title: 'Two launch sites',
	premise: 'Relay Works shares rocket plans between sites. The writer copies every save over a fiber link. Choose when each crew can trust its receipt.',
	goals: [
		desk({
			...normal, title: 'Two drafts', promise: '2 drafts · 80 ms each',
			brief: 'Both edits are drafts. The crews can redo them. Watch the second site when a receipt gets home. Which commit does each Call wait for?',
			limit: 80, check: [{ metric: 'good', target: 2 }],
			callers: [{ ...office, name: 'Kai', id: 'flight', subject: 'the cone draft' }, office],
			lesson: 'A local receipt let both crews move on. The second site still needed the log and the updated kit before it could supply that revision.',
		}, unsorted, [0, 0, 0], 'Both crews can redo a draft.'),
		desk({
			...normal, goal: 2, title: 'Cleared for flight', promise: 'Cone · both in 180 ms · Fins · 80 ms',
			brief: 'The cone is approved for flight. Kai needs it on both shelves before the receipt. Iris is still drafting the fins. She can wait only 80 ms.',
			check: [{ metric: 'good', target: 2 }], callers: [flight, office],
			lesson: 'The stamp was enough to separate the promises. Iris could keep working while Kai waited for confirmation from the second site.',
		}, local, [0, 0, 0], 'Cone tickets need both sites. Fins tickets are still drafts.'),
		desk({
			...gap, goal: 3, check: [...gap.check, { metric: 'refusals', target: 1 }], title: 'The cut fiber', promise: '2 paired saves · 180 ms · 1 refusal',
			brief: 'The fiber fails from 90 to 250 ms. Three approved cone kits arrive at 0, 105 and 285 ms. Refuse the isolated edit before writing it. No timeouts.',
			load: { ...gap.load, partition: [90, 250], requests: [{ at: 0, key: 0, put: 2 }, { at: 105, key: 4, put: 2 }, { at: 285, key: 8, put: 2 }] },
			callers: [flight, isolate, { ...flight, id: 'backup', name: 'Tao' }],
		}, split, [0, 0, 0], 'All three cone edits need both sites. Refuse the middle one during the 90–250 ms cut.'),
		desk({
			...lease, goal: 4, check: [...lease.check, { metric: 'refusals', target: 1 }], title: 'The last lease', promise: '1 paired save · 1 refusal · 1 read · 1 draft',
			brief: 'The cut runs from 150 to 230 ms. Refuse the isolated save. The writer fails at 260 ms with 60 ms left on its lease. Read back the confirmed cone within 180 ms and save a fins draft in 80 ms.',
			load: { ...lease.load, requests: lease.load.requests.map(d => d.key === 2 ? { ...d, key: 4 } : d) },
			callers: [flight, isolate, { id: 'pilot', name: 'Noa', subject: 'the confirmed cone' }, office],
		}, split, [1, 0, 0], 'The writer fails at 260 ms. Its lease lasts 60 ms more. Preserve the cone and take a new fins draft.'),
	],
};
