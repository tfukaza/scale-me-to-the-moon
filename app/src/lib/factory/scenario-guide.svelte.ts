export interface GuideCue {
	id: string;
	anchor: string;
	text: string;
	destination?: string;
	continueLabel?: string;
}

export function cue(id: string, anchor: string, text: string, continueLabel?: string): GuideCue {
	return { id, anchor, text, continueLabel };
}

interface GuideProgress {
	completed: string[];
	hidden: boolean;
}

export interface GuideMenu {
	readonly toggleLabel: string;
	toggle(): void;
	replay(): void;
}

export function scenarioGuide(scenarioId: () => string | undefined, next: (done: (id: string) => boolean) => GuideCue | undefined) {
	const empty = (): GuideProgress => ({ completed: [], hidden: true });
	const records = new Map<string, GuideProgress>();
	const key = (id: string) => 'moon-scenario-guide-v1:' + id;
	let loaded = $state<string>();
	let progress = $state.raw(empty());
	const pending = $derived(loaded && loaded === scenarioId()
		? next(id => progress.completed.includes(id))
		: undefined);
	const current = $derived(progress.hidden ? undefined : pending);

	$effect(() => {
		const id = scenarioId();
		loaded = id;
		if (!id) return;
		let saved = records.get(id);
		if (!saved) {
			try {
				const stored = JSON.parse(localStorage.getItem(key(id)) ?? 'null');
				if (Array.isArray(stored?.completed))
					saved = { completed: stored.completed.filter((item: unknown) => typeof item === 'string'), hidden: stored.hidden === true };
			} catch { /* A guide still works without storage. */ }
		}
		progress = saved ?? empty();
	});

	function save(value: GuideProgress) {
		if (!loaded || loaded !== scenarioId()) return;
		progress = value;
		records.set(loaded, value);
		try { localStorage.setItem(key(loaded), JSON.stringify(value)); } catch { /* Storage is optional. */ }
	}

	const menu: GuideMenu = {
		get toggleLabel() {
			return progress.hidden ? 'Show scenario hints' : 'Hide scenario hints';
		},
		toggle() { save({ ...progress, hidden: !progress.hidden }); },
		replay() { save({ completed: [], hidden: false }); },
	};

	return {
		menu,
		get current() { return current; },
		complete(id: string) {
			if (!progress.completed.includes(id)) save({ ...progress, completed: [...progress.completed, id] });
		},
	};
}
