import type { CampaignScript } from './campaign-scripts';
import type { GuidedScript, StoryPage, ScriptedObjective } from './guided-scripts';
import { campaign } from './campaign-brief';

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const start = (title: string, body: string, headers: string[], rows: string[][], decision: string): StoryPage => ({
	title, paragraphs: [body], example: { headers, rows, decision }, action: 'Start goal',
});

function tutorial(opening: StoryPage[], intro: StoryPage[], choice: string, metric: string,
	detail: string, finding: string, takeaway: string): GuidedScript {
	const split = choice === '4';
	const tool = split ? 'db' : 'app';
	const key = 'linkStore';
	const title = split ? 'Divide the writes' : 'Compare confirmation times';
	return {
		opening, lesson: [...opening, ...intro], guideInspector: true, explainSuccess: true,
		objectives: [
			{ id: 'baseline', title: 'Try the current design', detail: 'Select [[Measure]]. Check ' + metric + '.',
				cue: { kind: 'measure' }, done: c => c.passed || !!c.measured },
			...(split ? shardSteps(intro) : [{ id: key, title, detail, intro,
				cue: { kind: 'inspect', point: 'policy:' + key, choice, station: b => b.nodes.find(n => n.tool === tool) },
				done: c => c.passed || c.board.nodes.find(n => n.tool === tool)?.settings[key] === choice } satisfies ScriptedObjective]),
			{ id: 'measure', title: 'Replay the same traffic', detail: 'Select [[Measure]] and compare ' + metric + '.',
				cue: { kind: 'measure' }, done: c => c.passed },
		],
		complete: title,
		finding: () => finding,
		debrief: c => metric + '  ' + (c.metrics[metric] ?? 0).toFixed(1) + '\n\n' + takeaway,
	};
}

function shardSteps(intro:StoryPage[]): ScriptedObjective[] {
	const steps:ScriptedObjective[]=[];
	for(const count of [2,3,4]){
		steps.push({id:'place'+count,title:'Place server '+count,detail:'Build PostgreSQL to give another group of links its own disk.',
			intro:count===2?intro:undefined,cue:{kind:'build',tool:'db',spot:{x:512,y:[64,384,544][count-2]}},
			done:c=>c.passed||c.board.nodes.filter(n=>n.tool==='db').length>=count});
		steps.push({id:'wire'+count,title:'Connect server '+count,detail:'Cable Node.js to the new PostgreSQL so the router can send it requests.',
			cue:{kind:'connect',from:b=>b.nodes.find(n=>n.tool==='app'),to:'db'},
			done:c=>c.passed||c.board.links.filter(([a,b])=>a===c.board.nodes.find(n=>n.tool==='app')?.id && c.board.nodes.some(n=>n.id===b&&n.tool==='db')).length>=count});
	}
	return steps;
}
export const guided: Record<string, GuidedScript> = {
	'follow-link': tutorial([
		page('A URL shortener for film studios',
			'You’re the backend engineer at Tiny Orbit. Studios paste in long trailer addresses and get short URLs like [[tiny.example/k7x]] to print on movie tickets.',
			'Jo scans her ticket. Tiny Orbit looks up k7x and sends her browser to the trailer. That reply is called a [[redirect]].'),
		{ ...page('One link, two readers', 'Studio 29 also has a dashboard listing its newest links. Each publish updates two lookups. The studio checks its list at the end of the day.'),
			tables: { items: [
				{ caption: 'Jo looks up one code', headers: ['Code', 'Destination'], rows: [['k7x', '/story/k7x']] },
				{ caption: 'The editor looks up a studio', headers: ['Creator', 'Newest codes'], rows: [['Studio 29', 'k7x, k71, …']] },
			], takeaway: 'The second lookup is a [[secondary index]]. It groups codes by creator so the editor can find them without knowing the codes.' } },
		page('What holds up the printer?', 'Each ticket waits for Tiny Orbit to confirm its new link. The link has to work before printing starts. Does the printer also need to wait for the studio’s list?',
			'Our PostgreSQL setup updates both lookups together before confirming. That keeps the dashboard current, but the printer waits for both writes.'),
		page('Can the list catch up later?', '[[DynamoDB]] is a managed NoSQL database. It suits requests like Jo’s that supply a known key. Here the app asks for the latest saved destination by code.',
			'The studio list uses a [[global secondary index]], a separate lookup that updates in the background. The printer can start sooner. An editor checking right away might miss the new code.'),
		page('Two practice copies', 'We loaded the same 800 links and both lookups into each database. Node.js uses one store per replay. The timings illustrate the work each design waits for.',
			'In production, switching stores would mean copying the old links, catching up on new ones and checking that both copies agree.'),
		start('The print deadline', 'Confirm at least 95% of publishes within [[60 ms]]. At least 95% of redirects must be correct within [[200 ms]]. The dashboard may catch up later.',
			['Request', 'Needs'], [['Printer', 'Saved code'], ['Jo', 'Destination']],
			'Measure PostgreSQL. Which request keeps the printer waiting?'),
	], [
		page('What can wait?', 'Look at the publish in Last replies. A fast redirect helps Jo, but the printer is still waiting for the studio index. Try letting that update finish in the background.'),
	], 'DynamoDB', 'Publishes within 60 ms (%)',
	'On Node.js set Link storage to [[DynamoDB]]. Let the printer start once the code is saved.',
	'Check the publish time in Last replies. Does the printer need the dashboard update?',
	'The printer could start while the studio index caught up. Jo could still follow the new code. That worked because the editor only checked the list at the end of the day.'),
	'creator-links': tutorial([
		page('Where is my link?', 'Tiny Orbit shortens trailer URLs for movie tickets. Studio 29 just printed a batch with the wrong trailer. Now an editor must verify each new link before printing.',
			'The editor clicks Publish and immediately opens My links. The new code is missing. Yet Jo can already open the trailer with that code.'),
		page('Two views of the same publish', 'DynamoDB has saved the destination. Its studio index can still show the previous list. Given time, the index catches up. This is [[eventual consistency]].',
			'PostgreSQL keeps the index update in the same transaction as the link. The editor waits longer for confirmation, but the next lookup on the primary includes the code.'),
		start('A new approval step', 'The printer can wait while the editor checks the list. At least 95% of publishes, redirects and creator pages must each finish correctly within [[200 ms]].',
			['Check', 'When'], [['Studio list', 'At confirmation'], ['Redirect', 'After saving']],
			'Every new code must be visible at confirmation. Can a later dashboard check hide a delay?'),
	], [
		page('Check the instant that matters', 'Find Creator index at acknowledgement in the results. That check happens as the store confirms the publish. The editor needs both lookups ready at that instant. Which design waits for both?'),
	], 'PostgreSQL', 'Visible at confirmation (%)',
	'On Node.js set Link storage to [[PostgreSQL]]. Wait for the studio index before confirming.',
	'Compare the creator index at acknowledgement with the redirect for that same code.',
	'Waiting for both updates kept the editor’s list current. The studio accepted a slower confirmation to prevent an expensive reprint.'),
	'split-links': tutorial([
		page('The festival rush', 'You run Tiny Orbit, a URL shortener for film studios. Each ticket needs a working trailer link and an editor’s approval. PostgreSQL already keeps the code and studio lookups current.',
			'A film festival signs up dozens of studios. Their printers all request new links in three bursts. Now the editors are waiting for confirmations.'),
		page('One queue for every studio', 'An index helps Jo find a trailer quickly. Each new link still needs two writes. Our single server has to finish every one of them.',
			'A read replica could answer more visitors, but the primary would still handle every publish. What if several servers could each own different links?'),
		start('Keep all three batches moving', 'At least 95% of each request type must finish correctly within [[200 ms]]. Storage can cost up to [[$48/hr]].',
			['Print batch', 'Starts'], [['First', '1 s'], ['Second', '6 s'], ['Third', '11 s']],
			'Measure one server. Can its queue clear between batches?'),
	], [
		page('Give each server a share', 'A [[shard]] owns part of the data. With four shards, four servers can work on different codes at once. The app needs a rule that always sends a code back to its owner.',
			'Each PostgreSQL building is an independent server at $12/hr. We’ll add three and wire them to Node.js. This practice board redistributes links before each run.'),
		{ ...page('Where does k7x live?', 'A [[hash]] turns the key into a repeatable number. Divide it by four and use the remainder, a number from 0 through 3, as the shard number.'),
			code: { caption: 'Use the same rule to save and read', text: 'hash("k7x") = 1842754381\n1842754381 % 4 = 1', takeaway: 'The % operator gives the remainder. Changing the number of shards can change the answer, so a real team must move records carefully.' } },
		{ ...page('One request, one owner', 'When Jo scans tiny.example/k7x, Node.js calculates the same number and asks only shard 1. Follow another code to see how the other servers share the work.'),
			diagram: {
				description: 'Node.js routes k7x to shard 1. Other short codes can reach the other three shards.',
				platforms: [{ x: 0, y: 0, width: 640, height: 320 }],
				nodes: [{ id: 'app', tool: 'app', label: 'Node.js', x: 320, y: 64 },
					...[0,1,2,3].map(i => ({ id: String(i), tool: 'db' as const, label: 'Shard ' + i, x: 80 + 160 * i, y: 240 }))],
				routes: [1,0,2,3].map(i => ({ label: i === 1 ? 'k7x' : 'Other code', path: ['app', String(i)] })),
			} },
		page('What about the dashboard?', 'The creator index has its own routing rule by studio. Saving a link may now involve two servers. We’ve supplied the routing and coordination for this experiment.',
			'In production the team would also need to move existing data safely and check that both lookups still work.'),
	], '4', 'Timely publishes (%)',
	'Connect four servers.',
	'Check the peak queue during the festival rush. How many servers can accept writes?',
	'Different codes reached different servers. The shorter queues let more editors approve tickets on time.'),
};
export const campaigns: Record<string, CampaignScript> = {
	'big-publisher': campaign({
		title: 'A national publisher joins', scene: 'You operate Tiny Orbit, a service that turns long web addresses into short links. Launch Desk now publishes nearly nine out of ten new links. Its editors complain that their newest links arrive late.',
		path: 'Tiny Orbit spreads new links across four PostgreSQL shards. A second index lists the newest codes by creator. Every Launch Desk post updates the same creator entry, so one disk can be swamped while others sit idle. That’s a [[hot partition]].',
		context: { title: 'Can one creator use several disks?', paragraphs: [
			'With one [[bucket]], the editor looks up one list. With four, the store uses each code’s hash to pick one of four smaller lists for that creator. The editor’s page now has to merge four lists to find the newest ten.',
			'Standard storage costs $48/hr. Expanded adds $8/hr to speed up every disk. The connected Redis costs $5/hr when used for redirects. It can spare repeated lookups.',
		] },
		promise: 'At least 95% each of redirects, publishes and creator pages must finish correctly within 200 ms. Stay within $56/hr for storage.',
		compare: ['Check which shard accumulated the longest queue. Does speeding up every disk make sense if only one fell behind?'],
		trial: { tool: 'app', field: 'linkCache', value: 'Redis first', instruction: 'Try [[Redis first]] on Node.js. Can a cache hit on a redirect spare the creator index a write?' },
		question: 'Which change would help the busiest disk within your budget? Check what a creator page asks of each shard.',
		success: 'The store finished the concentrated writes in time. A faster disk can absorb more work in one place. Splitting a creator’s list distributes that work but makes the editor query several shards.',
		finding: c => c.metrics['Storage lease ($/hr)'] > 56 ? 'Check what each upgrade costs.' : 'Compare writes and peak queues across the four shards.',
	}),
	'hot-link': campaign({
		title: 'Everyone scans the same ticket', scene: 'Launch Desk uses your URL shortener, Tiny Orbit, to share a concert stream. It puts tiny.example/k7x on screen three times during a televised concert. Thousands of fans follow the link. At 1.9 s the publisher switches its destination from the preview to the live show.',
		path: 'The creator index helps editors list their links. Fans supply the same short code every time, so the hash keeps sending them to the same owner. This is a [[hot key]].',
		promise: 'Keep at least 95% each of redirects, publishes and creator pages correct within 200 ms. The storage budget has fallen to $53/hr.',
		compare: ['Launch Desk still publishes heavily. Four creator buckets spread those writes. Standard storage costs $48/hr and Expanded adds $8/hr.',
			'Node.js can query the database directly or check Redis first for $5/hr more. Redis holds 32 destinations for up to eight seconds each.', 'A longer cache lifetime saves more lookups but keeps fans on the preview until the copy expires. A stale redirect misses the target.'],
		question: 'Which work can you avoid each time another fan follows k7x? Which work must still reach the database?',
		success: 'Fans reused a saved destination while editors continued spreading writes across the creator index. The cache lifetime limited how long the preview could linger after the show went live.',
		finding: c => c.metrics['Storage lease ($/hr)'] > 53 ? 'Check the cost of disk speed against the smaller budget.' : c.metrics['Stale redirects'] > 0
				? 'Some fans still reached the preview after the switch. Compare the Redis lifetime with the time of the edit.'
				: 'Compare Redis hits with reads and writes on the busiest shard.',
	}),
};
export const summaries: Record<string, readonly string[]> = {
	'short-links': [
		'DynamoDB fit the automatic printer because the studio list could lag. PostgreSQL fit the approval step because the editor needed the new code immediately.',
		'Known-key lookups suit DynamoDB. PostgreSQL also lets studios combine link and account records for new reports. Both need a suitable index for fast searches. These times depend on the workload and the settings we tested.',
	],
	sharding: [
		'A replica copies records. A shard owns a share of them. Dividing ownership let multiple servers accept writes at once.',
		'More servers cost money. Queries without a routing key can visit several servers, and moving to a different shard count can move existing records. What if everyone asks for the same code?',
	],
	'viral-link': ['One busy creator produced many distinct codes. Splitting that creator’s list spread the writes, though editors had to merge results.',
		'One [[hot key]] always led to the same shard. A cache let many fans share a single lookup.'],
};
