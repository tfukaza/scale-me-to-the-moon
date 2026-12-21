import type { Row } from '../resources/rows';
import { rowOwner, sameRow, seedRow, type Population, type TableDef } from '../resources/statement';
import type { Trace } from './workload';

/** What the customers remember, as plain data saved with the run. */
export interface UsersState {
	/** Per customer, the slot their next save goes to. */
	next: Record<number, number>;
	/** Per row, the last version a customer was told is saved, the values they saved, and when they were told. */
	known: Record<number, { version: number; values: Row; at: number }>;
}
export const newUsers = (): UsersState => ({ next: {}, known: {} });

/**
 * The customers of a floor. In a table with an owner each customer owns a fixed number of rows, saves into them in
 * turn and reads them back; in a table without one, anyone reads and saves any row. A customer judges a reply by what
 * they asked for and what had been saved before they asked, never by how the floor is built: a save must have been
 * committed, and a read must bring back the row asked for with the values of the last save acknowledged before it was sent.
 */
export class Users {
	constructor(readonly population: Population, readonly state: UsersState = newUsers()) {}

	/** The row customer `user` asks for: of their own in a table with an owner, any row at `share` of the way through one without. */
	keyFor(user: number, save: boolean, table: TableDef | undefined, share: number) {
		if (table && !table.owner) return Math.min(table.rows - 1, Math.floor(share * table.rows));
		return save ? this.saves(user) : this.reads(user, share);
	}
	/** The row customer `user` saves next: their slots in turn, so a table never grows past its rows. */
	saves(user: number) {
		const slot = this.state.next[user] ?? 0;
		this.state.next[user] = (slot + 1) % this.population.slots;
		return user * this.population.slots + slot;
	}
	/** A row of `user`'s own to read: the slot at `share` of the way through theirs. */
	reads(user: number, share: number) {
		return user * this.population.slots + Math.min(this.population.slots - 1, Math.floor(share * this.population.slots));
	}

	/** The request finished. Sets `wrong` on a reply its customer cannot accept, with the reason. */
	observe(t: Trace, table: TableDef | undefined) {
		if (!t.ok || t.user === undefined) return;
		if (table && t.expectedKeys) {
			const result = t.results ?? (t.result ? [t.result] : []);
			if (result.length !== t.expectedKeys.length || result.some((row, i) =>
				row[table.key] !== t.expectedKeys![i] || (t.expectedSeedValues && !sameRow(row, seedRow(table, t.expectedKeys![i], this.population)))))
				t.wrong = 'The reply contained different records than requested.';
			return;
		}
		if (t.body) {
			if (!t.committed) t.wrong = 'The reply came back, but nothing was saved.';
			else if (t.result && Object.keys(t.body).some(field => t.result?.[field] !== t.body?.[field])) t.wrong = 'The save left out a field the customer sent.';
			else if ((this.state.known[t.key]?.version ?? 0) < t.version) this.state.known[t.key] = { version: t.version, values: t.body, at: t.finishedAt ?? t.start };
			return;
		}
		if (!table) return;
		const row = t.result;
		if (!row) return void (t.wrong = 'The reply carried no row.');
		if (row[table.key] !== t.key) return void (t.wrong = 'Asked for ' + table.name + ' ' + t.key + ' and got ' + row[table.key] + '.');
		if (table.owner && row[table.owner] !== rowOwner(this.population, t.key)) return void (t.wrong = 'The row belongs to someone else.');
		// Only a save acknowledged before this read was sent is one its customer could expect to see.
		const stored = this.state.known[t.key], known = stored && stored.at <= t.start ? stored : undefined;
		if (known && t.version < known.version) return void (t.wrong = 'The row came back as it was before the last save.');
		// A newer version than the customer knows of is a save still on its way back to them: nothing to compare it with.
		const expected = stored && t.version === stored.version ? stored.values : known ? undefined
			: t.version <= 1 ? seedRow(table, t.key, this.population) : undefined;
		if (expected && Object.keys(expected).some(field => row[field] !== expected[field])) t.wrong = 'The row came back with different values than were saved.';
	}
}
