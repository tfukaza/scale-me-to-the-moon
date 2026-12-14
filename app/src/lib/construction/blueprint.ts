export interface Blueprint {
	lesson: string;
	pressure: string;
	pieces: string[];
	failure: string;
	evidence: string;
	class: 'direct' | 'compose' | 'missing' | 'special';
}
