import type { FiniteRun } from '../engine/finite-run';
import { LockTable } from './locks';
import { RowStore, rowReadBaseMs as setupMs, rowScanMs as rowMs, type Equality, type Value } from './rows';

export type TableRow = { id: number; saved: number; cargo: string; [key: string]: Value };
export type TableBatch = { start: number; end: number; examined: number; rows: readonly TableRow[] };
type Ready = (batch: TableBatch) => void;
type Done = (examined: number, rows: readonly TableRow[]) => void;

const order = [{ field: 'saved', descending: true }, { field: 'id', descending: true }] as const;

/** One FIFO disk. A read sees the committed rows when it gets the disk,
 * including a write that finished at that very instant. */
export class QueryTable {
	static readonly setup = setupMs;
	private readonly disk = new LockTable<() => void>();
	private readonly store: RowStore<TableRow>;

	constructor(private readonly run: FiniteRun, initial: readonly TableRow[], index?: string) {
		this.store = RowStore.keyed<TableRow>('id', index === undefined ? undefined : { group: index, order, buckets: 1 }, 1);
		for (const row of initial) this.store.seed(row);
	}

	/** A row registers when its check finishes. Setup and waiting for the disk
	 * do not advance the counter. No per-row clock events are needed. */
	static checkedAt(start: number, count: number, time: number) {
		return Math.floor(QueryTable.checkProgress(start, count, time));
	}

	/** Fractional position of the head, independent of the replay rate. */
	static checkProgress(start: number, count: number, time: number) {
		return Math.min(count, Math.max(0, (time - start - setupMs) / rowMs));
	}

	private enqueue(arrive: number, ready: Ready, serve: (done: Done) => void) {
		const startWork = () => {
			const start = this.run.engine.now;
			serve((examined, rows) => {
				ready({ start, end: this.run.engine.now, examined, rows });
				this.disk.release('disk')?.();
			});
		};
		this.run.schedule(arrive, () => {
			if (this.disk.acquire('disk', startWork)) startWork();
		});
	}

	read(arrive: number, field: string, value: Value | undefined, limit: number, ready: Ready, and?: Equality<TableRow>) {
		this.enqueue(arrive, ready, done => {
			const range = { order, limit: limit || Infinity };
			const match = field === '*' ? and : value === undefined ? undefined : { field, value, and };
			const plan = this.store.read(match ? { ...range, ...match } : range);
			const rows = field !== '*' && value === undefined ? [] : plan.found;
			this.run.schedule(this.run.engine.now + setupMs + rowMs * plan.rows, () => done(plan.rows, rows));
		});
	}

	write(arrive: number, row: TableRow, ready: Ready) {
		this.enqueue(arrive, ready, done => {
			this.store.write(row, false,
				(_, units, finish) => this.run.schedule(this.run.engine.now + units, finish),
				() => done(0, [row]), () => {});
		});
	}
}
