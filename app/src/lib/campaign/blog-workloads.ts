export const blogProfiles = ['Browse', 'Read surge', 'Small blog import'] as const;

export interface BlogWorkload {
	readonly openingPosts: number;
	readonly authorForPost: (post: number) => number;
	readonly readerCount: number;
	readonly readerTime: (reader: number) => number;
	readonly authorPageEvery: number;
	readonly publishes: number;
	readonly verifyAt: number;
}

const establishedAuthors = (post: number) => post <= 72 ? 1 : post <= 96 ? 2 : 3;
export const blogWorkloads = {
	Browse: {
		openingPosts: 120, authorForPost: establishedAuthors, readerCount: 64,
		readerTime: reader => 50 + reader * 45, authorPageEvery: 4, publishes: 1, verifyAt: 950,
	},
	'Read surge': {
		openingPosts: 120, authorForPost: establishedAuthors, readerCount: 180,
		readerTime: reader => 50 + reader * 4, authorPageEvery: 12, publishes: 1, verifyAt: 1300,
	},
	'Small blog import': {
		openingPosts: 12, authorForPost: post => 1 + (post - 1) % 3, readerCount: 16,
		readerTime: reader => reader < 4 ? 50 + reader * 180 : 1100 + (reader - 4) * 220,
		authorPageEvery: 4, publishes: 34, verifyAt: 950,
	},
} satisfies Record<typeof blogProfiles[number], BlogWorkload>;

export interface BlogRename {
	readonly at: number;
	readonly author: number;
	readonly name: string;
	readonly post: number;
	readonly readsAt: readonly number[];
}

export const blogRename: BlogRename = { at: 1200, author: 1, name: 'Ada Moon', post: 72, readsAt: [1201, 1245, 2050] };

export interface BlogJobCosts {
	readonly publish: (indexed: boolean) => number;
	readonly postPage: (records: number) => number;
	readonly authorPage: (records: number) => number;
	readonly rename: number;
	readonly copyName: number;
}

// Simulated milliseconds applied when work reaches the shared database.
export const blogJobCosts: BlogJobCosts = {
	publish: indexed => 6 + 3 * Number(indexed),
	postPage: records => 3 * records,
	authorPage: records => 3 * (records + 1),
	rename: 3,
	copyName: 6,
};

export interface BlogWorkProfile {
	readonly demand: BlogWorkload;
	readonly costs: BlogJobCosts;
	readonly rename?: BlogRename;
	readonly seed: number;
}
