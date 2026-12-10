import { redirect } from '@sveltejs/kit';
import type { Tier } from './runtime';

export const difficulties = ['New Grad', 'Junior', 'Mid-level', 'Senior', 'Staff'] as const;
export const tierSlug = (tier: Tier) => tier.toLowerCase().replace(' ', '-');
export const tierAvailable = (tier: Tier) => tier === 'New Grad';
export const tierDesk = (tier: Tier) => '/?desk=contracts#' + tierSlug(tier);

export function requireAvailableTier(tier: Tier) {
	if (!tierAvailable(tier)) redirect(307, tierDesk(tier));
}
