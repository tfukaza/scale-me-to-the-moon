import type { Row } from '../../game/resources/rows';
import { tileSize } from '../topology';
import { setHandler, appRoute } from './app-program';
import { starterProgram } from './application-roof';
import { refitStudy } from './linked-study';
import type { RecordOffer } from './linked-tables';
import { install, wire, type Layout } from './network';
import { initial, type CityWave } from './state';

const moth = {
	id: 17, name: 'Moth', owner: 'Rae', saved: 1, body: 'Standard', cone: 'Reinforced', engine_id: 7,
} satisfies Row;
const thinnerCone = { ...moth, saved: 44, cone: 'Standard' };
const reinforcedBody = { ...thinnerCone, saved: 45, body: 'Reinforced' };
const arrow = {
	id: 52, name: 'Arrow', owner: 'Rae', saved: 4, body: 'Standard', cone: 'Standard', engine_id: 7,
} satisfies Row;
const revisedArrow = { ...arrow, saved: 46, cone: 'Reinforced' };

function pickup(plan: typeof moth | typeof arrow): RecordOffer {
	return {
		request: { address: { id: plan.id }, root: ['name', 'body', 'cone'], related: [] },
		expected: { root: { name: plan.name, body: plan.body, cone: plan.cone } },
	};
}

const read = { operation: 'linked-read', perSecond: 1, promiseMs: 110, readers: ['Rae'] } satisfies CityWave;
const save = { operation: 'linked-write', perSecond: 1, promiseMs: 100, readers: ['Rae'] } satisfies CityWave;
export const rangeStudyTraffic = [
	{ ...read, from: 1, until: 9, arrivalMs: 750, records: [pickup(moth), pickup(arrow)] },
	{ ...save, from: 9, until: 10, arrivalMs: 150, edits: [thinnerCone] },
	{ ...read, from: 9, until: 11, arrivalMs: 750, records: [pickup(thinnerCone)] },
	{ ...save, from: 11, until: 12, arrivalMs: 150, edits: [revisedArrow] },
	{ ...save, from: 11, until: 12, arrivalMs: 650, edits: [reinforcedBody] },
	{ ...read, from: 11, until: 17, arrivalMs: 950, records: [pickup(revisedArrow), pickup(reinforcedBody)] },
	{ ...read, from: 17, until: 23, arrivalMs: 250, perSecond: 14,
		records: [pickup(reinforcedBody), pickup(revisedArrow)] },
	{ ...read, from: 23, until: 29, arrivalMs: 750, records: [pickup(reinforcedBody), pickup(revisedArrow)] },
] satisfies CityWave[];

/** Keep the schematic library and public handlers. The new cabinet receives a
 * portion of the Plans ring over its own link, using exact plan addresses. */
export function rangeStudy(layout: Layout) {
	refitStudy(layout);
	const schema = layout.linkedSchema!;
	layout.linkedSchema = { ...schema, ticketFields: ['id'] };
	const source = layout.units.find(unit => unit.id === schema.root.id)!;
	const site = layout.sites.find(candidate => candidate.id === source.site)!;
	const target = install(layout, site, 'writer', { x: source.x + 12 * tileSize, y: source.y }, 'plans-east');
	if (!target) throw new Error('The destination Plans vault needs a clear building plot.');
	layout.tableRange = { source: source.id, target: target.id, fraction: 0.5, rowsPerSecond: 4 };
	const issue = wire(layout, source, target);
	if (issue) throw new Error(issue);
	const state = initial(layout);
	for (const host of layout.units) {
		if (host.role !== 'app' || !host.programs?.['linked-read']) continue;
		host.operations = setHandler(host, 'linked-write', true);
		host.level = Math.max(3, host.level ?? 1);
		host.programs['linked-read'] = starterProgram(appRoute(host, state, 'linked-read'), host.roofSize, 'linked-read');
		const issue = wire(layout, host, target);
		if (issue) throw new Error(issue);
	}
	return layout;
}
