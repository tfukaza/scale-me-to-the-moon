import { steps } from './machine-families.json';
import { stackNames, type StackArt } from '../technologies';
export { stackArt, stackNames, type StackArt } from '../technologies';

export function isStackArt(art: string | undefined): art is StackArt {
	return art !== undefined && Object.hasOwn(stackNames, art);
}

const tierPitch: Partial<Record<StackArt, number>> = steps;

export function stackRise(art: StackArt) {
	return tierPitch[art] ?? 0;
}

export function stackTiers(art: StackArt) {
	return stackRise(art) ? 4 : 1;
}
