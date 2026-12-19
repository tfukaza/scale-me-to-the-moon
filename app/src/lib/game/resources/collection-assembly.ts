import { newestDistinct } from './package-store';

export const resultLabels = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type ResultLabel = (typeof resultLabels)[number];
export type CollectionRecipe = 'newest-posts' | 'launch-briefing';
export type CollectionSlot = 'posts' | 'additionalPosts' | 'headline';

export interface CollectionFitting {
	readonly recipe: CollectionRecipe;
	readonly inputs: Readonly<Partial<Record<CollectionSlot, ResultLabel>>>;
}

export interface HeadlineEdition {
	readonly dataset: string;
	readonly version: number;
	readonly deleted: boolean;
	readonly recoveryEpoch?: number;
}

export type CollectionProduct =
	| { readonly kind: 'post-page'; readonly posts: readonly number[] }
	| { readonly kind: 'briefing'; readonly posts: readonly number[]; readonly headline: HeadlineEdition };
export type CollectionResult = CollectionProduct | { readonly kind: 'headline'; readonly headline: HeadlineEdition };
export type ResultManifest = Partial<Record<ResultLabel, { readonly value: CollectionResult; readonly source: string }>>;

interface Slot {
	readonly key: CollectionSlot;
	readonly name: string;
	readonly kind: CollectionResult['kind'];
	readonly optional?: boolean;
}

const postSlots: readonly Slot[] = [
	{ key: 'posts', name: 'Posts', kind: 'post-page' },
	{ key: 'additionalPosts', name: 'Additional posts', kind: 'post-page', optional: true },
];

export const collectionRecipes: Record<CollectionRecipe, {
	readonly title: string;
	readonly slots: readonly Slot[];
	readonly output: CollectionProduct['kind'];
}> = {
	'newest-posts': { title: 'Newest posts', slots: postSlots, output: 'post-page' },
	'launch-briefing': {
		title: 'Launch briefing',
		slots: [...postSlots, { key: 'headline', name: 'Headline', kind: 'headline' }],
		output: 'briefing',
	},
};

export const resultNames = { 'post-page': 'Post page', headline: 'Headline edition', briefing: 'Launch briefing' } as const;
export const newestPostCount = 3;

export interface SlotObservation {
	readonly key: CollectionSlot;
	readonly label?: ResultLabel;
	readonly input?: NonNullable<ResultManifest[ResultLabel]>;
	readonly status: 'unbound' | 'missing' | 'accepted' | 'wrong-type';
}

export interface CollectionAssemblyVisit {
	readonly recipe: CollectionRecipe;
	readonly slots: readonly SlotObservation[];
	readonly output?: CollectionProduct;
	readonly outputLabel?: ResultLabel;
	readonly error?: string;
}

export function stampCollectionResult(manifest: ResultManifest, label: ResultLabel, value: CollectionResult, source: string) {
	if (manifest[label]) return 'Result ' + label + ' was already produced by ' + manifest[label].source + '.';
	manifest[label] = { value, source };
}

/** A fitted press reads only the labels which this ticket actually acquired.
 * An empty returned page is still a Post page. */
export function assembleCollection(fitting: CollectionFitting, manifest: ResultManifest): CollectionAssemblyVisit {
	const { recipe, inputs } = fitting;
	const slots: SlotObservation[] = [];
	const posts: number[] = [];
	let headline: HeadlineEdition | undefined, error: string | undefined;
	for (const slot of collectionRecipes[recipe].slots) {
		const label = inputs[slot.key], input = label && manifest[label];
		if (!label) {
			slots.push({ key: slot.key, status: 'unbound' });
			if (!slot.optional) error ??= 'Bind ' + slot.name + ' to a ' + resultNames[slot.kind] + '.';
		} else if (!input) {
			slots.push({ key: slot.key, label, status: 'missing' });
			error ??= slot.name + ' needs result ' + label + ', but it did not arrive.';
		} else if (input.value.kind !== slot.kind) {
			slots.push({ key: slot.key, label, input, status: 'wrong-type' });
			error ??= slot.name + ' expects ' + resultNames[slot.kind] + '. ' + label + ' carries ' + resultNames[input.value.kind] + '.';
		} else {
			slots.push({ key: slot.key, label, input, status: 'accepted' });
			if (input.value.kind === 'post-page') posts.push(...input.value.posts);
			else if (input.value.kind === 'headline') headline = input.value.headline;
		}
	}
	if (error) return { recipe, slots, error };
	const page = newestDistinct(posts, newestPostCount);
	const output: CollectionProduct = headline ? { kind: 'briefing', posts: page, headline } : { kind: 'post-page', posts: page };
	return { recipe, slots, output };
}
