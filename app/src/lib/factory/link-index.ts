import { RowIndex, hash, type Query, type IndexDef } from '../game/resources/rows';
export { partitions } from '../game/resources/rows';
export type StorageFamily = 'Key-value' | 'Indexed SQL';
export const storageFamilyLabels: Record<StorageFamily, string> = {
	'Key-value': 'Key-value (DynamoDB example)',
	'Indexed SQL': 'Indexed SQL (PostgreSQL example)',
};
export const exchangeArt = (family: StorageFamily) => family === 'Indexed SQL' ? 'postgresql' : 'dynamodb';
export type GroupKey = 'Short code' | 'Creator';
export type LinkOrder = 'Creation time' | 'Short code';
export interface LinkLayout {
	partitionCount?: number;
	family: StorageFamily;
	group: GroupKey;
	order: LinkOrder;
	secondary: boolean;
	buckets: 1 | 4;
	capacity: 'Standard' | 'Expanded';
}
export const preset = (family: StorageFamily): LinkLayout => ({
	family, group: 'Short code', order: 'Creation time', secondary: false, buckets: 1, capacity: 'Standard',
});
export type LinkRecord = { code: string; creator: string; created: number; destination: string }
const limit = 10;
export const otherGroup = (group: GroupKey): GroupKey => group === 'Creator' ? 'Short code' : 'Creator';
const newest = (a: LinkRecord, b: LinkRecord) => b.created - a.created || a.code.localeCompare(b.code);
export function keepNewest(items: LinkRecord[], item: LinkRecord) {
	let at = 0;
	while (at < items.length && newest(items[at], item) < 0) at++;
	if (at >= limit) return;
	items.splice(at, 0, item);
	if (items.length > limit) items.pop();
}

export const newestOrder = [{ field: 'created', descending: true }, { field: 'code' }] as const;
export function linkIndexDef(group: GroupKey, layout: Readonly<LinkLayout>): IndexDef<LinkRecord> {
	return { partitionCount: layout.partitionCount, id: 'code', group: group === 'Short code' ? 'code' : 'creator',
		order: layout.order === 'Creation time' ? newestOrder : [{ field: 'code' }],
		buckets: group === 'Creator' ? layout.buckets : 1 };
}
export function linkQuery(operation: 'Redirect' | 'Creator page', value: string): Query<LinkRecord> {
	return operation === 'Redirect' ? { field: 'code', value, order: [], limit: 1 }
		: { field: 'creator', value, order: newestOrder, limit };
}
export class LinkIndex {
	private readonly index: RowIndex<LinkRecord>;
	constructor(readonly group: GroupKey, layout: Readonly<LinkLayout>) {
		this.index = new RowIndex(linkIndexDef(group, layout));
	}
	partition(row: LinkRecord) { return this.index.partition(row); }
	add(row: LinkRecord) { this.index.add(row); }
	read(operation: 'Redirect' | 'Creator page', key: string) { return this.index.read(linkQuery(operation, key)); }
}

export function sampleKey(layout: LinkLayout, row: LinkRecord) {
	if (layout.group === 'Short code') return row.code;
	const parts = [row.creator];
	if (layout.buckets === 4) parts.push('bucket ' + (hash(row.code) % 4 + 1));
	if (layout.order === 'Creation time') parts.push(String(row.created));
	parts.push(row.code);
	return parts.join(' / ');
}
