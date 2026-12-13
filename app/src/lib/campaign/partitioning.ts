import { HistoryStore, type Activity } from '../factory/activity-history';
import { Log } from '../game/resources/log';
import type { Model } from './experiment';
import { Engine } from '../game/engine/engine';

export const partitioning: Model = settings => {
	const log = new Log<Activity>();
	const history = new HistoryStore();
	let matching = 0;
	function submit(ms: number) {
		const user = 1 + ms / 1000 % 4;
		const id = ms / 1000 + 1;
		const record = { user, id, at:ms / 1000 };
		log.append(record, settings.partition === 'By user' ? user : 0);
		history.write({ ...record, user:settings.row === 'User ID' ? user : id },'QUORUM',record.at);
		const recent = history.read(user,'QUORUM',record.at)?.recent ?? [];
		if (recent[0]?.id === id) matching++;
	}
	// One activity a second: each second of the engine's clock opens with the next one.
	const engine = new Engine<never>({ open: second => { submit(second * 1000); return undefined; }, close() {}, handle() {} }, 7143);
	return {advanceTo: ms => { engine.advanceTo(ms); }, metrics() {
		return {'Smallest partition (events)':Math.min(...log.snapshot().partitions.map(p => p.end - p.first)),
			'Latest entries found by user':matching};
	}};
};
