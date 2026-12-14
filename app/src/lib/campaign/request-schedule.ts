import type { RunTiming } from './simulation-profile';
import type { RequestSchedule } from '../game/resources/storage-run';

export function storageSchedule({ interval, duration }: RunTiming, spacing: number): RequestSchedule {
	return { interval, duration, spacing, ...storageTraffic };
}
const storageTraffic = { waves: [100, 1600, 3100], count: 12, deadline: 200 } as const;
