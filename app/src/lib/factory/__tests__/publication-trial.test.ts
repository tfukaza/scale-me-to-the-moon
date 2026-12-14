import { describe, expect, it } from 'vitest';
import { publicationTrial, type PublicationLoad } from '../publication-trial';
import type { Board, Machine } from '../topology';

function trial(load: PublicationLoad[], synchronous = true) {
	const machine = (kind: Machine['kind']): Machine => ({ kind, id: kind, label: kind, level: 1, x: 0, y: 0 });
	const client = machine('client'), app = machine('app'), db = machine('primary'), copy = machine('replica');
	const board: Board = {
		nodes: [client, app, db, copy], links: [['client','app'], ['app','primary'], ['app','replica'], ['primary','replica']],
		authorPrimary: true, replicaShare: 100,
	};
	return publicationTrial({ board, client, app, db, copy, promote: true, synchronous, route: 'public', pause: false, queryCopy: true }, load, 7143);
}

const edit: PublicationLoad = { at: 500, label: 'Edit', action: 'edit' };
const rushed: PublicationLoad = { at: 600, label: 'Rush', action: 'rush', readers: 480 };

describe('Publication trial', () => {
	it('requires the confirmation to cross a working cable even after the edit arrives', () => {
		const model = trial([edit, { at: 856, label: 'Cut', action: 'disconnect' }]);
		model.advanceTo(1200);
		expect(model.metrics()).toMatchObject({ 'Confirmed on two servers': 0, 'Unconfirmed commits': 1, 'Replication lag (ms)': 350 });
	});
	it('counts an acknowledged edit lost if the primary fails in flight', () => {
		const model = trial([edit, { at: 600, label: 'Power loss', action: 'fail' }, { at: 1200, label: 'Recover', action: 'recover' }], false);
		model.advanceTo(1300);
		expect(model.metrics()['Confirmed edits lost']).toBe(1);
	});
	it('gives the same measurements at different playback speeds', () => {
		const full = trial([edit, rushed]), gradual = trial([edit, rushed]);
		full.advanceTo(2000);
		for (let t = 20; t <= 2000; t += 20) gradual.advanceTo(t);
		expect(full.metrics()).toEqual(gradual.metrics());
		expect(full.evidence?.()).toEqual(gradual.evidence?.());
	});
});
