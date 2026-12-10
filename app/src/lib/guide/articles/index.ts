import type { GuideArticle } from '../types';
import { article as apiGateways } from './api-gateways';
import { article as caching } from './caching';
import { article as messageQueues } from './message-queues';
import { article as networkBandwidth } from './network-bandwidth';
import { article as nosqlEventualConsistency } from './nosql-eventual-consistency';
import { article as serverQueues } from './server-queues';
import { article as sqlVsNosql } from './sql-vs-nosql';

export const ALL_ARTICLES: GuideArticle[] = [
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
