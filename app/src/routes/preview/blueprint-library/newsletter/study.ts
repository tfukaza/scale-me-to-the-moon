import { FeedService, type ReaderExperience } from '$lib/factory/feed-service';
import { crew } from '../pilots';

// First two plans were already published. IDs increase in publication order.
export const plans: Record<number, string> = { 1: 'Moth', 2: 'Kite', 3: 'Comet', 4: 'Wisp' };
const publishers = ['Sol', 'Uma'];
const load = {
	audiences: [2, 2], writers: [0, 1], burst: crew.length,
	profiles: crew.map(p => ({ id: p.id, profile: { maxWaitMs: p.newsletterMs } })),
	duration: 1500, first: 200, spacing: 600, visitsAfter: 40, refreshAfter: 150, deadline: 70, pageSize: 3,
};

interface Copy extends ReaderExperience {
	id: string;
	expectation: string;
	feedback: string;
	mood: ReaderExperience['visit']['mood'];
	name: string;
	limit: number;
	received: readonly number[];
}
interface Edition {
	sent: number;
	expected: readonly number[];
	copies: Copy[];
}

export function compare(inbox: boolean, originals: boolean) {
	const openings = new Map<number, Edition>();
	const authors = publishers.map((_, i) => i);
	const run = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{ input: 'readers', app: 'api', db: 'db', queue: 'queue', worker: 'worker' },
		{
			...load, order: 'revision',
			program: { key: 'revision', distribute: inbox ? authors : [], fetch: originals ? authors : [] },
		},
		0, { list: inbox, above: 0 }, 7143,
		({ packet, sent, received, expected }, experience) => {
			const reader = Number(packet.key);
			let entry = openings.get(sent);
			if (!entry) {
				entry = { sent, expected, copies: [] };
				openings.set(sent, entry);
			}
			const { id, name, newsletterMs } = crew[reader];
			const reply = experience.missing.length ? 'I’m missing ' + plans[experience.missing[0]] + '!'
				: !experience.current ? 'These are out of order.'
				: experience.visit.issue === 'late' ? 'I had to leave before it arrived.' : 'I got all three in time.';
			entry.copies[reader] = {
				...experience, id, name, limit: newsletterMs, received, mood: experience.visit.mood,
				expectation: 'Send the latest three plans within ' + newsletterMs + ' ms.',
				feedback: reply + ' · ' + experience.elapsed + ' ms',
			};
		},
	);
	run.advanceTo(load.duration);
	return [...openings.values()];
}
