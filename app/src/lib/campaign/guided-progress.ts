import { gradedKey, read, remove, write } from './progress';
import { rememberWorkshopProgress } from './workshop-progress';
import type { Mission } from './runtime';

export const workshopDesk = '/?desk=contracts#new-grad';
export const workshopSeed = 7143;

export function guidedProgress<T>(mission: Mission | undefined, checkpointVersion = 1) {
	const prefix = mission ? 'exercise:' + mission.id : undefined;
	const key = prefix && prefix + ':walkthrough:v' + checkpointVersion;
	return {
		load(): T | undefined {
			if (!mission || !key) return;
			rememberWorkshopProgress(mission);
			try { return JSON.parse(read(key) ?? 'null') ?? undefined; }
			catch { return undefined; }
		},
		save(progress: T) {
			if (key) write(key, JSON.stringify(progress));
		},
		restart() {
			if (key) remove(key);
		},
		pass() {
			if (mission && prefix) write(gradedKey(prefix, 'passed', mission.gradingVersion), '1');
		},
	};
}
