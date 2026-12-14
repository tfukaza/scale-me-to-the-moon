import { transactionLessons } from './depth-transactions/lessons';
import { capacityLessons } from './depth-capacity-lessons';
import { transferLessons } from './depth-transfer-lessons';
import { attach, install } from './equipment';
import { lab, node, policy, wire, type Lesson, type LessonHandoff } from './lesson-design';
import { capacityField, recipeControl } from './workshop-design';

export const labLessons: Readonly<Record<string, Lesson>> = {
	...transactionLessons,
	...capacityLessons,
	...transferLessons,
	'survivor-capacity': {
		...lab('Find the survivor’s bottleneck',
			'Every seat-map read uses both an app slot and a database slot. After a failure, the surviving app receives more requests. Scaling that app can leave the shared database as the next queue.',
			'Two connected apps serve the same 120 reads per second. Each app is taken offline in turn. Compare the worst case and the total lease.',
			'Capacity per machine', ['Apps 1× · storage 1×', 'Apps 2× · storage 1×', 'Apps 2× · storage 2×'],
			'Worst-case timely reads (%)',
			'The app-only upgrade increases the bill while storage still delays the reader. The last design clears both queues. A third app is another way to distribute the surviving load.',
			'Inspect the first missed reader and the hourly lease. Decide where the next unit of capacity will help.',
			(board, i) => {
				for (const app of board.nodes.filter(station => station.tool === 'app')) app.level = i ? 2 : 1;
				node(board, 'db').level = i === 2 ? 2 : 1;
			}),
		comparison: [
			{ metric: 'Worst-case timely reads (%)', label: 'Timely reads', unit: '%' },
			{ metric: 'Installed lease ($/hr)', label: 'Lease', unit: '/hr' },
		],
	},
	'lose-an-app': lab('Scale up or add a second app?',
		'Scaling up Node.js gives one process more capacity. Scaling out lets NGINX send requests to another app after an instance fails, provided the survivor can handle the load.',
		'Both designs lease two app capacity units and use the same PostgreSQL primary. Each run removes a serving app.',
		'App placement', ['One 2× app', 'Two 1× apps'], 'Qualified fault cases (%)',
		'One large app loses all of its capacity in the fault. With two apps, the survivor can still query the shared primary. A database outage is a separate failure case.',
		'Build a second Node.js app. Wire NGINX to the spare and wire the spare to PostgreSQL, then measure both outage cases.',
		(board, i) => {
			if (!i) {
				node(board, 'app').level = 2;
				return;
			}
			const spare = install(board, 'app', 460, 370);
			attach(board, node(board, 'gateway'), spare);
			attach(board, spare, node(board, 'db'));
		}),
};

export const labHandoffs: Readonly<Record<string, LessonHandoff>> = {
	'three-tier-blog': { tool: 'db', field: recipeControl('blog-schema-design','index') },
	'blog-schema-design': { tool: 'db', field: recipeControl('blog-schema-design','layout') },
	'blog-author-rename': { tool: 'db', field: recipeControl('blog-schema-design','layout') },
	'firewall-rules': { tool: 'gateway', field: recipeControl('firewall-rules', 'filter') },
	'market-day-policy': { tool: 'app', field: 'write' },
	'edge-opening': { tool: 'cdn', field: recipeControl('edge-opening', 'assets') },
	'edge-ticket': { tool: 'app', field: recipeControl('edge-ticket', 'publish') },
	'edge-cdn': { tool: 'app', field: recipeControl('edge-cdn', 'publish') },
	'buffer-admission': { tool: 'app', field: recipeControl('buffer-admission', 'mode') },
	'upload-status': { tool: 'fiber', field: recipeControl('upload-status','poll') },
	'async-receipt': { tool: 'app', field: recipeControl('async-receipt', 'transport') },
	'worker-ack': { tool: 'queue', field: 'ack' },
	'dead-letters': { tool: 'queue', field: 'deliveries' },
	'network-bandwidth': { tool: 'fiber', field: recipeControl('network-bandwidth', 'bandwidth') },
	'server-queue': { tool: 'fiber', field: recipeControl('send-buffer', 'buffer') },
	'packet-budget': { tool: 'fiber', field: recipeControl('network-bandwidth', 'bandwidth') },
	'auction-night-check': { tool: 'db', field: 'check' },
	'auction-night-queue': { tool: 'app', field: 'queue' },
	'auction-night-closing': { tool: 'db', field: 'closing' },
	'lose-an-app': { tool: 'gateway' },
	'survivor-capacity': { tool: 'app', field: capacityField },
};
