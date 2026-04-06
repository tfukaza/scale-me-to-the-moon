import type { GuideArticle } from '../types';
import { article as apiGateways } from './api-gateways';
import { article as caching } from './caching';
import { article as messageQueues } from './message-queues';
import { article as networkBandwidth } from './network-bandwidth';
import { article as nosqlEventualConsistency } from './nosql-eventual-consistency';
import { article as serverQueues } from './server-queues';
import { article as sqlVsNosql } from './sql-vs-nosql';
// Tutorial series
import { article as tutorial1 } from './scenario-moonberry-pi';
import { article as tutorial2 } from './scenario-basic-blog';
import { article as tutorial3 } from './tutorial-3-caching';
import { article as tutorial4 } from './tutorial-4-load-balancing';
import { article as tutorial5 } from './tutorial-5-database-scaling';
import { article as tutorial6 } from './scenario-blog-platform';
import { article as tutorial7 } from './tutorial-7-analytics';

export const ALL_ARTICLES: GuideArticle[] = [
	// Tutorial (ordered)
	tutorial1,
	tutorial2,
	tutorial3,
	tutorial4,
	tutorial5,
	tutorial6,
	tutorial7,
	// Reference articles
	apiGateways,
	caching,
	messageQueues,
	networkBandwidth,
	nosqlEventualConsistency,
	serverQueues,
	sqlVsNosql,
];

export function getArticle(id: string): GuideArticle | undefined {
	return ALL_ARTICLES.find((a) => a.id === id);
}

export function getArticlesByCategory(category: string): GuideArticle[] {
	return ALL_ARTICLES.filter((a) => a.category === category);
}
