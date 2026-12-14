// The two experiments use the same event identity at the insert boundary.
// Append deliberately gives each individual attempt its own row.
export type InsertKey = 'append' | 'group' | 'once' | 'pair';

export function insertKey(mode: InsertKey, id: number, group: number, target: number, attempt: string | number) {
	switch (mode) {
		case 'once':
			return 'i' + id;
		case 'group':
			return 'g' + group;
		case 'pair':
			return 'p' + id + '/' + target;
		case 'append':
			return 'a' + attempt;
	}
}
