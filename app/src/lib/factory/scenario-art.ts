import type { ScenarioType } from '../campaign/chapters';
import type cells from './scenario-cells.json';

type Scenario = { type: ScenarioType; id: string };
type Exhibit = keyof typeof cells;

// Pair each subject with the machinery the player will encounter.
// The cap is the shared marker for a guided scenario across every rank.
const campaigns = {

 'agent-platform':['celery','rabbitmq'],
 'knowledge-assistant':['elasticsearch','nodejs'],
 'returns-desk':['parcel','celery'],
 'llm-serving':['node-server','rabbitmq'],
	'growing-pains': ['pod','postgresql'],
	'overnight-farm': ['ffmpeg','node-server'],
	'release-day': ['nodejs','pod'],
	'second-region': ['client','node-server'],
	'hybrid-migration': ['node-cloud','node-server'],
	marketplace: ['marketplace', 'postgresql'],
	'viral-link': ['redis', 'postgresql'],
	celebrity: ['rabbitmq', 'celery'],
	'second-rush': ['waves', 'pod'],
	'hosting-bill': ['ledger', 'node-server'],
	'live-sports': ['stadium', 'nginx'],
	'render-platform': ['frames', 'blender'],
	'capacity-plan': ['forecast', 'pod'],
	'cloud-migration': ['migration', 'node-cloud'],
	blog: ['newspaper', 'redis'],
	byline: ['postgresql', 'nodejs'],
	night: ['junction', 'nginx'],
	premiere: ['film', 'ffmpeg'],
	seats: ['ticket', 'mysql'],
	'upload-intake': ['upload', 'rabbitmq'],
	'worker-recovery': ['recovery', 'celery'],
	receipts: ['acknowledgement', 'rabbitmq'],
	indexes: ['search', 'elasticsearch'],
	'auction-night': ['auction', 'postgresql'],
} as const satisfies Record<string, readonly [Exhibit, Exhibit]>;

const tutorials = {
	'unexpected-query':'dynamodb','hash-ring':'postgresql',
	'shared-machine': 'ffmpeg',
	'keep-three': 'nodejs',
	'recover-data': 'postgresql',
	'opening-night': 'node-cloud',
	'product-catalog': 'mongodb',
	'history-store': 'cassandra',
	people: 'neo4j',
	'morning-edition': 'postgresql',
	'breaking-news': 'postgresql',
	'short-links': 'dynamodb',
	sharding: 'postgresql',
	'reading-list': 'rabbitmq',
	'first-server': 'nodejs',
	catalog: 'postgresql',
	'blog-data': 'postgresql',
	guestbook: 'sqlite',
	'edge-cdn': 'cloudflare',
	dispatch: 'rabbitmq',
	fulfillment: 'celery',
	'public-market': 'nginx',
	'app-outages': 'nodejs',
	'request-path': 'client',
	'render-farm': 'blender',
	'midnight-drop': 'redis',
	'on-call': 'pgbouncer',
	'room-to-grow': 'pod',
	'buy-or-rent': 'node-cloud',
	'video-site': 's3',
} as const satisfies Record<string, Exhibit>;

function campaign(id: string) {
	if (!Object.hasOwn(campaigns, id)) throw new Error('Missing campaign illustration for ' + id);
	return campaigns[id as keyof typeof campaigns];
}

export function scenarioArt({ type, id }: Scenario) {
	return type === 'Tutorial' ? 'workshop-cap' : campaign(id)[0];
}

export function scenarioMachine({ type, id }: Scenario) {
	if (type !== 'Tutorial') return campaign(id)[1];
	return Object.hasOwn(tutorials, id) ? tutorials[id as keyof typeof tutorials] : 'nodejs';
}

// One thumbnail per campaign stage, chosen from the machinery it teaches.
const stages = {
	'blueprint-depot': 'search',
	'launch-crews': 'mongodb',
	'museum-tickets': 'redis',
	'launch-replays': 'ffmpeg',
	'launch-uplink': 'acknowledgement',
	'review-room': 'blender',
	'two-launch-sites': 'junction',
	'fifth-disk': 'cassandra',
	'assembly-shift': 'pod',
	'launch-control': 'node-cloud',
	'recovery-line': 'recovery',
	'launch-archive': 's3',
	'launch-screenings': 'film',
	'mission-relay': 'cloudflare',
	'nozzle-reservations': 'parcel',
	'control-room': 'celery',
	'flight-computer': 'node-server',
	'fleet-contract': 'ledger',
	moonshot: 'waves',
	'sky-prints': 'frames',
} as const satisfies Record<string, Exhibit>;

export function stageArt(id: string): Exhibit {
	return Object.hasOwn(stages, id) ? stages[id as keyof typeof stages] : 'workshop-cap';
}
