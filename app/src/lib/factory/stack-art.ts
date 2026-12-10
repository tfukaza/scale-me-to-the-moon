import type { Kind } from './topology';

import { stackNames, type StackArt } from '../technologies';
export { stackArt, stackNames, type StackArt } from '../technologies';

export const publishingArt: Partial<Record<Kind, StackArt>> = {
	app: 'nodejs', router: 'frr', balance: 'nginx', cache: 'redis', primary: 'postgresql', replica: 'postgresql-replica', report: 'clickhouse', counter: 'celery',
};

export function isStackArt(art: string | undefined): art is StackArt {
	return art !== undefined && Object.hasOwn(stackNames, art);
}

export function stackLabel(label: string, art?: string) {
	if (!isStackArt(art) || label.includes(stackNames[art])) return label;
	return label + ' · ' + stackNames[art];
}

export function stackTiers(art: StackArt) {
	return ['nodejs', 'redis', 'postgresql', 'postgresql-replica', 'nginx', 'frr', 'mysql'].includes(art) ? 4 : 1;
}
