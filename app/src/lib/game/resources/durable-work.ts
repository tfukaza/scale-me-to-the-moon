/** Local rows and their unfinished work become visible at one commit boundary.
 * A relay may publish the intent more than once before its completion is saved. */
export class DurableWork<Key, Row, Intent> {
	private readonly rows = new Map<Key, Row>();
	private readonly work = new Map<Key, Intent>();

	get(key: Key) { return this.rows.get(key); }
	pending() { return this.work.entries(); }
	complete(key: Key) { this.work.delete(key); }

	commit(key: Key, row: Row, intent?: Intent) {
		this.rows.set(key, row);
		if (intent !== undefined) this.work.set(key, intent);
	}
}
