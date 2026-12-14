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
		page('A trailer on every ticket',
			'You’re a backend engineer at Tiny Orbit, a URL shortening service. A film studio pastes in a long web address for a trailer. Your app gives it a short link like [[tiny.example/k7x]].',
			'Jo works at Studio 29. She wants fans to watch a preview while they wait for a screening. The ticket office can print a QR code that opens the short link. Jo can even change the destination later without reprinting the tickets.'),
		{ ...page('Jo scans a test ticket', 'Her phone opens tiny.example/k7x. Node.js uses the code as a [[key]] to find the saved address, or [[value]]. It sends the browser there. That reply is a [[redirect]].'),
			tables: { items: [{ caption: 'A link in the database', headers: ['Code', 'Destination'], rows: [['k7x', '/story/k7x']] }],
				takeaway: 'The phone already supplied the exact key. The app can go straight to one record.' } },
		page('Where should we save the link?',
			'PostgreSQL can make the code a [[primary key]] and find its row through an index. That same table can answer other questions with SQL.',
			'[[Amazon DynamoDB]] is a managed database. Give it a code and it can return the item stored under that key. Amazon handles how the data is spread across servers. That suits a busy service with millions of independent lookups like this one.'),
		{ ...page('What if Jo forgets the code?', 'Jo opens My links in the studio dashboard. She wants the newest links her team published. She knows the studio name, so how can the app find its codes?'),
			tables: { items: [{ caption: 'A second way to find the same links', headers: ['Studio', 'Newest codes'], rows: [['Studio 29', 'k7x, k71, …']] }],
				takeaway: 'A [[secondary index]] keeps a list by studio. Each publish now has two jobs. Save the destination and add the code to this list.' } },
		page('The printer is waiting',
			'The ticket office is ready to print a whole batch. Its software asks for a link, waits for a “Saved” reply, then prints the QR code. Waiting too long for each reply holds up the line.',
			'The code must work as soon as it leaves the printer. Jo reviews My links at the end of the day. Which update has to finish before we reply?'),
		page('When can we say “Saved”?',
			'In PostgreSQL, saving the link and updating its index happen in one [[transaction]]. Both changes become visible together. The printer waits for both.',
			'In DynamoDB, the studio list is a [[global secondary index]]. It updates in the background. We can confirm the link sooner and read the latest destination directly by code, even while the studio list is catching up.'),
		start('The print deadline', 'For this experiment each store starts with the same 800 links and both lookups. Node.js uses one store per replay. In production switching would require moving and verifying the data.',
			['Request', 'Target'], [['Publishes', '95% within 60 ms'], ['Correct redirects', '95% within 200 ms']],
			'The dashboard can wait. Measure PostgreSQL first. Which request keeps the printer waiting?'),
	], [
		page('What can wait?', 'Compare the publish and redirect times in Last replies. A fast redirect helps fans. How soon can the printer start if the studio list updates in the background?'),
	], 'DynamoDB', 'Publishes within 60 ms (%)',
	'On Node.js set Link storage to [[DynamoDB]]. Test what changes when the printer waits only for the code.',
	'Compare the time to confirm a publish with the time to follow a link.',
	'The printer started before the dashboard caught up. The app could still read the latest destination by code. That was enough for the first batch.'),
	'creator-links': tutorial([
		page('A costly reprint', 'Studio 29 accidentally submitted the wrong trailer address. Every QR code worked, but fans saw a different movie. Jo spotted the mistake during her evening review, after the tickets had gone out.',
			'From now on, the printer waits for approval. As soon as Publish says “Saved”, Jo opens the newest entry in My links to check the trailer. Today her test scan works, but the new entry is missing.'),
		{ ...page('How can both be true?', 'The scan reads the saved code directly. My links reads the studio index. With [[eventual consistency]], that index can briefly return an older list after a successful save.'),
			tables: { items: [{ caption: 'One publish, two possible timelines', headers: ['When', 'DynamoDB', 'PostgreSQL'],
				rows: [['First', 'Save code', 'Save both'], ['Next', 'Confirm', 'Confirm'], ['Later', 'List catches up', 'List ready already']] }],
				takeaway: 'Jo needs the list the instant she gets the reply. A correct list a second later could hide the problem.' } },
		start('Check before printing', 'Jo will wait a little longer for the reply if it means she can review the link immediately. Creator pages in the results are the studio dashboard.',
			['Check', 'Target'], [['Publishes', '95% within 200 ms'], ['Correct redirects', '95% within 200 ms'], ['Creator pages', '95% within 200 ms'], ['Visible at confirmation', 'Every new link']],
			'Measure the current setup. How many links can Jo check immediately?'),
	], [
		page('The first publish', 'In First publish, compare the studio index at acknowledgement with the redirect for that same code. Which design waits for both lookups before telling Jo to check?'),
	], 'PostgreSQL', 'Visible at confirmation (%)',
	'On Node.js set Link storage to [[PostgreSQL]]. Check My links at the moment the transaction completes.',
	'Check whether the new code appeared in the studio list when Jo received confirmation.',
	'The extra wait bought Jo a current list on the primary. She can now open the right record and check the trailer before approving the batch.'),
	'split-links': tutorial([
		page('The festival rush', 'The festival program is ready. Now dozens of studios need tickets with QR codes that open their trailers. Jo’s team still approves each short link in the studio dashboard before printing.',
			'Back on the link service, PostgreSQL updates the code and studio index together. The print shops send three batches of requests. Confirmations are slowing down even though each lookup is quick.'),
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
		path: 'Tiny Orbit can spread new links across up to four PostgreSQL servers. A second index lists the newest codes by creator. Every Launch Desk post updates the same creator entry, so one disk can be swamped while others sit idle. That’s a [[hot partition]].',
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
		'The same code lookup worked in both stores. The deciding question was what “Saved” promised. The printer could use a link immediately. Jo also needed to find it by studio.',
		'Our DynamoDB design let the studio list lag. Our PostgreSQL transaction kept it current. The measured times belong to this workload. What if Jo needs to find trailers without knowing either a code or a studio?',
	],
	sharding: [
		'A replica copies records. A shard owns a share of them. Dividing ownership let multiple servers accept writes at once.',
		'More servers cost money. Queries without a routing key can visit several servers, and moving to a different shard count can move existing records. What if everyone asks for the same code?',
	],
	'viral-link': ['One busy creator produced many distinct codes. Splitting that creator’s list spread the writes, though editors had to merge results.',
		'One [[hot key]] always led to the same shard. A cache let many fans share a single lookup.'],
};
