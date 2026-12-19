import type { Tier } from './runtime';
const tierSlug = (tier: Tier) => tier.toLowerCase().replace(' ', '-');
export const tierDesk = (tier: Tier) => '/?desk=contracts#' + tierSlug(tier);
