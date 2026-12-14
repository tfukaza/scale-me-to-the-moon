import type { Installation } from './equipment';
import type { GuidedScript, ScriptedObjective, StoryPage } from './guided-scripts';
import type { CampaignScript } from './campaign-scripts';
import { endpoints, linked } from './replicas-design';

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const target = (example: StoryPage['example'], title: string, ...paragraphs: string[]): StoryPage =>
	({ title, paragraphs, example, action: 'Start goal' });
const station = (which: keyof ReturnType<typeof endpoints>) => (board: Installation) => endpoints(board)[which];
function inspect(which: 'app' | 'replica' | 'db', key: string, choice: string, title: string, detail: string, ...intro: StoryPage[]): ScriptedObjective {
	return {
		id: key, title, detail, intro: intro.length ? intro : undefined,
		cue: { kind: 'inspect', station: station(which), point: 'policy:' + key, choice },
		done: c => c.passed || station(which)(c.board)?.settings[key] === choice,
	};
}
const baseline = (detail: string): ScriptedObjective => ({
	id: 'baseline', title: 'Measure the current design', detail, cue: { kind: 'measure' }, done: c => c.passed || !!c.measured,
});
function lesson(opening: StoryPage[], steps: ScriptedObjective[], detail: string, debrief: GuidedScript['debrief'],
	takeaways?: GuidedScript['takeaways']): GuidedScript {
	return {
		opening, guideInspector: true, explainSuccess: true, debrief, takeaways,
		lesson: [...opening, ...steps.flatMap(s => s.intro ?? [])],
		objectives: [...steps, { id: 'verify', title: 'Check the result', detail, cue: { kind: 'measure' }, done: c => c.passed }],
		complete: 'Compare the result with the sequence of events in Record versions.',
		finding: ({ metrics, board }) => {
			const { fiber, app, db, replica } = endpoints(board);
			if (!fiber || !app || !db) return 'Reconnect Public fiber to Node.js and Node.js to the primary PostgreSQL server.';
			if (!replica && metrics['Missing reads'] > 0)
				return metrics['Missing reads'] + ' readers gave up waiting. Even a quick lookup needs a free connection. Could another server share those reads?';
			if (!replica || !linked(board, db, replica)) return 'A copy needs a stream of changes from the primary. Connect PostgreSQL to the replica.';
			if (!linked(board, app, replica)) return 'The copy receives changes, but Node.js has no cable to query it.';
			if (metrics['Unconfirmed commits']) return 'The primary committed an edit that the replica never confirmed in time. Check when Node.js admits saves.';
			if (metrics['Replica reads'] && !metrics['Fresh editor checks']) return 'Public reads met the speed target. Check which machine answered Rae before the correction reached the copy.';
			if (metrics['Longest confirmation (ms)'] === 0 && metrics['Public reads within 200 ms (%)'] === 0) return 'Look at the version on the copy when Rae sees Saved.';
		},
	};
}
const paths: StoryPage = {
	...page('A second place to read',
		'Rae can rent another database server. It keeps a copy of every story and follows changes from the original server, the [[primary]]. We call this second server a [[read replica]].',
		'Node.js sends edits to the primary. A separate cable carries changes to the replica. Node.js needs its own cable to ask the replica for a story.'),
	diagram: {
		description: 'Node.js sends edits to the primary, which copies changes to the replica. Node.js can read from the replica directly.',
		platforms: [{ x: 0, y: 0, width: 448, height: 320 }],
		nodes: [
			{ id: 'app', tool: 'app', label: 'Node.js', x: 80, y: 160 },
			{ id: 'db', tool: 'db', label: 'Primary', x: 352, y: 64 },
			{ id: 'copy', tool: 'replica', label: 'Replica', x: 352, y: 256 },
		],
		routes: [{ label: 'Save and copy', path: ['app', 'db', 'copy'] }, { label: 'Read a copy', path: ['app', 'copy'] }],
	},
};
const route = page('Which requests can move?',
	'Choose [[No reads]] to keep every lookup on the primary. It always has the committed story, but the line grows during a rush.',
	'[[All reads]] sends every lookup to the replica. [[Public reads]] leaves the editor’s checks on the primary. Both policies serve the crowd. They differ when Rae checks her own edit.');
const check: StoryPage = {
	...page('Follow Rae’s refresh',
		'Select each moment to see which day appears on each server. Node.js knows Rae just saved the story because she is checking it from the editing screen.'),
	diagram: {
		...paths.diagram!,
		description: 'At the save, only the primary says Saturday. At 100 ms the replica still says Friday. At 350 ms the replica also says Saturday.',
		routes: [
			{ label: 'Save', path: ['app', 'db'], labels: { db: 'Saturday', copy: 'Friday' } },
			{ label: '100 ms', path: ['app', 'copy'], labels: { db: 'Saturday', copy: 'Friday' } },
			{ label: '350 ms', path: ['db', 'copy'], labels: { db: 'Saturday', copy: 'Saturday' } },
		],
	},
};
const lag: StoryPage = {
	...page('Two different headlines',
		'In [[asynchronous replication]], PostgreSQL can confirm the edit as soon as it commits locally. Work continues on the second machine.',
		'The gap between saving a change and seeing it on the copy is called [[replication lag]]. Here the trip takes 350 ms.'),
	tables: { items: [{ caption: 'The same story on two machines', headers: ['After save', 'Primary', 'Replica'],
		rows: [['0 ms', 'Saturday', 'Friday'], ['100 ms', 'Saturday', 'Friday'], ['350 ms', 'Saturday', 'Saturday']], highlightRows: [1] }],
		takeaway: 'Rae checks before the copy catches up. How can she see Saturday while the crowd still uses the replica?' },
};
const addCopy = (intro?: StoryPage[]): ScriptedObjective[] => [
	{ id: 'place', title: 'Add a read replica', detail: 'Open Build and place a PostgreSQL replica beside the primary. The team has budgeted for one copy.',
		intro, cue: { kind: 'build', tool: 'replica' }, done: c => c.passed || !!endpoints(c.board).replica },
	...(['db', 'app'] as const).map((from): ScriptedObjective => ({
		id: 'wire-' + from, title: from === 'db' ? 'Send changes to the copy' : 'Give readers a path',
		detail: from === 'db' ? 'Open the primary PostgreSQL server and connect its output to the replica.' : 'Connect Node.js to the replica too. Keep the cable to the primary for writes.',
		cue: { kind: 'inspect', station: station(from), point: 'destination' },
		done: c => c.passed || linked(c.board, endpoints(c.board)[from], endpoints(c.board).replica),
	})),
];
const wait = () => inspect('db', 'commit', 'Wait for replica', 'Protect the confirmation',
	'On the primary set Write acknowledgement to [[Wait for replica]]. Check when the second server applies each change.');
const pause = () => inspect('app', 'disconnected', 'Pause edits', 'Keep the draft in the editor',
	'On Node.js choose [[Pause edits]]. Rae can try again when monitoring reports a healthy connection.');

export const guided: Record<string, GuidedScript> = {
	'morning-rush': lesson([
		page('A city wakes up',
			'You run the website at Moonrise News, a local newspaper. Rae’s morning newsletter used to reach a few hundred subscribers. Today every library in the city is sharing it.',
			'One tap opens the arts page. Another opens a match report. The newsroom keeps these pages in PostgreSQL, where Rae can correct them as news comes in.'),
		page('The line at the database',
			'Even with an index, each lookup takes 5 ms here. The server that accepts edits, the [[primary]], has one connection available for these readers. During a rush another request arrives every millisecond.',
			'Rae can’t expand the primary this morning. What happens when readers arrive faster than the server answers?'),
		target({ headers: ['In 100 ms', 'Requests'], rows: [['Arrive', '100'], ['One connection can finish', '20']],
			decision: 'Where do the other 80 requests wait?' }, 'Three waves of readers', 'Each wave brings 480 readers. At least 95% of all readers must see their story within [[200 ms]].',
			'Run the original site first. Missing reads gave up in line. Late reads got a reply after the deadline.'),
	], [
		baseline('Select [[Measure]]. How many readers gave up waiting for the primary?'),
		...addCopy([paths, page('Room for four lookups',
			'The copy has four connections reserved for reading. Each lookup still takes 5 ms. Four people can now read at once while the original server stays free for edits.',
			'That capacity costs another machine. The extra server can answer questions, but Rae still has only one place to save changes.')]),
		{ ...inspect('app', 'readTraffic', 'All reads', 'Move the reading traffic', 'On Node.js set Send to replica to [[All reads]].', route),
			done: c => c.passed || ['Public reads', 'All reads'].includes(endpoints(c.board).app?.settings.readTraffic ?? '') },
	], 'Measure again. Compare Replica reads and Missing reads with the original site.',
		c => 'The replica took ' + c.metrics['Replica reads'] + ' requests. With four lookups running together, ' +
			c.metrics['Public reads within 200 ms (%)'].toFixed(1) + '% of public reads met the deadline.\n\nEvery story still has one primary for edits. What happens if Rae checks a correction while it’s traveling to the other server?'),
	'old-headline': lesson([
		page('The concert moves to Saturday',
			'At Moonrise News, Rae hears that Friday’s outdoor concert has moved to Saturday. She corrects the headline and immediately opens it to check.',
			'The replica still serves the morning crowd. Rae checks the story 100 ms after saving. Will the replica have the new date yet?'),
		target({ headers: ['Version', 'Concert'], rows: [['1', 'Friday'], ['2', 'Saturday']],
			decision: 'Which version can each machine return when Rae refreshes?' }, 'Check the correction', 'Keep 95% of public reads within [[200 ms]]. Rae must see Saturday within 200 ms of opening the story again.',
			'Measure first. In Record versions, compare the primary and copy when Rae checks.'),
	], [
		baseline('Select [[Measure]]. Which version reached Rae?'),
		...addCopy(),
		inspect('app', 'readTraffic', 'Public reads', 'Separate the two audiences',
			'On Node.js choose [[Public reads]]. Rae’s signed-in editing session identifies her verification request.', lag, check, route),
	], 'Measure again. Check Fresh editor checks and Stale public reads separately.',
		c => 'Rae’s check went to the primary, so she saw Saturday before the copy caught up. This is [[read-your-writes]] consistency.\n\nDuring the ' +
			c.metrics['Replication lag (ms)'] + ' ms gap, ' + c.metrics['Stale public reads'] + ' public replies still showed Friday.',
		[{ subtitle: 'Who needs the latest version?', paragraphs: [
			'With [[eventual consistency]], copies catch up once changes stop and communication works. A fast reply can still contain old news.',
			'An editor may need immediate confirmation while readers can tolerate a brief delay. What if the primary fails before the second machine gets the correction?',
		] }]),
	'missing-correction': lesson([
		page('What did Saved promise?',
			'You’re on call at Moonrise News. Yesterday Rae corrected a school closure notice. The editor showed Saved, then the primary failed. The newsroom recovered from the replica and the correction was gone.',
			'Your team has restored both servers. Before the next storm, replay two practice saves on a healthy connection.'),
		page('When should PostgreSQL reply?',
			'[[Acknowledge locally]] tells Rae as soon as the primary commits. She can keep working, but a failure before replication finishes could lose that edit.',
			'[[Wait for replica]] uses synchronous replication. In this drill the copy must apply the change and send a confirmation back. Rae waits longer for stronger protection.'),
		target({ headers: ['When Saved appears', 'Primary', 'Copy'], rows: [['Example A', 'v2', 'v1'], ['Example B', 'v2', 'v2']],
			decision: 'If the primary failed at that instant, which save would survive?' }, 'Check both confirmations',
			'Both saves must already exist on two servers when Rae sees Saved. In Record versions, compare the two version numbers at each confirmation.'),
	], [baseline('Measure and compare each Saved event with Replica applied.'), ...addCopy(), wait()],
	'Measure both saves again. Look at Longest confirmation and Confirmed on two servers.',
	c => 'Both confirmations came after the copy applied the change. The slower save took ' + c.metrics['Longest confirmation (ms)'] +
		' ms to confirm after local commit.\n\nThat wait buys another copy. It also makes a working connection part of the promise.'),
	'broken-connection': lesson([
		page('A cable goes quiet',
			'Moonrise News now waits for the replica before confirming a correction. During a network drill, the connection between the databases breaks just as Rae tries to save another update.',
			'Node.js still reaches the primary. Monitoring warns the app about the break before Rae taps Save. Can she safely tell whether her change went through?'),
		page('An uncertain result',
			'With [[Accept edits]], a local commit can succeed while the confirmation times out. Here the app waits 500 ms. Retrying blindly could repeat work that already happened.',
			'[[Pause edits]] declines the save while the break is known. Rae keeps her draft but can’t publish until service resumes. A failure during a save can still leave uncertainty.'),
		target({ headers: ['Time', 'Replication'], rows: [['1,300 ms', 'Link breaks'], ['1,800 ms', 'Rae tries to save'], ['2,700 ms', 'Link restored']],
			decision: 'What should Rae see during the break?' }, 'Give Rae a clear answer', 'Confirm both healthy saves on two servers. Decline the isolated save before it commits. Compare the middle attempt with the ones on either side.'),
	], [baseline('Measure the interruption. Check Unconfirmed commits.'), ...addCopy(), wait(), pause()],
	'Measure again. Does the primary version change when the isolated request arrives?',
	() => 'The app declined one save before PostgreSQL saw it. Rae knew to keep her draft. Both healthy changes reached two servers.\n\nThe newsroom traded write availability during a known outage for a clear answer.'),
	'newsroom-outage': lesson([
		page('The primary loses power',
			'The network drill at Moonrise News worked. Now Rae wants to know who will take the next edit if the primary loses power after both corrections have reached the replica.',
			'A read-only copy can show the right story while the entire newsroom is unable to publish.'),
		page('Who can accept the next edit?',
			'[[Keep read-only]] leaves recovery to an operator. [[Promote replica]] lets the surviving database become the writer. This switch is called [[failover]].',
			'The recovery service first blocks the old writer, a safeguard called [[fencing]]. Otherwise two writers might accept conflicting changes. Detection and fencing take 600 ms here.'),
		target({ headers: ['Time', 'Event'], rows: [['4,000 ms', 'Primary offline'], ['4,600 ms', 'Recovery check']],
			decision: 'A copy can have the right version. Can it accept the next edit?' }, 'Restore a writer within one second', 'Protect both healthy edits and decline the isolated one as before. Recover a writer within [[1,000 ms]] and lose zero confirmed edits.'),
	], [baseline('Measure through the power loss. Check Writer recovered.'), ...addCopy(), wait(), pause(),
		inspect('replica', 'promotion', 'Promote replica', 'Allow a new writer', 'On the PostgreSQL replica set Writer loss to [[Promote replica]].')],
	'Measure the outage. Compare the version on the new writer with the last Saved version.',
	c => 'The recovery service fenced the original writer and promoted the copy in ' + c.metrics['Recovery time (ms)'] +
		' ms. Both confirmed edits survived.\n\nThe new writer holds the latest news, but it’s alone. Rebuild a second copy before promising two-server confirmation again.'),
};

export const campaigns: Record<string, CampaignScript> = {};
export const summaries: Record<string, readonly string[]> = {
	'morning-edition': [
		'A [[read replica]] lets another machine answer questions about the same stories. The primary still receives every edit.',
		'Rae could verify a save immediately by reading from the primary. Public readers got more capacity and accepted a short delay before seeing corrections.',
	],
	'breaking-news': [
		'Waiting for a copy protected confirmed edits. During the network break, the app gave up the ability to publish so Rae could tell which drafts remained unsaved.',
		'[[Failover]] restored a writer. The time to restore service and the amount of data lost are separate measures of recovery.',
	],
};
