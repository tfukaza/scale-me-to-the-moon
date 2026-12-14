import type { LinkRecord } from './link-index';
export const exchangeWaves = [
	{ pages: false, publishRounds: 1, skew: 0, name: 'Launch day', request: 'Take visitors to the right link within 200 ms.' },
	{ pages: true, publishRounds: 1, skew: 0, name: 'Creator pages', request: 'Show creators their ten newest links within 200 ms.' },
	{ pages: true, publishRounds: 10, skew: 9, name: 'The big publisher', request: 'Launch Desk is flooding the store. Keep creator pages current and redirects fast.' },
] as const;
export const exchangeWinKey = 'moon-campaign-v3:link-exchange:won-v2';
export const intakeSeconds = 16;
export const waveSeconds = intakeSeconds + 2;
export const linkTargets = { deadline: 200, minimum: 95 };
export const creatorName = (n: number) => n === 0 ? 'Launch Desk' : 'Studio ' + n;
export function record(id: number, creator: string, created: number): LinkRecord {
	const code = 'k' + id.toString(36);
	return { code, creator, created, destination: '/story/' + code };
}
export function openingCatalog() {
	return Array.from({ length: 800 }, (_, i) => record(i, creatorName(i % 32), Math.floor(i / 3)));
}
