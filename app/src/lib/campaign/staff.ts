// Staff: capacity is a budget decision. Demand rises and falls through the day, spikes when news breaks and keeps
// running while machines restart. Each level asks how much to keep warm, how much to rent on demand, and what
// that costs.
import type { BuildingRecord, CableRecord, FloorRecord } from '../game/placeables/defs';
import type { RequestClass } from '../game/service/workload';
import type { BuildingType } from '../game/placeables/catalog';
import type { LiveEvent } from '../game/live/timeline';
import type { LiveChapter } from './level';
import { building, cacheAsideCables, cacheAsidePlatform } from '../game/placeables/layouts';

const cable = (id: string, from: string, to: string): CableRecord => ({ id, type: 'cable', from, to });

/** Schematic lookups: crews open a few rockets far more than the rest. */
const lookups = (perSecond: number): RequestClass =>
	({ id: 'lookups', label: 'Schematic lookups', op: 'page', perSecond, sizeMB: 0.1, hot: 0.5, keys: 60, promiseMs: 200 });

const appIds = ['nodejs', 'nodejs-2', 'nodejs-3', 'nodejs-4'];
/** The dock, NGINX, `n` platforms that read through Redis (cache-aside, room for every schematic) and PostgreSQL at `pgTier`. */
function fleet(n: number, pgTier: number): FloorRecord {
	const apps = appIds.slice(0, n).map((id, i) => cacheAsidePlatform(id, 11, -3 * (n - 1) + 6 * i));
	let k = 0;
	const next = () => 'cable-' + ++k;
	return {
		buildings: [building('modem', 'modem', 0, 0), building('nginx', 'nginx', 5, 0), ...apps,
			{ ...building('redis', 'redis', 22, -5), settings: { entries: 64, ttl: 60 } }, building('postgresql', 'postgresql', 22, 3, pgTier)],
		cables: [cable(next(), 'modem', 'nginx'), ...apps.flatMap(a => [cable(next(), 'nginx', a.id), ...cacheAsideCables(a.id, 'redis', 'postgresql').map(c => ({ ...c, id: next() }))])],
	};
}

/** Daytime: demand climbs in steps from `at`, holds, and falls back by `at + dayMs`. */
function day(at: number, dayMs: number, steps: number, factor: number): { at: number; event: LiveEvent }[] {
	const rise = dayMs / 4 / steps;
	return Array.from({ length: steps }, (_, i) => ({
		at: at + i * rise,
		event: { kind: 'burst', factor, forMs: dayMs - 2 * i * rise, label: i ? undefined : 'Day shift starts' } as LiveEvent,
	}));
}

const palette: BuildingType[] = ['nodejs', 'nginx', 'postgresql', 'redis'];
const economy = { startCash: 100, pricePerReply: 0.15, rentScale: 0.2, buildScale: 1 };

export const staff: LiveChapter = {
	id: 'launch-season', rank: 'Staff', title: 'The Launch Season',
	premise: 'Nova crews look up rocket schematics all season. Demand follows the day, spikes with the news and never stops for a restart. Decide what to keep warm and what to rent when you need it.',
	levels: [
		{
			id: 'day-and-night', title: 'Day and night',
			brief: 'Lookups climb from 45 a second at night to about 180 by day. The fleet was sized for the day: three platforms that sit idle and charge rent all night, when the store loses money. An autoscaled platform adds performance levels as it gets busy and gives them back when it is quiet. Levels it adds are rented on demand at one and a half times the price. Keep 95% on time and never lose money.',
			hints: ['Select a server platform and raise its autoscale maximum. Its performance setting is the least it keeps; the maximum is the most it may rent.',
				'Remove the platforms you no longer need.'],
			start: fleet(3, 2),
			palette,
			autoscale: true,
			workload: [lookups(45)],
			timeline: { loopMs: 6000, events: day(1500, 3500, 3, 2) },
			economy: { ...economy, rentScale: 0.14 },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 6500,
		},
		{
			id: 'the-announcement', title: 'The announcement',
			brief: 'Every few seconds Nova announces a launch, and lookups jump fourfold at once. A new performance level takes 0.6 s to warm up, so a platform that waits for the rush to scale answers late until it is ready. Keep enough capacity warm to meet the jump, and still never lose money.',
			hints: ['Raise the performance level the platform always keeps: warm capacity answers at once.', 'Or keep a second platform warm and let the autoscaler handle what is left.'],
			start: { ...fleet(1, 2), buildings: fleet(1, 2).buildings.map(b => b.id === 'nodejs' ? { ...b, settings: { level: 1, autoscale: 4 } } : b) },
			palette,
			autoscale: true,
			scaleWarmMs: 600,
			workload: [lookups(50)],
			timeline: { loopMs: 4000, events: [{ at: 1500, event: { kind: 'burst', factor: 4, forMs: 1200, label: 'Nova announces a launch' } }] },
			economy,
			meters: { windowMs: 4000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 4500,
		},
		{
			id: 'scale-out-and-up', title: 'Scale out and up',
			brief: 'Day and night again, and now restarts: a kernel patch restarts the first platform every afternoon, and any platform can restart at random for 0.4 s. One autoscaled platform is cheap until it restarts and takes every lookup with it. Spread warm capacity over more than one platform, let them scale, and keep the store paying for itself.',
			hints: ['Two platforms behind NGINX survive a restart; each can autoscale.', 'Spare warm capacity costs rent all night; on-demand performance levels cost more but only by day.'],
			start: { ...fleet(1, 2), buildings: fleet(1, 2).buildings.map(b => b.id === 'nodejs' ? { ...b, settings: { level: 2, autoscale: 4 } } : b) },
			palette,
			autoscale: true,
			scaleWarmMs: 400,
			workload: [lookups(45)],
			timeline: {
				loopMs: 6000,
				events: [...day(1500, 3500, 3, 2), { at: 3000, event: { kind: 'outage', target: 'nodejs', forMs: 400, label: 'A kernel patch restarts Server platform' } }],
				random: { afterMs: 500, meanGapMs: 2500, table: appIds.map(target => ({ weight: 1, event: { kind: 'outage', target, forMs: 400, label: 'Server platform restarts' } as LiveEvent })) },
			},
			economy: { ...economy, rentScale: 0.14, pricePerReply: 0.18 },
			meters: { windowMs: 2000 },
			goals: [{ meter: 'uptime', atLeast: 90 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 6500,
		},
	],
};
