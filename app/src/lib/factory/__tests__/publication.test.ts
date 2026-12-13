import { describe, expect, it } from 'vitest';
import { copyLagMs, Publication, type CopyShipment, type PublicationRules } from '../publication';
import type { Machine } from '../topology';

const machine = (id: string, kind: Machine['kind']): Machine => ({ id, label: 'Machine ' + id, kind, x: 0, y: 0, level: 1 });

/** A writer `db` with copies, on a floor where machines can lose power and cables can be cut. */
function setup(rules: PublicationRules, copies: readonly string[] = ['a', 'b']) {
	const down = new Set<string>(), cut = new Set<string>();
	const shipped: CopyShipment[] = [];
	const publication = new Publication(machine('db', 'primary'), copies.map(id => machine(id, 'replica')), rules, {
		down: id => down.has(id),
		cable: (original, peer) => !down.has(original) && !down.has(peer) && !cut.has(peer),
		sent: copy => { shipped.push(copy); },
	});
	/** One round at `at`, then the shipments of that round land. */
	const round = (at: number, mayPromote = true, reachable: (id: string) => boolean = () => true) => {
		const notice = publication.tick(at, mayPromote, reachable);
		for (const copy of shipped) publication.arrive(copy, copy.due);
		shipped.length = 0;
		return notice;
	};
	/** An edit that the client is told about when the rules allow it. */
	const edit = (at: number) => {
		const write = publication.write(publication.writer, at);
		if (write.error || (write.confirmation && !publication.confirm(write.confirmation, at + 12))) return undefined;
		publication.acknowledge(write.version);
		return write.version;
	};
	return { publication, down, cut, shipped, round, edit };
}
const asynchronous = { promote: true, synchronous: false }, synchronous = { promote: true, synchronous: true };

describe('Publication', () => {
	it('shows an edit on a copy a fixed lag after the round that sends it', () => {
		const { publication, shipped } = setup(asynchronous);
		expect([publication.read('db'), publication.read('a')]).toEqual([1, undefined]);
		publication.tick(0, true, () => true);
		expect(shipped).toEqual([
			{ writer: 'db', reader: 'a', sent: 0, due: copyLagMs }, { writer: 'db', reader: 'b', sent: 0, due: copyLagMs },
		]);
		expect(publication.arrive(shipped[0], copyLagMs - 1)).toBe(false);
		expect(publication.arrive(shipped[0], copyLagMs)).toBe(true);
		expect([publication.read('a'), publication.read('b')]).toEqual([1, undefined]);
	});

	it('sends only to copies that lack something, and again after a shipment is lost on the way', () => {
		const { publication, cut, shipped, round, edit } = setup(asynchronous, ['a']);
		round(0);
		publication.tick(1000, true, () => true);
		expect(shipped).toEqual([]);
		expect(edit(1850)).toBe(2);
		publication.tick(2000, true, () => true);
		cut.add('a');
		expect(publication.arrive(shipped[0], shipped[0].due)).toBe(false);
		shipped.length = 0;
		expect(publication.read('a')).toBe(1);
		// Nothing leaves while the cable is cut.
		publication.tick(3000, true, () => true);
		expect(shipped).toEqual([]);
		cut.delete('a');
		round(4000);
		expect(publication.read('a')).toBe(2);
	});

	it('acknowledges an asynchronous edit at once and a synchronous one only when a copy confirms it', () => {
		const loose = setup(asynchronous, ['a']);
		loose.round(0);
		loose.cut.add('a');
		expect(loose.edit(500)).toBe(2);
		expect(loose.publication.read('a')).toBe(1);

		const strict = setup(synchronous, ['a']);
		strict.round(0);
		expect(strict.edit(500)).toBe(2);
		// The copy holds the edit before any shipment carries it.
		expect(strict.publication.read('a')).toBe(2);
		strict.cut.add('a');
		expect(strict.edit(1500)).toBeUndefined();
		expect(strict.publication.acknowledged).toBe(2);
		// The writer holds the edit it could not confirm, and a later one still gets a new version.
		expect(strict.publication.read('db')).toBe(3);
		strict.cut.delete('a');
		expect(strict.edit(2500)).toBe(4);
	});

	it('needs the cable at both ends of a synchronous confirmation', () => {
		const { publication, cut, round } = setup(synchronous, ['a']);
		round(0);
		const write = publication.write('db', 500);
		cut.add('a');
		expect(publication.confirm(write.confirmation!, 512)).toBe(false);
		expect(publication.read('a')).toBe(1);
	});

	it('refuses a synchronous edit with no copy wired, and saves locally while every copy is without power', () => {
		const alone = setup(synchronous, []);
		expect(alone.publication.write('db', 0)).toEqual({ version: 2, error: 'No wired replication peer.' });
		const { publication, down, round } = setup(synchronous, ['a']);
		round(0);
		down.add('a');
		expect(publication.write('db', 500)).toEqual({ version: 2 });
	});

	it('promotes the copy with the newest version that has power and that clients can reach', () => {
		const { publication, down, cut, round, edit } = setup(asynchronous, ['a', 'b', 'c']);
		round(0);
		cut.add('a');
		edit(850);
		round(1000);
		expect([publication.read('a'), publication.read('b'), publication.read('c')]).toEqual([1, 2, 2]);
		down.add('db');
		// Promotion waits until the host allows it, and passes over a copy clients cannot reach.
		expect(round(2000, false)).toBe('');
		expect(round(3000, true, id => id !== 'b')).toBe('Machine c promoted. Former primary fenced.');
		expect(publication).toMatchObject({ writer: 'c', original: 'db', promoted: true, lostEdits: 0 });
		expect(publication.write('db', 3100)).toEqual({ version: 0, error: 'Writer fenced.' });
		// The promoted copy carries the version count on.
		expect(edit(3200)).toBe(3);
	});

	it('does not promote when the rules forbid it, the writer has power or no copy holds the publication', () => {
		const manual = setup({ promote: false, synchronous: false }, ['a']);
		manual.round(0);
		manual.down.add('db');
		expect(manual.round(1000)).toBe('');
		const healthy = setup(asynchronous, ['a']);
		healthy.round(0);
		expect(healthy.round(1000)).toBe('');
		const empty = setup(asynchronous, ['a']);
		empty.cut.add('a');
		empty.round(0);
		empty.down.add('db');
		expect(empty.round(1000)).toBe('');
		expect(empty.publication.promoted).toBe(false);
	});

	it('counts an acknowledged edit the promoted copy never received as lost', () => {
		const { publication, down, round, edit } = setup(asynchronous, ['a']);
		round(0);
		edit(850);
		round(1000);
		// This edit is acknowledged, and the writer loses power before the next round would send it.
		edit(1850);
		down.add('db');
		round(2000);
		expect(publication).toMatchObject({ writer: 'a', lostEdits: 1, acknowledged: 3 });
		expect(publication.read('a')).toBe(2);
	});

	it('loses nothing when every acknowledged edit was confirmed by the copy first', () => {
		const { publication, down, round, edit } = setup(synchronous, ['a']);
		round(0);
		edit(850);
		edit(1850);
		down.add('db');
		round(2000);
		expect(publication).toMatchObject({ writer: 'a', lostEdits: 0 });
		expect(publication.read('a')).toBe(3);
	});

	it('counts a reply from the former writer that arrives after the promotion', () => {
		const { publication, down, round } = setup(asynchronous, ['a']);
		round(0);
		const late = publication.write('db', 1900);
		down.add('db');
		round(2000);
		expect(publication.lostEdits).toBe(0);
		publication.acknowledge(late.version);
		expect(publication.lostEdits).toBe(1);
	});

	it('sends the former writer what the promoted copy holds once it is back, over the same cable', () => {
		const { publication, down, shipped, round, edit } = setup(asynchronous, ['a', 'b']);
		round(0);
		down.add('db');
		round(1000);
		expect(publication.writer).toBe('a');
		edit(1500);
		// While the former writer is without power nothing is sent, and the other copy is left as it was.
		publication.tick(2000, true, () => true);
		expect(shipped).toEqual([]);
		down.delete('db');
		publication.tick(3000, true, () => true);
		expect(shipped).toEqual([{ writer: 'a', reader: 'db', sent: 3000, due: 3000 + copyLagMs }]);
		publication.arrive(shipped[0], shipped[0].due);
		expect([publication.read('db'), publication.read('b')]).toEqual([2, 1]);
		// It stays fenced.
		expect(publication.write('db', 4000).error).toBe('Writer fenced.');
	});

	it('does not send when the host says the cable refused the shipment', () => {
		const publication = new Publication(machine('db', 'primary'), [machine('a', 'replica')], asynchronous, {
			down: () => false, cable: () => true, sent: () => false,
		});
		publication.tick(0, true, () => true);
		expect(publication.arrive({ writer: 'db', reader: 'a', sent: 0, due: copyLagMs }, copyLagMs)).toBe(false);
		expect(publication.read('a')).toBeUndefined();
	});
});
