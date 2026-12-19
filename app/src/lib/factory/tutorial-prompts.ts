export type TutorialAction = 'next' | 'skip-controls' | 'cache-trace' | 'author-trace' | 'stale-trace' | 'open-cache' | 'scenarios';
interface Comparison {
	label: string;
	before: string;
	after: string;
}
export interface TutorialMessage {
	selector: string;
	text: string;
	/** Everything the bubble must stay clear of, when the target is one part of a larger thing. */
	anchor?: string;
	destination?: string;
	action?: { id: TutorialAction; label: string };
	extra?: { id: TutorialAction; label: string }[];
	comparison?: Comparison[];
}
