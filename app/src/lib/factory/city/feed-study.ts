import { belt, intake, lookupGrid, reply, roofGrid } from '../../game/resources/node-program';
import type { Block } from '../../game/resources/module-grid';
import { fitRoofFootprint, setHandler } from './app-program';
import { wire, type Layout } from './network';
import type { CityWave } from './state';

const readers = ['Jo', 'Sol', 'Rae', 'Bo', 'Nia', 'Eli', 'Tao', 'Ivo'];
const workshops = ['Ada', 'Bea', 'Lin', 'Dev', 'Sam', 'Mika', 'Ari', 'Val'];
const quietReaders = (author: string, count: number) =>
	Array.from({ length: count }, (_, index) => author + ' subscriber ' + (index + 1));
export const feedPilot = 'app';
export const feedInbox = 'chat';

const publications = [
	{ operation: 'message', perSecond: 1, from: 0, until: 8, authors: workshops },
	{ operation: 'message', perSecond: 1, from: 8, until: 9, authors: ['Kit'] },
	{ operation: 'message', perSecond: 1, from: 9, until: 10, authors: ['Ada'] },
	{ operation: 'message', perSecond: 1, from: 10, until: 29 },
] satisfies readonly CityWave[];
const posts = {
	operation: 'feed', perSecond: 18, from: 12, until: 19, promiseMs: 240, readers,
	collection: { sections: 'posts', scope: 'following' },
} satisfies CityWave;

export const audienceTraffic = [...publications, posts];

/** The same subscribers now open two kinds of ticket on the same endpoint.
 * Two of the same 18 visits each second now ask for the headline as well. */
export const audienceFollowUp = [
	...publications,
	{ ...posts, perSecond: 16 },
	{ ...posts, perSecond: 2, promiseMs: 360,
		collection: { sections: 'posts-and-headline', scope: 'following' } },
] satisfies readonly CityWave[];

const inboxCall = { kind: 'read', direction: 3, source: 'chat', target: feedInbox } as const;
const inboxPosts = { ...inboxCall, found: 2, miss: 2, refusalOnMiss: true, resultLabel: 'A' } as const;
const authorQuery = { kind: 'query', direction: 0, audienceAbove: 16 } as const;
const livePosts = { kind: 'read', direction: 0, source: 'writer', found: 1, miss: 1, refusalOnMiss: true, resultLabel: 'B' } as const;
const postInputs = { posts: 'A', additionalPosts: 'B' } as const;
const pagePress = { kind: 'pack', direction: 2, assembly: { recipe: 'newest-posts', inputs: postInputs } } satisfies Block;
const audienceProgram = roofGrid({
	0: inboxPosts, 4: intake, 6: authorQuery, 7: livePosts,
	9: reply, 10: pagePress,
});

export const audienceBriefingSize = { width: 4, height: 5 };
export const audienceBriefingProgram = roofGrid({
	0: inboxPosts, 4: intake, 6: authorQuery, 7: livePosts,
	8: reply, 9: pagePress,
	10: { kind: 'filter', direction: 2, condition: 'headline-requested', found: 1, miss: 2 },
	12: { kind: 'pack', direction: 0, assembly: { recipe: 'launch-briefing', inputs: { ...postInputs, headline: 'C' } } },
	13: reply, 14: belt(1),
	18: { kind: 'read', direction: 1, source: 'headline-replica', found: 0, miss: 0, refusalOnMiss: true, resultLabel: 'C' },
}, audienceBriefingSize);

export function audienceStudy(layout: Layout, round: 1 | 2 = 1) {
	layout.feedAudience = {
		authors: {
			...Object.fromEntries(workshops.map(author => [author, [...readers, ...quietReaders(author, 8)]])),
			Kit: [...readers.filter(reader => reader !== 'Sol'), ...quietReaders('Kit', 249)],
		},
	};
	const inbox = layout.units.find(unit => unit.id === feedInbox)!;
	const sessionGateway = layout.units.find(unit => unit.id !== inbox.id && unit.role === 'chat')!;
	inbox.inboxAudienceMax = 256;
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const servesFeed = host.id === feedPilot || host.id === 'app-2';
		host.operations = setHandler(host, 'feed', servesFeed);
		if (!servesFeed) continue;
		host.level = 3;
		for (const destination of [inbox, sessionGateway]) {
			if (layout.cables.some(lead => lead.from === host.id && lead.to === destination.id)) continue;
			const issue = wire(layout, host, destination);
			if (issue) throw new Error(issue);
		}
		const briefingPilot = host.id === feedPilot && round === 2;
		if (briefingPilot) fitRoofFootprint(layout, host, audienceBriefingSize);
		const feed = briefingPilot ? audienceBriefingProgram : host.id === feedPilot ? audienceProgram
			: lookupGrid('chat').with(0, inboxCall);
		host.programs = { ...host.programs, feed };
	}
	return layout;
}
