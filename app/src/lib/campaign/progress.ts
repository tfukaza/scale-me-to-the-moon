import type { Mission, Settings } from './runtime';
import { initialSettings } from './runtime';

const prefix = 'moon-campaign-v3:';
const memory = new Map<string, string>();
export function read(key: string): string | null {
	try { return localStorage.getItem(prefix + key) ?? memory.get(key) ?? null; }
	catch { return memory.get(key) ?? null; }
}
export function write(key: string, value: string) {
	memory.set(key, value);
	try { localStorage.setItem(prefix + key, value); } catch { /* Keep progress for this visit. */ }
}
export function remove(key: string) {
	memory.delete(key);
	try { localStorage.removeItem(prefix + key); } catch { /* Session-only progress. */ }
}
export function gradedKey(prefix: string, record: 'passed' | 'measurement' | 'baseline', version = 1) {
	return `${prefix}:${record}${version > 1 ? ':v' + version : ''}`;
}
export function savedSettings(mission: Mission, key: string): Settings {
	const settings = initialSettings(mission);
	try {
		const stored = JSON.parse(read(key) ?? '{}');
		for (const dial of mission.dials) if (dial.choices.includes(stored?.[dial.key])) settings[dial.key] = stored[dial.key];
	} catch { /* Start with the recipe's settings. */ }
	return settings;
}
