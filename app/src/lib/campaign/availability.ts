import { redirect } from '@sveltejs/kit';
import { standaloneLevelsEnabled } from '../release';
import type { Tier } from './runtime';

export const difficulties = ['New Grad', 'Junior', 'Senior', 'Staff'] as const;
export const tierSlug = (tier: Tier) => tier.toLowerCase().replace(' ', '-');
export const tierAvailable = (tier: Tier) => tier === 'New Grad' || tier === 'Junior';
export const availableDifficulties = difficulties.filter(tierAvailable);
export const tierDesk = (tier: Tier) => '/?desk=contracts#' + tierSlug(tier);

export function requireAvailableTier(tier: Tier) {
	if (!tierAvailable(tier)) redirect(307, tierDesk(tier));
}

export function requireStandaloneLevel(tier: Tier = 'New Grad') {
	if (!standaloneLevelsEnabled) redirect(307, tierDesk(tier));
}
