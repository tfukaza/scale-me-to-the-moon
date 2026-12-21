import { aliases, steps } from './machine-families.json';
import { machineArt, machines, type Kind } from '../../game/service/topology';
import { stackArt, stackNames, type StackArt } from '../../game/placeables/technologies';
import { serviceArt, type ServiceArt } from '../../game/placeables/service-art';

const isStackArt = (art: string): art is StackArt => Object.hasOwn(stackNames, art);
/** A product sheet with a tier pitch in the families file has four tiers; any other has one. */
const tierPitch: Partial<Record<StackArt, number>> = steps;
const stackTiers = (art: StackArt) => (tierPitch[art] ? 4 : 1);

// A generic service uses the same physical machine as its named counterpart.
// Keep the installed art id for labels, saved boards and interaction.
const counterparts: Record<string, string> = aliases;
export const kindArt: Partial<Record<string, StackArt>> = {
	broker: 'rabbitmq',
	counter: 'celery',
	encoder: 'ffmpeg',
	report: 'clickhouse',
	object: 's3',
	pooler: 'pgbouncer',
	stream: 'kafka',
	edge: 'cloudflare',
	olap: 'clickhouse',
};

/** Families with no machine sheet: the server platform, PostgreSQL (the vault) and the dock have their own painters. */
const ownPainters = new Set(['nodejs', 'postgresql', 'postgresql-replica', 'client']);

/** The sheets of one art family, a tier each: the animated strip the floor draws a building of that tier with.
 * Empty for a family that has its own painter. */
function register(art: string, count: number) {
	const name = counterparts[art] ?? art;
	if (ownPainters.has(art) || ownPainters.has(name)) return [];
	const dir = isStackArt(name) ? '/machines/stack/' : '/machines/';
	return Array.from({ length: count }, (_, index) => {
		const model = name + (index ? '-' + (index + 1) : '');
		return { art, model, motionUrl: dir + 'motion/' + model + '.png' };
	});
}

/** Where a machine sheet stands. Every 136 px frame draws its base as a 2-tile slab about 4 px thick, centered on
 * column 68. Its top face's side corners sit on row 92, its bottom face's on row 96, and its front corner on row 120,
 * so the bottom face is centered on row 94: 38 px above the frame's bottom edge. Taller tier frames grow upward, so the
 * base keeps that distance from the bottom. A floor without the factory's raised pads stands this point on the
 * building's deck point. */
export const sheetFoot = { x: 68, fromBottom: 38 } as const;

const registry = new Map<string, ReturnType<typeof register>>();
for (const id of new Set((Object.keys(machines) as Kind[]).map(machineArt)))
	registry.set(id, register(id, id === 'client' ? 1 : 4));
for (const id of serviceArt) registry.set(id, register(id, 1));
for (const id of stackArt) registry.set(id, register(id, stackTiers(id)));

/** Every art family the registry knows, including those drawn by their own painters. */
export const spriteFamilies: ReadonlySet<string> = new Set(registry.keys());

/** The sheet a machine draws with at `level`, or undefined when its family has its own painter. */
export function machineSprite(kind: Kind, level = 1, art?: ServiceArt) {
	const tiers = registry.get(art ?? kindArt[kind] ?? machineArt(kind)) ?? [];
	return tiers[Math.max(0, Math.min(tiers.length - 1, Math.floor(level) - 1))];
}
