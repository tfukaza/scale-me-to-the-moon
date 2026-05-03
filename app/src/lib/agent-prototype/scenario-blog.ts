// Blog scenario configuration for the agent prototype.

import type { SimulationConfig } from './AgentSimulation';

export const BLOG_QUERY_POOL = [
	'moonberry', 'pi', 'rocket', 'orbit', 'nebula',
	'pizza', 'cats', 'gardening', 'travel', 'coffee',
] as const;

export const BLOG_SCENARIO: SimulationConfig = {
	posterCount: 2,
	readerCount: 10,
	posterRampSeconds: 5,
	readerRampSeconds: 15,
	readerStartDelay: 6,
	queryPool: BLOG_QUERY_POOL,
};
