import type { Socket } from './types';

const names: Record<string, string> = {
	minimum: 'Warm', maximum: 'Limit', extra: 'Extra', lead: 'Early',
	buy: 'Buy', covered: 'Cover', term: 'Term', renew: 'Renew',
};

// Dials can move with their machine. Read the fitted policy field rather
// than the ordinal in the board's list of controls.
export function dialName(socket: Socket) {
	const part: unknown = 'parts' in socket && Array.isArray(socket.parts) ? socket.parts[0] : undefined;
	return (part && typeof part === 'object' && names[Object.keys(part)[0]]) || socket.title;
}

export const credits = (n: number) => Number(n.toFixed(2)).toLocaleString('en-US');

export function costChange(cost: number, before?: number) {
	if (before === undefined) return '';
	const difference = Number((cost - before).toFixed(2));
	if (!difference) return 'Same cost';
	return (difference < 0 ? 'Saved ' : 'Added ') + credits(Math.abs(difference)) + ' cr';
}
