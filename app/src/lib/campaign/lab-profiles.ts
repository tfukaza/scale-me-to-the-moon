import { chapters } from './chapters';
import type { Installation, Installed, Tool } from './equipment';
import { capacityField, recipeControl as recipe } from './workshop-design';

export type ProfileField = string | {
	key: string;
	label?: string;
	choices?: readonly string[];
	choiceLabels?: Readonly<Record<string, string>>;
	available?: (node: Installed, board: Installation) => boolean;
};
export type ProfileFields = Partial<Record<Tool, readonly ProfileField[]>>;
interface LabProfile {
	tools: readonly Tool[];
	fields: ProfileFields;
}
const stack = ['fiber', 'gateway', 'app', 'db'] as const;
const upload = ['fiber', 'app', 'queue', 'worker'] as const;
const writes = [...upload, 'db'] as const;
const packets = ['fiber', 'app'] as const;
const edge = ['fiber', 'cdn', 'app'] as const;
const protectedReads = ['Anyone', 'Signed-in users', 'Merchants', 'Nobody'];
const listingEdits = ['Anyone', 'Merchants', 'Listing owner', 'Nobody'];

const blogIndex = recipe('blog-schema-design', 'index');
const blogLayout = recipe('blog-schema-design', 'layout');
const blogCopies = recipe('blog-author-rename', 'copies');
const packetLink = recipe('network-bandwidth', 'bandwidth');
const packetBuffer = recipe('send-buffer', 'buffer');
const packetDepth = recipe('server-queue', 'depth');
const packetThreads = recipe('cpu-contention', 'threads');
const publishing: LabProfile = {
 tools: stack, fields: { db: [blogIndex, { key: blogLayout, choices: ['PostgreSQL tables','Copy author name'], choiceLabels: { 'PostgreSQL tables': 'Reference author' } }] },
};

// The palette and controls belong to the scenario, including on direct entry to a later goal.
export const labProfiles: Readonly<Record<string, LabProfile>> = {
	'blog-data': publishing,
	byline: { tools: stack, fields: { db: [...publishing.fields.db!, {
 key: blogCopies, available: node => node.settings[blogLayout] === 'Copy author name',
 }] } },
	'public-market': { tools: stack, fields: {
		gateway: [recipe('firewall-rules', 'filter')],
		app: ['marketRoutes', { key: 'read', choices: protectedReads }, { key: 'write', choices: listingEdits }],
		db: [{ key: 'ownershipCheck', label: 'Check listing owner',
			choiceLabels: { 'At admission': 'When the request arrives', 'At commit': 'In the database write' } }],
	} },
	'edge-cdn': { tools: edge, fields: {
		cdn: [recipe('edge-opening', 'assets')], app: [recipe('edge-ticket', 'publish')],
	} },
	'upload-intake': { tools: writes, fields: { worker:[capacityField],
		fiber: [recipe('upload-status', 'poll'), recipe('upload-status', 'backoff')],
		app: [recipe('buffer-admission', 'mode'), capacityField, recipe('async-receipt', 'transport'), recipe('async-receipt', 'cleanup')],
	} },
	'worker-recovery': { tools: writes, fields: { queue: ['ack'], db: ['dedup'] } },
	'request-path': { tools: packets, fields: { fiber: [packetLink, packetBuffer], app: [packetDepth, packetThreads] } },
	'auction-practice': { tools: stack, fields: { db: ['check'] } },
	'auction-night': { tools: [...stack,'cache'], fields: {cache:['ttl',{key:'writes',choices:['Leave copy (write-around)','Delete copy (invalidate)']}], app: [{key: 'queue', label: 'Group requests by', choiceLabels: {
		'Independent servers':'Request ID', 'One queue':'One group', 'Per auction':'Auction ID', 'Per bidder':'Bidder'
	}}], db: ['check', 'closing'] } },
	'app-outages': { tools: stack, fields: { app: [capacityField], db: [capacityField] } },
};

// Lab measurement and practice rules are independent of the workshop menu.
// Lost acknowledgement uses the lab format only for its second experiment.
const labGoals = new Set(chapters.filter(c => Object.hasOwn(labProfiles, c.id)).flatMap(c => c.workloads));
labGoals.add('dead-letters');
export const isLabWorkload = (id: string) => labGoals.has(id);
