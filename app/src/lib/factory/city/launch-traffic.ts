import type { Layout } from './network';
import { fitPrograms } from './application-roof';
import { upgradeEndpoints } from './endpoint-upgrade';
import { initial, type CityWave } from './state';

export const launchSeconds = 30;
export const stressTrafficRate = 4;

export function stressTraffic(waves: readonly CityWave[], focus: readonly CityWave[] = []) {
	const focused = new Set(focus);
	return waves.map(wave => focused.size && !focused.has(wave) ? wave : {
		...wave,
		perSecond: wave.perSecond * stressTrafficRate,
		rushes: wave.rushes?.map(rush => ({ ...rush, perSecond: rush.perSecond * stressTrafficRate })),
	});
}

/** Launch crews upload films before the public screening. The same audience
 * follows the news, chats and looks for nearby viewing sites throughout. */
export function launchTraffic(layout: Layout, additional: readonly CityWave[] = []): ReturnType<typeof initial> {
	upgradeEndpoints(layout);
	const until = launchSeconds - 1; // Let replies on the wire arrive before close.
	const state = initial(layout, [
		{ operation: 'upload', perSecond: 2, until, rushes: [{ from: 0, until: 1, perSecond: 19 }] },
		{ operation: 'play', perSecond: 16, from: 4, until, rushes: [{ from: 12, until: 20, perSecond: 25 }] },
		{ operation: 'publish', perSecond: 0.2, until },
		{ operation: 'read', perSecond: 17, until },
		{ operation: 'read', perSecond: 6, until },
		{ operation: 'subscribe', perSecond: 1, until },
		{ operation: 'message', perSecond: 1, until },
		{ operation: 'feed', perSecond: 13, until, readers: ['Rae', 'Bo', 'Nia', 'Eli', 'Tao', 'Jo', 'Sol', 'Ivo'], rushes: [{ from: 12, until: 20, perSecond: 11 }] },
		{ operation: 'shorten', perSecond: 0.2, until },
		{ operation: 'redirect', perSecond: 2, until },
		{ operation: 'crawl', perSecond: 0.25, until },
		{ operation: 'location', perSecond: 1, until },
		{ operation: 'nearby', perSecond: 5, until },
		{ operation: 'search', perSecond: 10, until },
		...additional,
	]);
	state.owners = {
		read: 'writer', publish: 'writer', crawl: 'writer',
		shorten: 'links', redirect: 'links',
		message: 'posts', feed: 'posts',
		location: 'locations',
	};
	state.policy.ttl = 1;
	state.filmPickupProfile = { checkEveryMs: 500, checks: 16, dueMs: { Preview: 2500, HD: 10000 } };
	state.screeningProfile = { creators: 12, uploadEveryMs: 110, openAfterMs: 1900, fallbackAfterMs: 5500, rendition: 'Preview',
		pickup: { checkEveryMs: 500, checks: 16, dueMs: { Preview: 5000, HD: 10000 } } };
	if (!layout.appTemplate) {
		const template = { role: 'app', id: '', site: '', online: true, x: 0, y: 0 } as const;
		layout.appTemplate = fitPrograms({ ...template }, state);
	}
	for (const unit of layout.units) fitPrograms(unit, state);
	return state;
}
