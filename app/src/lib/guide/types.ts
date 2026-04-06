export interface GuideArticle {
	id: string;
	title: string;
	category: string;
	/** Short description shown in the article list */
	summary: string;
	/** Ordered content sections */
	sections: GuideSection[];
}

export interface GuideTable {
	headers: string[];
	rows: string[][];
}

export interface GuideSection {
	heading: string;
	body: string;
	tables?: Record<string, GuideTable>;
}

export interface GuideCategory {
	id: string;
	title: string;
	description: string;
}

export const GUIDE_CATEGORIES: GuideCategory[] = [
	{ id: 'tutorial', title: 'Tutorial', description: 'A step-by-step guide through the blog platform — from a Moonberry Pi to a distributed system. Each level introduces one new backend concept.' },
	{ id: 'scenarios', title: 'Scenario Walkthroughs', description: 'Deep dives into each scenario — the situation, requirements, and why the architecture was designed this way.' },
	{ id: 'databases', title: 'Databases', description: 'How data is stored, queried, replicated, and scaled.' },
	{ id: 'networking', title: 'Networking', description: 'How traffic moves between systems — routing, bandwidth, latency.' },
	{ id: 'scaling', title: 'Scaling', description: 'Vertical vs horizontal scaling, load balancing, and capacity planning.' },
	{ id: 'reliability', title: 'Reliability', description: 'Redundancy, failover, backups, and what happens when things break.' },
	{ id: 'caching', title: 'Caching', description: 'Speeding up reads with in-memory stores — and the tradeoffs.' },
	{ id: 'async', title: 'Async Processing', description: 'Queues, workers, and decoupling slow tasks from the request path.' },
];
