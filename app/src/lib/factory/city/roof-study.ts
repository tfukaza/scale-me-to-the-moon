import { belt, intake, lookupGrid, reply, roofGrid } from '../../game/resources/node-program';
import { fitRoofFootprint, setHandler } from './app-program';
import { tileSize } from '../topology';
import { install, wire, type Layout, type Unit } from './network';
import type { CityWave } from './state';

export const briefingTraffic = {
	operation: 'feed', collection: { sections: 'posts-and-headline', scope: 'public' },
	from: 1, until: 29, perSecond: 4, promiseMs: 320,
	readers: ['Ari', 'Lin', 'Bea', 'Dev', 'Mika', 'Sam'],
	rushes: [{ from: 13, until: 19, perSecond: 8 }],
} satisfies CityWave;
export const parallelBriefingTraffic = { ...briefingTraffic, promiseMs: 240 };

const compact = { width: 3, height: 3 };
const extended = { width: 4, height: 6 };
const headlineRequest = { kind: 'filter', direction: 1, condition: 'headline-requested' } as const;

const directBriefing = roofGrid({
	0: { kind: 'read', direction: 3, source: 'writer', found: 2 },
	4: intake,
	5: reply,
	6: { ...headlineRequest, found: 0, miss: 2 },
	7: { kind: 'read', direction: 0, source: 'headline-replica' },
	9: reply,
	10: { kind: 'pack', direction: 2 },
});

const guardedBriefing = roofGrid({
	0: { kind: 'read', direction: 3, source: 'writer' },
	4: intake,
	5: { ...headlineRequest, found: 0, miss: 1 },
	6: belt(0),
	7: { kind: 'read', direction: 0, source: 'headline-replica', refusalOnMiss: true },
	9: belt(1),
	10: { kind: 'filter', direction: 2, condition: 'known-revision', found: 2, miss: 1 },
	13: belt(1),
	14: belt(1),
	16: reply,
	17: { kind: 'pack', direction: 2 },
	18: belt(1),
	22: { kind: 'read', direction: 1, source: 'headline-primary' },
}, extended);

const splitBriefing = roofGrid({
	1: { kind: 'read', direction: 3, source: 'writer' },
	4: { ...intake, direction: 0 },
	5: { kind: 'splitter', direction: 0, found: 3, miss: 1 },
	6: belt(1),
	9: belt(0),
	10: belt(1),
	12: { kind: 'pack', direction: 1 },
	13: { kind: 'merge', direction: 2 },
	14: { kind: 'filter', direction: 1, found: 2, miss: 0 },
	15: { kind: 'read', direction: 0, source: 'headline-primary' },
	16: reply,
	17: belt(3),
	18: belt(2),
}, extended);

/** Three service layouts on the ordinary district. Only the installation and
 * offered work differ. Every socket and cable uses the normal editor and clock. */
export function roofStudy(layout: Layout, parallel = false) {
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		host.operations = setHandler(host, 'feed', ['app', 'app-2', 'app-4'].includes(host.id));
		if (host.id === 'app') host.programs = { ...host.programs, feed: directBriefing };
		if (host.id === 'app-4') {
			fitRoofFootprint(layout, host, extended);
			host.programs = { ...host.programs, feed: parallel ? splitBriefing : guardedBriefing };
		}
		if (host.id === 'app-7') {
			fitRoofFootprint(layout, host, compact);
			host.operations = ['play', 'upload', 'subscribe'];
		}
	}
	return layout;
}

function postsReplicas(layout: Layout) {
	const posts = layout.units.find(unit => unit.id === 'posts')!;
	const readerLead = layout.cables.find(cable => cable.from === posts.id &&
		layout.units.some(unit => unit.id === cable.to && unit.role === 'reader'))!;
	const reader = layout.units.find(unit => unit.id === readerLead.to)!;
	const site = layout.sites.find(site => site.id === posts.site)!;
	const spare = install(layout, site, 'reader', { x: posts.x, y: posts.y + 12 * tileSize }, 'posts-spare');
	if (!spare) throw new Error('The spare posts replica needs a clear plot.');
	reader.streamCommits = true;
	Object.assign(spare, { streamCommits: true });
	function connect(from: Unit, to: Unit) {
		const issue = wire(layout, from, to);
		if (issue) throw new Error(issue);
	}
	connect(posts, spare);
	return { site, reader, spare, connect };
}

/** The public rush and two-section tickets read the same posts. A wired
 * spare offers a second pool, and a Filter can skip the headline Call. */
export function deadlineStudy(layout: Layout) {
	roofStudy(layout);
	const { site, reader, spare, connect } = postsReplicas(layout);
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const local = host.site === site.id && host.id !== 'app-7';
		host.operations = setHandler(host, 'feed', local);
		if (!local) continue;
		connect(host, reader);
		host.programs = { ...host.programs, feed: directBriefing.with(0, {
			...directBriefing[0]!, source: 'reader', target: reader.id,
		}) };
		if (host.id === 'app-4') {
			connect(host, spare);
			host.programs = { ...host.programs, feed: roofGrid({
				0: { kind: 'read', direction: 3, source: 'reader', target: reader.id, refusalOnMiss: true },
				4: intake, 5: belt(1), 6: belt(0), 7: { kind: 'read', direction: 0, source: 'reader', target: spare.id },
				9: belt(0), 10: belt(1), 13: reply, 14: { ...headlineRequest, found: 1, miss: 2 },
				16: reply, 17: { kind: 'pack', direction: 2 },
				18: belt(1), 22: { kind: 'read', direction: 1, source: 'headline-replica' },
			}, extended) };
		}
	}
	return layout;
}

export function rolloutStudy(layout: Layout, pilot: string) {
	const { site, reader, spare, connect } = postsReplicas(layout);
	const pilotGateway = layout.cables.find(cable => cable.to === pilot &&
		layout.units.some(unit => unit.id === cable.from && unit.role === 'gateway'))?.from;
	const bank = new Set(layout.cables.filter(cable => cable.from === pilotGateway).map(cable => cable.to));
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const local = host.site === site.id;
		host.operations = setHandler(host, 'feed', local);
		if (!local) continue;
		connect(host, reader);
		if (bank.has(host.id)) connect(host, spare);
		const pilotFit = host.id === pilot;
		const feed = pilotFit ? lookupGrid('writer', 'reader', false, host.roofSize)
			: lookupGrid('reader', undefined, false, host.roofSize);
		host.programs = { ...host.programs, feed: feed.with(0, {
			...feed[0]!, target: reader.id, ...(pilotFit ? { refusalOnMiss: true } : {}),
		}) };
	}
	return layout;
}
