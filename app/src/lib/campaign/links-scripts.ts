import type { CampaignScript } from './campaign-scripts';
import type { GuidedScript, ScriptedObjective, StoryPage } from './guided-scripts';
import { campaign } from './campaign-brief';

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const promises = (budget: number, pages = false): StoryPage => ({
	...page('What does the team need?', 'At least 95% of ' + (pages ? 'redirects, publishes and creator pages' : 'redirects and publishes') +
		' must each finish correctly within [[200 ms]]. Storage can cost up to [[$' + budget + '/hr]].',
		'Select [[Measure]] to try the current design. Check the queue and the last replies.'),
	example: pages ? {
		headers: ['Page', 'Known key'], rows: [['Redirect', 'Short code'], ['My links', 'Creator ID']],
		decision: 'Can the same lookup answer both questions?',
	} : budget === 12 ? {
		headers: ['Request', 'Input'], rows: [['Jo scans', 'k7x'], ['Studio publishes', 'New address']],
		decision: 'Which field should the store use to find Jo’s record?',
	} : {
		headers: ['Time', 'Demand'], rows: [['1–3 s', 'Print rush'], ['3–6 s', 'Normal'], ['6–8 s', 'Print rush']],
		decision: 'Can the queue clear before the next rush?',
	},
	action: 'Start goal',
});
function tutorial(opening: StoryPage[], intro: StoryPage[], choice: string, takeaway: string, debrief: string): GuidedScript {
	const settings = [
		['linkGroup', 'Link partition key', 'Short code', 'Each visitor supplies a code. Use it to look up one destination.'],
		['linkShards', 'Database shards', choice === 'linkGroup' ? '1' : '4', choice === 'linkGroup' ? 'One server fits our lease.' : 'Different codes can now use separate servers.'],
		['secondary', 'Secondary index', choice === 'secondary' ? 'Enabled' : 'Disabled', choice === 'secondary' ? 'Give creators their own lookup.' : 'For now visitors only need the code lookup.'],
	];
	const prompts = settings.map<ScriptedObjective>(([key,label,value,why]) => ({
		id: key, title: 'Set ' + label, detail: 'On [[PostgreSQL]], choose [[' + value + ']]. ' + why,
		cue: { kind: 'inspect', point: 'policy:' + key, choice: value, station: b => b.nodes.find(n => n.tool === 'db') },
		done: c => c.passed || c.board.nodes.find(n => n.tool === 'db')?.settings[key] === value,
	}));
	const steps = [prompts.find(p => p.id === choice)!, ...prompts.filter(p => p.id !== choice)];
	steps[0].intro = intro;
	return {
		opening, lesson: [...opening, ...intro], guideInspector: true,
		objectives: [
			{ id: 'baseline', title: 'Try the current layout', detail: 'Select [[Measure]]. Which requests miss their deadlines?', cue: { kind: 'measure' }, done: c => c.passed || !!c.measured },
			...steps,
			{ id: 'measure', title: 'Replay the same traffic', detail: 'Select [[Measure]] to compare timing and cost.', cue: { kind: 'measure' }, done: c => c.passed },
		],
		complete: takeaway, explainSuccess: true,
		finding: c => c.measured && !c.passed ? 'Check Last replies. How many records did each request examine? Compare that work with the peak queue.' : undefined,
		debrief: c => debrief + '\n\n' + (c.metrics['Timely redirects (%)'] ?? 0).toFixed(1) + '% of redirects met the deadline at $' + c.metrics['Storage lease ($/hr)'] + '/hr.',
		takeaways: [{ subtitle: 'Choosing a storage layout', paragraphs: [takeaway] }],
	};
}

export const guided: Record<string, GuidedScript> = {
	'follow-link': tutorial([
		page('A link that fits on a ticket', 'You’re the backend engineer at Tiny Orbit. Publishers give you long web addresses. You make them short enough to print on tickets.',
			'Jo scans a ticket from Studio 29. Her browser sends Tiny Orbit the short code [[k7x]]. How does she reach the right story?'),
		{ ...page('Where should Jo go?', 'When Studio 29 published the link, Node.js assigned a unique code and saved this record in PostgreSQL.'),
			tables: { items: [{ caption: 'One of 800 links', headers: ['Code', 'Destination', 'Creator'], rows: [['k7x', '/story/k7x', 'Studio 29']] }],
				takeaway: 'Node.js looks up the destination and sends a [[redirect]], a reply telling the browser where to go next.' } },
		page('Jo only knows the code', 'So far the team has organized links by creator to keep each studio’s records together. Jo’s request leaves out the studio name.',
			'Without a code index the store has to scan links across studios. Can you speed up scans at the ticket gate while publishers keep adding links?'),
		promises(12),
	], [
		{ ...page('Use the code as the address', 'In a [[key-value lookup]] you supply one unique key and get the value stored under it. A SQL table with an index on that key can answer the same question.'),
			code: { caption: 'One lookup', text: 'links["k7x"] → {\n  destination: "/story/k7x",\n  creator_id: 29, created_at: 95\n}', takeaway: 'The store uses its index to locate one record. The app can ignore the creator until it needs that information.' } },
		page('Which field comes with the request?', 'The [[partition key]] is the field our store uses to group records. It also indexes that field. [[Creator]] helps a studio find its links. [[Short code]] helps Jo open one link.',
			'Jo needs a fast redirect today. We can keep the one server and change how it organizes links.'),
	], 'linkGroup', 'Choose the key by looking at what the caller knows. A code can identify a record even when you have no idea who created it.',
	'Jo’s code led straight to one link. Listing all of the studio’s links would now require a scan.'),
	'split-links': tutorial([
		page('The printers all start at once', 'At Tiny Orbit, Jo can open a ticket link with one lookup. Now dozens of studios want to print fresh codes in three big batches.',
			'Each code needs a new record. Even quick lookups have to share disk time with those writes.'),
		page('Can the store keep up?', 'The team kept the short-code lookup. Watch the queue on PostgreSQL when studios submit their batches. Can the printers finish without holding up visitors?'),
		promises(15),
	], [
		page('Share the writing', 'A read replica still leaves one primary responsible for all the writes. Instead we can give each of four database servers its own slice of the links. Each slice is a [[shard]].',
			'Keeping one server costs $12/hr. Four cost $15/hr in this exercise. The PostgreSQL building represents the whole group, with our own routing logic in front.'),
		{ ...page('Where does k7x live?', 'A [[hash]] turns the key into a repeatable number. Divide it by four and use the remainder, a number from 0 through 3, as the shard number.'),
			code: { caption: 'Use the same rule to save and read', text: 'hash("k7x") = 1842754381\n1842754381 % 4 = 1', takeaway: 'The % operator gives the remainder. Changing the number of shards can change the answer, so a real team must move records carefully.' } },
		{ ...page('One request, one owner', 'With [[Short code]], Jo can go straight to shard 1. With [[Creator]], the app would have to ask every shard because it only received k7x.'),
			diagram: {
				description: 'Node.js routes k7x to shard 1. Other short codes can reach the other three shards.',
				platforms: [{ x: 0, y: 0, width: 640, height: 320 }],
				nodes: [{ id: 'app', tool: 'app', label: 'Node.js', x: 320, y: 64 },
					...[0,1,2,3].map(i => ({ id: String(i), tool: 'db' as const, label: 'Shard ' + i, x: 80 + 160 * i, y: 240 }))],
				routes: [1,0,2,3].map(i => ({ label: i === 1 ? 'k7x' : 'Other code', path: ['app', String(i)] })),
			} },
	], 'linkShards', '[[Sharding]] splits ownership. [[Replication]] keeps another copy. A system can use both by giving each shard its own replicas.',
	'Each print batch included many different codes. Spreading their writes across four independent disks let the printers make progress in parallel.'),
	'creator-links': tutorial([
		page('Studio 29 needs a list', 'You run Tiny Orbit’s short-link service. The print rush is under control, but the studio manager needs to check which links the team just published.',
			'She opens [[My links]] expecting her ten newest links first. She knows her studio ID. She doesn’t know the new codes yet.'),
		page('A question the code index can’t answer', 'The four shards still organize links by code. A studio’s links could be anywhere. Can you serve creator pages during the print rush without slowing Jo’s redirects?'),
		promises(18, true),
	], [
		{ ...page('Keep a second way in', 'A [[secondary index]] stores another lookup alongside the records. The team can maintain a list of codes per creator, newest first.'),
			tables: { inside: { label: 'Tiny Orbit storage', art: 'postgresql' }, items: [
				{ caption: 'Creator index', headers: ['Creator', 'Newest codes'], rows: [['29', 'km5, k7x, …']] },
				{ caption: 'Link records', headers: ['Code', 'Destination'], rows: [['k7x', '/story/k7x'], ['km5', '/story/km5']] },
			], takeaway: 'One studio lookup returns the codes the manager needs. A visitor can still use the code index.' } },
		page('What does the second index cost?', 'With [[Disabled]], each publish writes one record, but creator pages scan all four shards. With [[Enabled]], storage costs $3/hr more and each publish updates both indexes before confirming.',
			'Measure whether the printers can afford that extra write.'),
	], 'secondary', 'A secondary index trades storage and extra work at write time for a faster query. Which query is frequent enough to justify its own index?',
	'The studio can now list recent codes without scanning every link. Each publish also waits for that second lookup to stay current.'),
};
export const campaigns: Record<string, CampaignScript> = {
	'big-publisher': campaign({
		title: 'A national publisher joins', scene: 'You operate Tiny Orbit, a service that turns long web addresses into short links. Launch Desk now publishes nearly nine out of ten new links. Its editors complain that their newest links arrive late.',
		path: 'Codes spread across four shards. A second index lists the newest codes by creator. Every Launch Desk post updates the same creator entry, so one disk can be swamped while others sit idle. That’s a [[hot partition]].',
		context: { title: 'Can one creator use several disks?', paragraphs: [
			'With one [[bucket]], the editor looks up one list. With four, the store uses each code’s hash to pick one of four smaller lists for that creator. The editor’s page now has to merge four lists to find the newest ten.',
			'Standard storage costs $18/hr. Expanded adds $8/hr to speed up every disk. Using the connected Redis for redirects adds $5/hr. It can spare repeated lookups, but new links still need writing.',
		] },
		promise: 'At least 95% each of redirects, publishes and creator pages must finish correctly within 200 ms. Stay within $26/hr for storage.',
		compare: ['Check which shard accumulated the longest queue. Does speeding up every disk make sense if only one fell behind?'],
		trial: { tool: 'app', field: 'linkCache', value: 'Redis first', instruction: 'Try [[Redis first]] on Node.js. Can a cache hit on a redirect spare the creator index a write?' },
		question: 'Which change would help the busiest disk within your budget? Check what a creator page asks of each shard.',
		success: 'The store finished the concentrated writes in time. A faster disk can absorb more work in one place. Splitting a creator’s list distributes that work but makes the editor query several shards.',
		finding: c => c.metrics['Storage lease ($/hr)'] > 26 ? 'Check what each upgrade costs.' : 'Compare writes and peak queues across the four shards.',
	}),
	'hot-link': campaign({
		title: 'Everyone scans the same ticket', scene: 'At Tiny Orbit, Launch Desk is still publishing heavily. Now a televised concert flashes one short link, k7x, three times. Thousands of fans follow it.',
		path: 'The creator index helps editors list their links. Fans supply the same short code every time, so the hash keeps sending them to the same owner. This is a [[hot key]].',
		promise: 'Keep at least 95% each of redirects, publishes and creator pages correct within 200 ms. The storage budget has fallen to $23/hr.',
		compare: ['Four creator buckets spread writes. They cannot split one code. Standard storage costs $18/hr and Expanded adds $8/hr.',
			'Node.js can query the database directly or check Redis first for $5/hr more. Redis holds 32 destinations for up to eight seconds each.', 'Launch Desk changes k7x from the preview to the live show at 1.9 s. A longer lifetime saves more lookups but keeps fans on the preview until the copy expires. A stale redirect misses the target.'],
		question: 'Which work can you avoid each time another fan follows k7x? Which work must still reach the database?',
		success: 'Fans reused a saved destination while editors continued spreading writes across the creator index. The cache lifetime limited how long the preview could linger after the show went live.',
		finding: c => c.metrics['Storage lease ($/hr)'] > 23 ? 'Check the cost of disk speed against the smaller budget.' : c.metrics['Stale redirects'] > 0
				? 'Some fans still reached the preview after the switch. Compare the Redis lifetime with the time of the edit.'
				: 'Compare Redis hits with reads and writes on the busiest shard.',
	}),
};
export const summaries: Record<string, readonly string[]> = {
	'short-links': ['Jo brought a code. The editor brought a creator ID. A second [[index]] made both lookups quick, at the price of another write per link.',
		'[[Shards]] divide records between servers. A [[replica]] copies records. Which would help if every visitor brought the same code?'],
	'viral-link': ['One busy creator produced many distinct codes. Splitting that creator’s list spread the writes, though editors had to merge results.',
		'One [[hot key]] always led to the same shard. A cache let many fans share a single lookup.'],
};
