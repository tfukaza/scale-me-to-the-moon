import { machineArt, machines, type Kind } from './topology';

import { isStackArt, stackArt, stackTiers } from './stack-art';
import { serviceArt, type ServiceArt } from './service-art';

const serviceSprites = new Map(
	serviceArt.map((art) => [art, { art, motionUrl: '/machines/motion/' + art + '.png', url: '/machines/' + art + '.png', rise: 0 }]),
);

const artNames = new Set((Object.keys(machines) as Kind[]).map(machineArt));
const byArt = new Map(
	[...artNames].map((art) => {
		const count = art === 'client' ? 1 : 4;
		const tierHeight = art === 'primary' || art === 'replica' ? 14 : 13;
		const tiers = Array.from({ length: count }, (_, index) => ({
			art,
			motionUrl: '/machines/motion/' + art + (index ? '-' + (index + 1) : '') + '.png',
			url: '/machines/' + art + (index ? '-' + (index + 1) : '') + '.png',
			rise: index * tierHeight,
		}));
		return [art, tiers] as const;
	}),
);

const stackSprites = new Map(stackArt.map(art => {
	const pitch = art.startsWith('postgresql') || art === 'mysql' ? 14 : 13;
	const tiers = Array.from({ length: stackTiers(art) }, (_, index) => {
		const file = art + (index ? '-' + (index + 1) : '') + '.png';
		return { art, url: '/machines/stack/' + file, motionUrl: '/machines/stack/motion/' + file, rise: index * pitch };
	});
	return [art, tiers] as const;
}));

export const machineSprites = [...[...byArt.values()].flat(), ...serviceSprites.values(), ...[...stackSprites.values()].flat()];

export function machineSprite(kind: Kind, level = 1, art?: ServiceArt) {
	if (art && !isStackArt(art)) return serviceSprites.get(art)!;
	const tiers = art ? stackSprites.get(art)! : byArt.get(machineArt(kind))!;
	const index = Math.max(0, Math.min(tiers.length - 1, Math.floor(level) - 1));
	return tiers[index] ?? tiers[0];
}
