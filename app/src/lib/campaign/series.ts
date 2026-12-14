/** Ordered story continuations. IDs and routes remain independent of titles. */
export const series = {
	'Moonrise Publishing': ['blog-data', 'byline'],
	'Moonrise Replication': ['morning-edition', 'breaking-news'],
	'Moonrise Feed': ['reading-list', 'celebrity'],
	'Orbit Books': ['product-catalog', 'marketplace'],
	'Comet Parcel': ['dispatch', 'fulfillment'],
	'Tiny Orbit Search': ['short-links', 'unexpected-query'],
	'Tiny Orbit Scaling': ['sharding', 'hash-ring', 'growing-pains', 'viral-link'],
	'Nova Seat Map': ['app-outages', 'keep-three'],
	'Nova Capacity': ['opening-night', 'room-to-grow'],
} satisfies Record<string, string[]>;

export interface SeriesPart { name: string; part: number; subtitle: string }

export function scenarioTitle(id: string, subtitle: string): {title: string; series?: SeriesPart} {
	for (const [name, ids] of Object.entries(series)) {
		const part = ids.indexOf(id) + 1;
		if (part) return {series: {name, part, subtitle}, title: name + ' · Part ' + part + ' — ' + subtitle};
	}
	return { title: subtitle };
}
