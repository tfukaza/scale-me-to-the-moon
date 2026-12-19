import type { StackArt } from '../technologies';

export interface AppModuleSnapshot {
	readonly id: string;
	readonly art: StackArt;
	readonly status: string;
}
