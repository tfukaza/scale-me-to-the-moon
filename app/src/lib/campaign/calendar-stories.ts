import type { StoryPage } from './guided-scripts';
import type { CalendarChapter } from './seasons';

interface PlanLesson {
	pages: StoryPage[];
	experiment: string[];
	success: string;
}

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });

const lessons: Record<string, PlanLesson> = {
	'room-to-grow-season-1': {
		pages: [
			page('Before tickets go on sale',
				'You keep the seat map running at Nova Box Office. Fans usually browse a few shows at a time. Two rented machines handle that comfortably.',
				'On day 4, a stadium tour goes on sale. Everyone wants to pick a seat at the same time. A map that loads after the front row sells out is little help.'),
			page('Where can the app run?',
				'The team runs copies of the map app in units called [[Pods]]. Each machine, or [[node]], has room for two Pods in this exercise.',
				'The forecast counts demand in small machines. On day 4 it jumps from two to six. That takes twelve Pods.'),
			page('Two separate waits',
				'With [[Dynamic]] provisioning the pool can rent more nodes when Pods need space. A Pod waiting for space shows up as [[Pending]].',
				'Here a new node takes six hours to boot. Then the app takes another hour to start. A [[Schedule]] lets you pay for machines early. How much of the rush can you save?'),
		],
		experiment: [
			'Measure the starting plan. Move the day slider to day 4. Compare Pending Pods and the percentage of demand left unmet.',
			'Open Schedule. Set Extra cloud nodes to 4 and Lead time to 6 hours. Measure again. The machines can be ready at opening. When do the apps start?',
			'For a full opening, try Fixed in Cloud pool. It follows your planned node count, so a higher Pod minimum won’t rent machines all week. Set Minimum Pods to 12 in Deployment and Lead time to 7 hours. Compare the bill and unmet demand.',
		],
		success: 'Enough fans got a map in time. Check day 4 for any unmet demand. A ready node can still be waiting for the app to start.',
	},
	'second-rush-season-1': {
		pages: [
			page('Lunch for the whole office',
				'You run online ordering at Lunchbox. Two machines normally handle lunch. A discount brings whole offices to the checkout together on days 4 through 6.',
				'The deal returns on day 8. With just one quiet day between offers, should you send the extra machines back?'),
			page('A day between deals',
				'The [[idle delay]] is how long to keep an unneeded machine before releasing it. Keep it and pay through the lull, or release it and risk another six-hour startup.',
				'Check the number of starts and the unmet demand on both opening days. Keeping a machine for the second rush can’t help the first one.'),
		],
		experiment: [
			'Measure with the starting 24-hour Idle delay. In Cloud pool, try 0 hours and measure again. Compare starts, cost and unmet demand on day 8.',
			'Now inspect day 4. Which part of the plan could get the first orders moving sooner? Choose your own schedule and release policy.',
		],
		success: 'Both offers fit the same budget. Compare starts with the previous plan to see what you paid to avoid waiting again.',
	},
	'buy-or-rent-season-1': {
		pages: [
			page('Five days of extra rendering',
				'You plan computer time for Paper Kite Studio. Two machines normally turn artists’ scenes into finished frames. A new trailer needs four extra machines from day 6 through day 10.',
				'The studio pays for the full month. How much of the bill comes after the trailer is finished?'),
			page('When can the machines arrive?',
				'Here a small server costs 400 credits to buy and 1 per day to run. Even an order today takes 14 days to arrive. The trailer will already be out.',
				'A standard rental costs 8 credits per day, billed hourly. It boots in six hours. You keep paying while it sits idle and shuts down.'),
		],
		experiment: [
			'Measure the month. Inspect the daily bill on day 11, when the artists are back to ordinary work.',
			'Under Cloud pool, change Idle delay from 24 hours to 0. Measure again. Did releasing machines sooner change how many frames you could serve?',
		],
		success: 'The trailer fit the monthly budget. The studio needed extra machines for five days. Once the work ended, another day of rent bought little protection.',
	},
	'buy-or-rent-season-2': {
		pages: [
			page('A whole series',
				'You plan rendering at Paper Kite Studio. The trailer needed a few days of extra machines. Now a second customer wants episodes every week.',
				'The studio needs four machines in total every day for 90 days, starting today. This time there’s no quiet stretch to save money by returning rentals.'),
			page('Buy machines or promise to rent?',
				'Buying spreads the upfront cost over many busy days. You still need rentals for the first 14 days while small servers ship.',
				'A [[commitment]] buys a lower rental rate for a fixed term. You pay even in quiet hours. The contract changes the bill. You still have to start the machines.'),
			{
				...page('What does one machine cost?', 'Compare one small machine over the whole series at this planner’s rates.'),
				tables: {
					items: [
						{ caption: 'Example cost in credits', headers: ['Option', 'Cost'], rows: [['Standard rent', '90 × 8 = 720'], ['90-day contract', '90 × 5 = 450'], ['Buy and run', '400 + 76 × 1'], ['Bridge rental', '14 × 8']] },
					],
					takeaway: 'Buying also needs a [[bridge rental]] until delivery. Check the measured bill for any overlap as rentals shut down.',
				},
			},
		],
		experiment: [
			'Measure your current policy. To compare from the same starting point, use Reset policy before each trial.',
			'In Contracts, set Term to 90 days and Covered equivalents to 4. Measure and check how much coverage went unused.',
			'Reset policy. In Hardware, order 4 small servers on day 1. In Cloud pool, keep Dynamic and set Minimum nodes to 0 so the rentals can leave after delivery. Measure and compare day 15 and the total bill.',
		],
		success: 'The series stayed on schedule. Compare the total bill with the cost of 90 days at the standard rate. How much would you still owe if the series ended early?',
	},
	'hosting-bill-season-1': {
		pages: [
			page('Payday at Orbit Payroll',
				'You run the service employees use to download payslips. Three small machines handle everyday visits. For the last five days of each 30-day cycle, the same fleet also prepares the next payslips.',
				'That takes the total to eight machines. Finance wants a cheaper quarter without leaving employees waiting.'),
			{
				...page('Which hours qualify?', 'A contract discounts a fixed amount of standard rental use each hour. Extra use costs the regular rate. Unused coverage expires that hour.'),
				code: {
					caption: 'Example · one quiet hour',
					text: 'covered = 5\nrented  = 3\nunused  = 2',
					takeaway: 'You paid for all five. Those two spare discounts can’t be saved for payday. Look for [[Unused coverage]] in the bill.',
				},
			},
		],
		experiment: [
			'Measure the starting plan. In Contracts, try a 90-day term covering all 8 equivalents. Measure again. Compare unused coverage with the change in the bill.',
			'Inspect a quiet day and a payday. How much demand is steady enough to justify a commitment? Choose your own mix.',
		],
		success: 'Employees could still get their payslips within budget. Compare unused coverage and the cost of extra rentals before signing the next contract.',
	},
};

export function calendarStory(chapter: CalendarChapter, index: number) {
	const lesson = lessons[chapter.workloads[index]];
	if (!lesson) return;
	const plan = chapter.plans[index];
	const campaign = chapter.type === 'Campaign';
	return {
		...lesson,
		pages: [...lesson.pages, {
			title: 'Your plan for ' + plan.days + ' days',
			paragraphs: [
				'Serve at least ' + plan.service + '% of demand for at most ' + plan.budget + ' credits. No single shortage can last more than 12 hours.',
				'Select [[Measure]] to test the whole plan from day 1. Use the day slider below the result to inspect a particular day.',
			],
			action: campaign ? 'Try an experiment' : 'Open planner',
		}],
	};
}
