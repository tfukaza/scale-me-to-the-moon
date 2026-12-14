import { dataDesigns } from './data-designs';
import { chapters } from './chapters';
import { equipment, toolkit, type Installation, type Installed, type Tool } from './equipment';
import { batches, dispatchPolicy } from './job-network';
import type { Dial, Tier } from './runtime';
import { capacityField, evictionEntries, policiesFor, recipeControl } from './workshop-design';
import { labProfiles, type ProfileField as Field, type ProfileFields as Profile } from './lab-profiles';
export { capacityField, recipeControl };

const scalable = new Set<Tool>(['app', 'db', 'replica', 'encode', 'render', 'worker', 'cache', 'dynamo', 'mysql']);
const levels = ['1', '2', '3', '4'];
const capacity: Dial = {
	key: capacityField,
	label: 'Capacity',
	choices: levels,
	choiceLabels: Object.fromEntries(levels.map((level) => [level, level + '×'])),
	help: '',
};

const preferJobClass: Field = {
	key: 'preferred',
	available: (node) => dispatchPolicy(node.settings).discipline !== 'fifo',
};
const dispatch = ['discipline', preferJobClass];
const admission = ['capacity', 'overflow'];

const webCapacity = [capacityField];
const authorRoute: Field = {
	key: 'author',
	available: (node, board) =>
		board.links.some(
			([from, to]) =>
				from === node.id &&
				board.nodes.some((peer) => peer.id === to && (peer.tool === 'cache' || peer.tool === 'replica')),
		),
};
const webServing = { app: [...webCapacity, authorRoute], db: webCapacity };
const midnightDrop = { ...webServing, db: [capacityField, 'maxConnections'], pool: ['connections'], cache: ['ttl', 'writes', 'flush'] };

const jobLane: Field = { key: 'lane', choices: ['All jobs', 'Urgent', 'Routine'] };
const fieldsByScenario: Readonly<Record<string, Profile>> = {
	'agent-platform': {
 fiber:[recipeControl('upload-status','poll'),recipeControl('upload-status','backoff')],
 app:[capacityField,recipeControl('buffer-admission','mode'),{key:'workflow',choices:['Parallel','One at a time']},{key:'tracking',label:'Progress store'}],
 queue:[{key:'lane',choices:['All jobs','Non-routine','Urgent','Routine','Background']},'discipline',{...preferJobClass,choices:['None','urgent','routine']},'ack','deliveries'],
 worker:[capacityField]
 },
	'knowledge-assistant': {
		app: [{ key: 'read', choices: ['Anyone', 'Members', 'Nobody'] }, 'cacheOrder'],
		cache: ['ttl', { key: 'writes', choices: ['Leave copy (write-around)', 'Delete copy (invalidate)'] }],
		index: ['resume'],
	},
	'llm-serving': { queue: [jobLane], worker: [capacityField] },
	guestbook: { app: ['destination'] },
	catalog: { ...webServing, cache: ['eviction'], pool: ['connections', 'waitTimeout'] },
	blog: { ...webServing, cache: ['ttl', 'eviction', 'writes', capacityField] },
	'video-site': {
		app: [capacityField, 'site'], db: [capacityField, 'site'], replica: [capacityField, 'site'],
		cache: ['site'], encode: webCapacity,
	},
	'render-farm': { queue: ['lane'], render: [capacityField, 'first'] },
	'midnight-drop': midnightDrop,
	'on-call': midnightDrop,
	launch: {
		app: [
			...webServing.app, recipeControl('service-growth', 'launch'),
			{ key: recipeControl('warm-capacity', 'minimum'), label: 'Minimum warm instances' },
			recipeControl('warm-capacity', 'provision'),
			recipeControl('reserved-capacity', 'reserved'),
			recipeControl('graceful-drain', 'remove'),
		],
		db: webCapacity,
	},
	premiere: { queue: [...dispatch, ...admission], encode: webCapacity },
	dispatch: { queue: dispatch, worker: webCapacity },
	fulfillment: { app: ['workflow', 'groupBy', 'tracking'] },
	receipts: {
		queue: ['ack', 'deliveries', 'retrySpacing'],
		worker: webCapacity, db: ['dedup'],
	},
	night: {
		gateway: [{
			key: recipeControl('api-gateway', 'route'),
			label: 'Forwarding policy',
			choiceLabels: { 'All traffic to blog': 'First connected service' },
		}, recipeControl('ingress-rate-limit', 'limit')],
		app: [
			'endpoint',
			{ key: 'read', choices: ['Anyone', 'Signed-in users', 'Report worker', 'Report worker for this resource', 'Nobody'] },
			{ key: 'write', choices: ['Anyone', 'Signed-in users', 'Merchants', 'Report worker', 'Listing owner', 'Nobody'] },
		],
	},
	seats: { mysql: ['check', 'owner', 'expiry'] },
	chat: { db: ['cursor', 'group', 'ordered'], worker: ['resume', 'group'], log: ['storage'] },
	indexes: { log: ['storage'], index: ['resume', 'duplicate'] },
	availability: {
		app: [...webServing.app, recipeControl('replica-routing', 'route')],
		cache: ['ttl', 'eviction', 'writes', 'flush'], db: [capacityField, 'commit'], replica: webCapacity,
	},
};

const savedPolicies: Readonly<Record<string, Partial<Record<Tool, readonly string[]>>>> = {
	catalog: { cache: ['ttl'] },
	launch: { cache: ['ttl', 'eviction'] },
	availability: { gateway: ['probe', 'misses', 'successes'], replica: ['promotion'] },
	premiere: { queue: ['ordering'] },
	receipts: { queue: ['ordering','capacity','overflow'] },
};

// Resolve once for the whole scenario. A changing workload affects the measurement,
// never the tools, policy choices or labels available on a given installation.
const campaignEquipment: Partial<Record<string, readonly Tool[]>> = {
 'agent-platform':['fiber','gateway','app','queue','worker','db','cache'],
 'knowledge-assistant':['fiber','app','index','db','cache','log'],
 'llm-serving':['fiber','app','queue','worker'],
 blog: ['fiber','app','db','cache'],
 night: ['fiber','gateway','app','db'],
 premiere: ['fiber','queue','encode','object'],
 seats: ['fiber','app','mysql'],
 receipts: ['fiber','app','queue','worker','db'],
 indexes: ['fiber','app','log','index'],
};

function scenarioProfile(scenario: typeof chapters[number]) {
	const { id, tier, workloads } = scenario;
	const lab = labProfiles[id] ?? dataDesigns.find(entry => entry.profiles[id])?.profiles[id];
	const fields = lab?.fields ?? fieldsByScenario[id];
	if (!fields) throw new Error('Missing inspector profile for ' + id);
	// Keep specialist stores in their own workshops.
	const standard = toolkit(tier).filter(tool => !['mongo','neo','dynamo','cassandra'].includes(tool) || tier === 'Senior' || tier === 'Staff');
	const tools: readonly Tool[] = lab?.tools ?? campaignEquipment[id] ?? (id === 'fulfillment' ? ['db'] : standard);
	const jobClasses = new Set(workloads.flatMap(goal => batches[goal]?.jobs.map(job => job.kind) ?? []));
	return { id, fields, tools, jobClasses };
}

const byGoal = new Map<string, ReturnType<typeof scenarioProfile>>();
for (const scenario of chapters) {
	const profile = scenarioProfile(scenario);
	for (const goal of scenario.workloads) byGoal.set(goal, profile);
}

function profileFor(goal: string) {
	const profile = byGoal.get(goal);
	if (!profile) throw new Error('Missing workshop scenario for ' + goal);
	return profile;
}

export function workshopTools(goal: string, _tier: Tier) {
	return profileFor(goal).tools;
}

export interface InspectorField {
	help?: string;
	key: string;
	label: string;
	value: string;
	choices: readonly { value: string; label: string }[];
	unavailable: boolean;
}
export interface SavedSetting {
	key: string;
	label: string;
	value: string;
	reset: string;
}

export function inspectorSettings(
	id: string,
	tier: Tier,
	node: Installed,
	board: Installation,
	starterLevel = 1,
) {
	const { id: scenario, fields, jobClasses } = profileFor(id);
	const policies = policiesFor(node.tool, tier);
	const full = [...(scalable.has(node.tool) ? [capacity] : []), ...policies];
	const definitions = new Map(full.map((dial) => [dial.key, dial]));
	if (scenario === 'blog' && node.tool === 'cache')
		definitions.set(capacityField, {
			...capacity,
			label: 'Cache entries',
			choiceLabels: Object.fromEntries(
				levels.map((level) => [
					level,
					evictionEntries(Number(level)) + ' entries · $' + equipment.cache.price * Number(level) + '/hr',
				]),
			),
		});
	const refs = fields[node.tool] ?? [];
	const editable: InspectorField[] = [];
	const saved = new Map<string, SavedSetting>();
	for (const ref of refs) {
		const field = typeof ref === 'string' ? { key: ref } : ref;
		const dial = definitions.get(field.key);
		if (!dial) throw new Error('Unknown inspector policy ' + id + '/' + node.tool + '/' + field.key);
		if (field.available && !field.available(node, board)) continue;
		const value =
			field.key === capacityField ? String(node.level) : (node.settings[field.key] ?? dial.defaultWhenMissing ?? dial.choices[0]);
		const options =
			field.key === 'preferred' && jobClasses.size
				? dial.choices.filter((choice) => choice === 'None' || jobClasses.has(choice))
				: (field.choices ?? dial.choices);
		editable.push({
			key: field.key,
			label: field.label ?? dial.label,
			help: dial.help,
			value,
			choices: options.map((value) => ({
				value,
				label:
					field.choiceLabels?.[value] ??
					dial.choiceLabels?.[value] ??
					(field.key === 'preferred' && value !== 'HD' ? value[0].toUpperCase() + value.slice(1) : value),
			})),
			unavailable: !options.includes(value),
		});
	}
	for (const key of savedPolicies[scenario]?.[node.tool] ?? []) {
		const dial = definitions.get(key);
		if (!dial || node.settings[dial.key] === undefined || node.settings[dial.key] === dial.choices[0])
			continue;
		saved.set(dial.key, {
			key: dial.key,
			label: dial.label,
			value: dial.choiceLabels?.[node.settings[dial.key]] ?? node.settings[dial.key],
			reset: dial.choices[0],
		});
	}
	if (
		scalable.has(node.tool) &&
		node.level !== starterLevel &&
		!editable.some((field) => field.key === capacityField)
	)
		saved.set(capacityField, {
			key: capacityField,
			label: capacity.label,
			value: node.level + '×',
			reset: String(starterLevel),
		});
	return { editable, saved: [...saved.values()] };
}

export function setInspectorField(node: Installed, field: InspectorField, value: string) {
	if (!field.choices.some((choice) => choice.value === value)) return false;
	if (field.key === capacityField) node.level = Number(value);
	else node.settings[field.key] = value;
	return true;
}

export function resetSavedSetting(node: Installed, setting: SavedSetting) {
	if (setting.key === capacityField) node.level = Number(setting.reset);
	else delete node.settings[setting.key];
}

/** New machines must run with the settings shown in the inspector, even before the first edit. */
export function initializeSettings(id: string, tier: Tier, node: Installed, board: Installation) {
	for (const field of inspectorSettings(id, tier, node, board).editable) {
		if (field.key !== capacityField) node.settings[field.key] = field.value;
	}
}
