import { outcomes } from '$lib/game/service/workload';
import type { TableDef } from '$lib/game/resources/statement';

const verbs: readonly string[] = ['select', 'insert', 'apply', 'delete'], flags: readonly string[] = ['true', 'false'], none: readonly string[] = [];

/** The values worth offering for a field a Router's condition tests: the level's endpoints, the verbs, how a query can end, its tables. */
export function routeValues(endpoints: readonly string[], tables: readonly TableDef[]) {
	const names = tables.map(t => t.name);
	return (field: string): readonly string[] =>
		field === 'endpoint' ? endpoints : field === 'verb' ? verbs : field === 'result' ? outcomes : field === 'loaded' ? flags : field === 'table' ? names : none;
}
