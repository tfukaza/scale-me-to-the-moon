import { runLine } from '../../game/infrastructure/service-line';
import { checks, contracts, type Contract } from '../../shipyard/contracts';
import { nextBank } from '../../shipyard/yard-input';
import { readProgram, deploy, starter, wire, paint, cell, key, setAge, replica, replicaCode } from '../../shipyard/layout';
import { profileGoal, type Scenario } from './scenario';
import type { Application, OrderCard, Receipt } from './types';

interface YardCard extends OrderCard {
	shipyard: Contract;
}
const notes = [
	'A save needs the public link, a working API and the drawing table. A receipt travels back after the write.',
	'The API serves both endpoints. Only a print needs a renderer.',
	'One CPU queue feeds the next. Private copies spare the table repeated reads of the same drawing.',
	'A save updates the table. Each Pod can still hold its own older copy until it expires.',
	'Each service decides where to read when the primary loses power. A replacement Pod starts with empty RAM.',
	'Reservations can start during a shortage. A cold renderer also needs time to fetch Sky.',
	'Warm, reserved and elastic machines start at different times. Compare the opening, the peak and the final bill.',
];
const pads: OrderCard['pads'] = [
	{ kind: 'client', name: 'Nova crews' },
	{ kind: 'app', name: 'Node.js API', equipment: 'api-host' as const },
	{ kind: 'worker', name: 'Render', equipment: 'renderer-host' as const },
	{ kind: 'store', name: 'PostgreSQL', equipment: 'postgresql' as const },
];
const sockets: OrderCard['sockets'] = [];
function measure({ shipyard }: Application<YardCard>, pins: readonly number[], seed: number): Receipt {
	const line = runLine(wire(pins).hosts, shipyard.demand, seed, readProgram(pins));
	const f = line.frames[line.frames.length - 1];
	return { duration: f.at, marks: [], checks: checks(f, shipyard) };
}
// Direct entry borrows a previous shift's installation. Campaign checkpoints
// always take precedence over these starting positions.
function positions() {
	const single = { first: 'db' } as const;
	const paired = { first: 'db', fallback: 'replica' } as const;
	let plan = deploy(starter(true), { api: single, render: single });
	const starts = [deploy(starter(), { api: single, render: single }), plan];
	for (const [i, tool] of (['render', 'api', 'render'] as const).entries()) {
		const from = { x: 17, y: [6, 4, 7][i] };
		plan = paint(plan, { tool, from, to: from, lease: 'warm' }).plan;
		plan = paint(plan, { tool: 'fiber', from, to: cell(key(16, 5)), lease: 'warm' }).plan;
		if (!i) starts.push(plan);
	}
	starts.push(setAge(plan, 30000));
	// Direct entry leaves one extra reserved worker on the affected
	// feed. Carried yards keep exactly what the player built.
	const spare = { x: 15, y: 6 };
	const spread = paint(plan, { tool: 'render', lease: 'reserved', from: spare, to: spare }).plan;
	starts.push(setAge(paint(spread, { tool: 'fiber', from: spare, to: cell(key(16, 5)), lease: 'reserved' }).plan, 1000));
	plan = deploy(setAge(plan.with(replica, replicaCode), 1000), { api: paired, render: paired });
	starts.push(plan);
	for (const side of ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B', 'A', 'B', 'A'] as const) {
		const stroke = nextBank(plan, wire(plan).parent, 'reserved', side);
		if (stroke) plan = paint(plan, stroke).plan;
	}
	starts.push(setAge(plan, 30000));
	return starts;
}
const starts = positions();
const id = 'sky-prints';
export const shipyardCourse: Scenario = {
	id,
	title: 'Sky prints',
	rank: 'Staff',
	premise:
		'After Moonshot, Nova’s crews want a launch print on demand. Run the fiber entrance, API servers, render fleet and drawing table. Each print must show the current fins.',
	goals: contracts.map((shipyard, i) =>
		profileGoal<YardCard>(
			measure,
			{
				id,
				goal: i + 1,
				title: shipyard.name,
				brief: shipyard.description,
				lesson: notes[i],
				pads,
				sockets,
				cargo: 'order',
				shipyard,
				start: starts[i],
				promise:
					shipyard.saves +
					(shipyard.saves === 1 ? ' save · ' : ' saves · ') +
					shipyard.target +
					'% in 160 ms · ' +
					shipyard.budget +
					' cr',
			},
			shipyard.description,
		),
	),
};
