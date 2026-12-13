/**
 * A retained, partitioned log. Appending never removes a record: each consumer group keeps its own offsets and
 * reads at its own pace, and a record leaves only when it is older than the retention window or its partition
 * is full. `at` and the retention are in the same unit, whichever the model keeps its clock in.
 */
export interface LogRecord {
	readonly id: number;
	readonly at: number;
}
export const consumerGroups = ['history', 'analytics'] as const;
export type ConsumerGroup = typeof consumerGroups[number];
/** How many partitions a log has. One consumer of a group reads one partition at a time. */
export const logPartitions = 2;
const partitions = logPartitions;
const maxRecords = 96;

interface Partition<R> {
	first: number;
	records: R[];
}

export class Log<R extends LogRecord> {
	private readonly logs: Partition<R>[] = Array.from({ length: partitions }, () => ({ first: 0, records: [] }));
	private readonly consumers = {
		history: { offsets: [0, 0], consumed: [0, 0], skipped: 0, next: 0 },
		analytics: { offsets: [0, 0], consumed: [0, 0], skipped: 0, next: 0 },
	};
	online = true;

	constructor(private readonly retention = 20) {}

	/** Drops every record older than the retention window. */
	expire(now: number, onExpire?: (record: R) => void) {
		for (const log of this.logs) {
			let expired = 0;
			while (log.records[expired]?.at <= now - this.retention) {
				onExpire?.(log.records[expired]);
				expired++;
			}
			if (expired) {
				log.records.splice(0, expired);
				log.first += expired;
			}
		}
	}

	/** Appends to the partition `key` maps to. Records with one key stay in order. */
	append(record: R, key: number) {
		if (!this.online) return false;
		const log = this.logs[key % partitions];
		log.records.push(record);
		if (log.records.length > maxRecords) {
			log.records.shift();
			log.first++;
		}
		return true;
	}

	/** `group` reads up to `budget` records from its own offsets, taking turns between partitions. */
	consume(group: ConsumerGroup, budget: number, accept: (record: R) => boolean) {
		if (!this.online) return 0;
		const consumer = this.consumers[group];
		let consumed = 0;
		let idle = 0;
		while (consumed < budget && idle < partitions) {
			const index = consumer.next++ % partitions;
			const log = this.logs[index];
			if (consumer.offsets[index] < log.first) {
				consumer.skipped += Math.max(0, log.first - Math.max(consumer.offsets[index], consumer.consumed[index]));
				consumer.offsets[index] = log.first;
			}
			const record = log.records[consumer.offsets[index] - log.first];
			if (!record || !accept(record)) {
				idle++;
				continue;
			}
			idle = 0;
			consumer.offsets[index]++;
			consumer.consumed[index] = Math.max(consumer.consumed[index], consumer.offsets[index]);
			consumed++;
		}
		return consumed;
	}

	/** Rewinds `group` to the oldest record still retained. */
	replay(group: ConsumerGroup) {
		const consumer = this.consumers[group];
		for (const [i, log] of this.logs.entries()) {
			consumer.skipped += Math.max(0, log.first - Math.max(consumer.offsets[i], consumer.consumed[i]));
			consumer.offsets[i] = log.first;
		}
	}

	retainedIds() { return this.logs.flatMap(log => log.records.map(record => record.id)); }

	snapshot() {
		return {
			retained: this.logs.reduce((count, log) => count + log.records.length, 0),
			partitions: this.logs.map(log => ({ first: log.first, end: log.first + log.records.length })),
			groups: consumerGroups.map(group => {
				const { offsets, skipped } = this.consumers[group];
				const lag = this.logs.reduce((count, log, i) => count + log.first + log.records.length - offsets[i], 0);
				return { group, offsets: [...offsets], lag, skipped };
			}),
		};
	}
}
