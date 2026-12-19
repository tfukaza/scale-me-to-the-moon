import { piece } from '../../game/resources/order';
import { platforms, sockets, runModules, type ModuleCard } from './modules';
import type { Line } from './types';

const cone = piece(0, 'X'),
	coneY = piece(0, 'Y'),
	nozzle = piece(2, 'N'),
	tank = piece(4, 'T');
const models = [piece(3, 1), piece(3, 2), piece(3, 3)];
export const platform: ModuleCard = {
	id: 'night',
	goal: 1,
	title: 'Three CPUs',
	cargo: 'order',
	promise: '6 rush · 2 in outages · 80 ms each',
	brief:
		'Rent up to 3 CPUs. Filter two blueprint searches and assemble four packages at once. Then each Node.js platform goes offline in turn for one package. Allow 80 ms per order. Each job takes 32 ms plus 16 ms round trip.',
	lesson:
		'Two Assemblers on Node.js shared the burst but stopped together. Splitting them kept one available. The Filter could stay on one platform because no searches arrived during maintenance.',
	pads: platforms,
	sockets,
	controls: sockets.map(s => ({ kind: 'switch', label: s.title, settings: s.options })),
	start: [1, 0, 2, 2, 1, 0, 0, 0, 0, 0, 0, 0],
	service: 32,
	limit: 80,
	reviewAt: 320,
	masters: [cone, coneY, nozzle, tank],
	rows: [
		{
			id: models[0],
			refs: [
				{ part: 0, key: 'X' },
				{ part: 2, key: 'N' },
			],
		},
		{
			id: models[1],
			refs: [
				{ part: 0, key: 'Y' },
				{ part: 4, key: 'T' },
			],
		},
		{
			id: models[2],
			refs: [
				{ part: 0, key: 'X' },
				{ part: 4, key: 'T' },
			],
		},
	],
	visits: [
		{ at: 0, subject: 'Blueprint', stamp: cone, expect: [models[0], models[2]] },
		{ at: 0, subject: 'Blueprint', stamp: coneY, expect: [models[1]] },
		{ at: 0, subject: 'Package', key: 1, expect: [cone, nozzle] },
		{ at: 0, subject: 'Package', key: 2, expect: [coneY, tank] },
		{ at: 0, subject: 'Package', key: 3, expect: [cone, tank] },
		{ at: 0, subject: 'Package', key: 1, expect: [cone, nozzle] },
		{ at: 320, subject: 'Package', key: 2, expect: [coneY, tank] },
		{ at: 620, subject: 'Package', key: 3, expect: [cone, tank] },
	],
	outages: [
		{ pad: 2, start: 300, end: 460 },
		{ pad: 3, start: 600, end: 760 },
	],
	goals: [
		['normal', 'Rush in 80 ms', 6],
		['outage', 'During maintenance', 2],
		['lease', 'CPUs', 3, true],
	],
};
// The same stamp that was searched during the burst now comes back while Node.js 2 is off.
export const lateSearch: ModuleCard = {
	...platform,
	goal: 2,
	title: 'The late search',
	reviewAt: 620,
	brief:
		'Same rush, 3 CPUs and 80 ms per order. While Node.js is down, a crew asks for package 2. While Node.js 2 is down, a crew now searches for cone X. Each CPU takes 32 ms plus a 16 ms round trip.',
	lesson:
		'Only Node.js 2 needed to assemble during maintenance. Node.js could run the search. The first rush still needed two Assemblers working in parallel. Both can live on Node.js 2 or one can live on each platform.',
	start: [1, 2, 2, 0, 1, 2, 0, 0, 0, 0, 0, 0],
	visits: [...platform.visits.slice(0, -1), { ...platform.visits[0], at: 620 }],
};
// The same local rows and the same maintenance windows. Crews now want
// the parts for every match, so stamp searches and keyed orders can contend.
export const matchAndAssemble: ModuleCard = {
	...platform,
	goal: 3,
	title: 'Match and assemble',
	promise: 'Assemble matches · 112 ms each',
	brief:
		'Crews want parts for every matching blueprint. Two searches arrive with three package orders. Node.js goes offline during one more package order, Node.js 2 during a search. Rent up to 3 CPUs. Allow 32 ms per stage and 16 ms per round trip.',
	lesson:
		'The Filter passed matching blueprints to the Assembler. Sharing that CPU with direct orders would delay the second search. The other host could serve all three direct orders in 112 ms.',
	start: [0, 2, 1, 2, 2, 0, 0, 0, 0, 0, 0, 0],
	limit: 112,
	reviewAt: 620,
	visits: [
		{ at: 0, subject: 'Blueprint', stamp: cone, expect: [cone, nozzle, cone, tank] },
		{ at: 0, subject: 'Blueprint', stamp: coneY, expect: [coneY, tank] },
		...platform.visits.slice(2, 5),
		platform.visits[6],
		{ at: 620, subject: 'Blueprint', stamp: cone, expect: [cone, nozzle, cone, tank] },
	],
	goals: [
		['normal', 'Rush in 112 ms', 5],
		['outage', 'During maintenance', 2],
		['lease', 'CPUs', 3, true],
	],
};
export const platformLab: Line<ModuleCard> = { cards: [platform, lateSearch, matchAndAssemble], run: runModules };
