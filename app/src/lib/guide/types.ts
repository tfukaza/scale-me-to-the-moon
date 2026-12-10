export interface GuideArticle {
	id: string;
	title: string;
	category: string;
	/** Short description shown in the article list */
	summary: string;
	practice?: { href: string; label: string };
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
	links?: { href: string; label: string }[];
	tables?: Record<string, GuideTable>;
}

export interface GuideCategory {
	id: string;
	title: string;
	description: string;
}

export const GUIDE_CATEGORIES: GuideCategory[] = [
	{ id: 'databases', title: 'Databases', description: 'How data is stored, queried, replicated, and scaled.' },
	{ id: 'networking', title: 'Networking', description: 'How traffic moves between systems — routing, bandwidth, latency.' },
	{ id: 'scaling', title: 'Scaling', description: 'Vertical vs horizontal scaling, load balancing, and capacity planning.' },
	{ id: 'reliability', title: 'Reliability', description: 'Redundancy, failover, backups, and what happens when things break.' },
	{ id: 'caching', title: 'Caching', description: 'Speeding up reads with in-memory stores — and the tradeoffs.' },
	{ id: 'async', title: 'Async Processing', description: 'Queues, workers, and decoupling slow tasks from the request path.' },
];
