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
const appStorage = { key: 'schemaStore', label: 'Publishing store' };
const blogIndex = recipe('blog-schema-design', 'index');
const blogLayout = recipe('blog-schema-design', 'layout');
const blogCopies = recipe('blog-author-rename', 'copies');
const documents = { key: blogLayout, choices: ['MongoDB references', 'MongoDB embedded author'], label: 'Author data' };
const packetLink = recipe('network-bandwidth', 'bandwidth');
const packetBuffer = recipe('send-buffer', 'buffer');
const packetDepth = recipe('server-queue', 'depth');
const packetThreads = recipe('cpu-contention', 'threads');

export const labProfiles: Readonly<Record<string, LabProfile>> = {
	'three-tier-blog': { tools: [...stack, 'mongo'], fields: { app: [appStorage], db: [blogIndex], mongo: [blogIndex] } },
	'blog-schema-design': {
		tools: [...stack, 'mongo'], fields: { app: [appStorage], db: [blogIndex], mongo: [documents, blogIndex] },
	},
	'blog-author-rename': {
		tools: [...stack, 'mongo'], fields: {
			app: [appStorage], db: [blogIndex], mongo: [documents, blogIndex, {
				key: blogCopies, available: node => node.settings[blogLayout] === 'MongoDB embedded author',
			}],
		},
	},
	'firewall-rules': { tools: ['fiber', 'gateway', 'app'], fields: { gateway: [recipe('firewall-rules', 'filter')], app: ['marketRoutes'] } },
	// The gateway and listener choices from the first goal carry over unchanged; this goal teaches permissions.
	'market-day-policy': { tools: stack, fields: { app: [
		{ key: 'read', choices: protectedReads }, { key: 'write', choices: listingEdits },
	], db: [{ key: 'ownershipCheck', label: 'Check listing owner',
		choiceLabels: { 'At admission': 'When the request arrives', 'At commit': 'In the database write' } }] } },
	'edge-ticket': { tools: edge, fields: { cdn: [recipe('edge-ticket', 'assets')] } },
	'edge-cdn': { tools: edge, fields: { cdn: [recipe('edge-cdn', 'assets')] } },
	'buffer-admission': { tools: upload, fields: { app: [recipe('buffer-admission', 'mode')] } },
	'async-receipt': { tools: upload, fields: { app: [recipe('async-receipt', 'transport'), recipe('async-receipt', 'mode'), recipe('async-receipt', 'cleanup')] } },
	'worker-ack': { tools: writes, fields: { queue: ['ack'], db: ['dedup'] } },
	'dead-letters': { tools: writes, fields: { queue: ['deliveries', 'ack', 'retrySpacing'], db: ['dedup'] } },
	'network-bandwidth': { tools: packets, fields: { fiber: [packetLink], app: [packetThreads] } },
	'server-queue': { tools: packets, fields: { fiber: [packetLink, packetBuffer], app: [packetDepth, packetThreads] } },
	'packet-budget': { tools: packets, fields: { fiber: [packetLink, packetBuffer], app: [packetDepth, packetThreads] } },
	'shared-workers-opening': {
		tools: ['fiber','app','encode'], fields: { app: [recipe('shared-workers','pool')], encode: [recipe('shared-workers','slots'), recipe('shared-workers','allocation')] },
	},
	'shared-workers': {
		tools: ['fiber', 'app', 'encode'], fields: {
			app: [recipe('shared-workers', 'pool')],
			encode: [recipe('shared-workers', 'slots'), recipe('shared-workers', 'allocation')],
		},
	},
	'auction-night-check': { tools: stack, fields: { db: ['check'] } },
	'auction-night-queue': { tools: stack, fields: { app: ['queue'], db: ['check'] } },
	'auction-night-closing': { tools: stack, fields: { app: ['queue'], db: ['check', 'closing'] } },
	'lose-an-app': { tools: stack, fields: {} },
	'survivor-capacity': { tools: stack, fields: { app: [capacityField], db: [capacityField] } },
};

/**
 * Lab workloads install a fixed set of tools and expose a curated set of controls per tool. Their lessons,
 * guide prompts and measurements were authored for that format, whichever rank the chapter sits in.
 */
export const isLabWorkload = (id: string) => Object.hasOwn(labProfiles, id);
