import { ActivityLog, HistoryStore } from '../factory/activity-history';
import type { Model } from './experiment';

export const partitioning: Model = settings => {
	const log = new ActivityLog();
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
	return {roles: ['Activity producer'], practice: (_,count) => {
		for (let i = 0; i < count; i++) submit(i * 1000);
		return [matching + '/' + count + ' latest entries found by user'];
	}, step: submit, apply() {}, metrics() {
		return {'Smallest partition (events)':Math.min(...log.snapshot().partitions.map(p => p.end - p.first)),
			'Latest entries found by user':matching};
	}};
};
