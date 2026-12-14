import type { CampaignScript } from './campaign-scripts';
import type { GuideContext, ScriptedObjective, StoryPage } from './guided-scripts';
import type { Installation, Tool } from './equipment';
import { capacityField } from './workshop-design';

interface Brief {
	title: string;
	scene: string;
	path: string;
	context?: { title: string; paragraphs: string[] };
	dataExample?: StoryPage;
	promise: string;
	compare: string[];
	question: string;
	success: string;
	finding: (c: GuideContext) => string;
	trial?: { tool: Tool; field: string; value: string; instruction: string; available?: (board: Installation) => boolean };
}

export function campaign(b: Brief): CampaignScript {
	const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
	const opening = [
		page(b.title, b.scene),
		page('Follow the request', b.path),
		...(b.context ? [page(b.context.title, ...b.context.paragraphs)] : []),
		...(b.dataExample ? [b.dataExample] : []),
		{ ...page('What counts as success?', b.promise), action: b.trial ? 'Walk me through it' : 'Start goal' },
	];
	const compare = page('Compare the options', ...b.compare);
	const handoff = [{ ...page('Your design', b.question), action: 'Back to the board' }];
	const objectives: ScriptedObjective[] = [
		{
			id: 'baseline',
			title: 'Test the current design',
			detail: 'Select [[Measure]]. Compare the result with the customer promise before changing anything.',
			cue: { kind: 'measure' },
			done: (c) => !!c.measured || c.passed,
		},
	];
	const trial = b.trial;
	if (trial) {
		const station = (board: GuideContext['board']) => board.nodes.find((n) => n.tool === trial.tool);
		const unavailable = (board: Installation) => !station(board) || trial.available?.(board) === false;
		const configured = (board: Installation) => {
			const node = station(board);
			return (trial.field === capacityField ? String(node?.level) : node?.settings[trial.field]) === trial.value;
		};
		const tested = (c: GuideContext) => c.passed || (!!c.measured && configured(c.measured));
		objectives.push(
			{
				id: 'experiment',
				title: 'Change one setting',
				detail: trial.instruction,
				intro: [compare],
				cue: { kind: 'inspect', station, point: 'policy:' + trial.field, choice: trial.value },
				done: (c) => tested(c) || unavailable(c.board) || configured(c.board),
			},
			{
				id: 'compare',
				title: 'Compare the results',
				detail: 'Select [[Measure]] again. Which promise still needs work?',
				cue: { kind: 'measure' },
				done: (c) => tested(c) || unavailable(c.board),
			},
		);
	} else {
		opening[opening.length - 1].action = 'Next';
		opening.push({ ...compare, action: 'Start goal' });
	}
	return {
		independentOnly: !trial,
		opening,
		lesson: [...opening.map((p) => ({ ...p, action: 'Next' })), ...(trial ? [compare] : []), ...handoff],
		handoff,
		objectives,
		complete: b.question,
		debrief: () => b.success,
		finding: (c) => (c.passed || !c.measured ? undefined : b.finding(c)),
	};
}
