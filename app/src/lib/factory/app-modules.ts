import type { StackArt } from '../technologies';

export interface AppModuleSnapshot {
	readonly id: string;
	readonly art: StackArt;
	readonly status: string;
}

interface StorageModule {
	readonly entries: number;
	readonly open: boolean;
	setOpen(open: boolean): void;
	access(method: 'GET' | 'POST', key: string): 200 | 404 | 503;
}

export const initialRecord = 'opening-post';

class LocalFileStorage implements StorageModule {
	private readonly records = new Set([initialRecord]);

	constructor(public open: boolean) {}

	get entries() { return this.records.size; }
	setOpen(open: boolean) { this.open = open; }

	access(method: 'GET' | 'POST', key: string) {
		if (!this.open) return 503;
		if (method === 'POST') this.records.add(key);
		return this.records.has(key) ? 200 : 404;
	}
}

const storageModules = {
	sqlite: { create: (open: boolean) => new LocalFileStorage(open) },
} satisfies Partial<Record<StackArt, { create(open: boolean): StorageModule }>>;

export interface AppModuleSpec {
	readonly id: string;
	readonly kind: keyof typeof storageModules;
	readonly open: boolean;
}

export class AppModules {
	private readonly installed = new Map<string, { spec: AppModuleSpec; storage: StorageModule }>();

	constructor(specs: readonly AppModuleSpec[]) {
		for (const spec of specs) {
			if (this.installed.has(spec.id)) throw new Error('Duplicate app module: ' + spec.id);
			this.installed.set(spec.id, { spec, storage: storageModules[spec.kind].create(spec.open) });
		}
	}

	storage(id: string) { return this.installed.get(id)?.storage; }

	snapshot(): readonly AppModuleSnapshot[] {
		return Array.from(this.installed.values(), ({ spec, storage }) => ({
			id: spec.id,
			art: spec.kind,
			status: storage.open ? 'File open' : 'File closed',
		}));
	}
}
