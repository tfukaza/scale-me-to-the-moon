// The live campaign's save: which levels are won, and each level's attempt in progress (its seed, the service's
// checkpoint and the journal of changes), so reopening a level resumes the running service where it was.
import type { LiveFloorSave } from '../../game/live/live-floor';

export interface Attempt {
	readonly seed: number;
	readonly save: LiveFloorSave;
}
export interface CampaignSave {
	readonly version: 1;
	completed: string[];
	attempts: Record<string, Attempt>;
}

const storageKey = 'live-campaign';

export function loadCampaign(): CampaignSave {
	try {
		const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(storageKey);
		const parsed = raw ? JSON.parse(raw) : null;
		if (parsed?.version === 1 && Array.isArray(parsed.completed) && parsed.attempts && typeof parsed.attempts === 'object')
			return parsed as CampaignSave;
	} catch {
		// A damaged save starts the campaign over rather than breaking the page.
	}
	return { version: 1, completed: [], attempts: {} };
}

export function storeCampaign(save: CampaignSave) {
	try {
		localStorage.setItem(storageKey, JSON.stringify(save));
	} catch {
		// Storage can be full or unavailable; the run continues unsaved.
	}
}
