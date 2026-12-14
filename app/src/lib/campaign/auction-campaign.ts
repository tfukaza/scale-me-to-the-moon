import { campaign } from './campaign-brief';

export const auctionCampaigns = {
	'auction-night-queue': campaign({
		title: 'Going once for Luna',
		scene: 'You run the bidding service for Lunar Lots, an online auction house. Each item for sale is a [[lot]]. Ada bids 80 for a print called Luna. Bo offers 70 just ten milliseconds later. Both saw a starting price of 60.',
		path: 'Node.js receives the bids. PostgreSQL checks the price again as it saves each winner. That keeps a lower offer from replacing a higher one. Now 18 more lots open. Storage checks are now scarce.',
		dataExample: {
			title: 'Which bids can affect each other?',
			paragraphs: ['The bid book holds one row per lot. Its [[primary key]], auctionId, stays the same as the price climbs.'],
			code: {
				caption: 'Example row after Ada’s bid',
				text: 'auctionId = Luna\nhighBid   = 80\nwinner    = Ada\nclosesAt  = 5000 ms',
				takeaway: 'Price and winner change together. A handler that already sees Ada’s 80 can decline Bo’s 70 without another storage check. Does knowing Luna’s price help with Lot 1?',
			},
			action: 'Next',
		},
		promise: 'Keep every winner and amount correct. Every bidder must get the right reply, called a [[receipt]]. Deliver at least 95% within 200 ms. Use at most 23 storage checks.',
		compare: [
			'Grouping by [[Request ID]] lets bids start together. Two handlers may both see 60 and both ask PostgreSQL to check their bids.',
			'[[One group]] makes every bid wait its turn. You can also group by [[Bidder]] or [[Auction ID]]. Sol bids on several lots while Ada and Bo both bid on Luna. Which requests need to see each other’s results?',
		],
		trial: {
			tool: 'app', field: 'queue', value: 'One queue',
			instruction: 'Try [[One group]] under [[Group requests by]] in Node.js. Watch what happens to bids for other lots while Luna is busy.',
		},
		question: 'Which bids need to wait for each other? Compare storage checks with reply times across lots.',
		finding: (c) => c.metrics['Bid checks at storage'] > 23
			? 'Look for two bids that read the same price. Could one have ruled itself out if it had seen the other result?'
			: 'Look at late replies in Bids and receipts. Which earlier bids were for a different lot?',
		success: 'Bids on Luna saw the latest price in turn. Lower offers could drop out early while bids on unrelated lots kept moving.',
	}),
	'auction-night-closing': campaign({
		title: 'Twenty milliseconds to go',
		scene: 'At Lunar Lots, Mira leads the bidding for Luna at 102. Bo offers 150 at 4,980 ms. He thinks he made it before the bell at 5,000 ms. The auctioneer asks you to check.',
		path: 'The rush continues. The extra bids buy you just one more storage check, for 24 in total. The auctioneer’s rule is strict. PostgreSQL must decide the bid before the bell, even if the app received it earlier.',
		dataExample: {
			title: 'What would Bo’s bid change?',
			paragraphs: ['Here is the price check on its own. It says nothing yet about the bell.'],
			code: {
				caption: 'Pseudocode for the price check',
				text: 'if offer > highBid:\n  highBid = offer\n  winner = bidder',
				takeaway: 'Bo’s 150 is greater than 102, so this code alone would accept it even after the auction closes.',
			},
			action: 'Next',
		},
		promise: 'Fans check Luna’s price every 50 ms for six seconds. Show the current price every time with at most 16 spectator reads from storage. Bids get a separate allowance of 24 checks. Preserve the correct winner and price for every lot. Tell every bidder whether their offer was Accepted, Outbid or Closed. At least 95% must get the correct reply within 200 ms.',
		compare: [
			'[[Any time]] leaves the auction open. [[clock < closesAt]] compares the clock with the deadline. The < sign excludes a bid exactly at the bell.',
			'[[Server read]] can reject a late offer early. [[Database commit]] waits until storage decides, so the clock can cross the deadline between these two checks.',
		],
		question: 'Compare Bo’s arrival, read and storage decision in Bids and receipts. Which time determines his reply?',
		finding: ({ metrics }) => metrics['Outdated prices']?'When does a spectator stop seeing the previous winner after a successful bid?':metrics['Spectator storage reads']>16?'Many viewers asked for the same price between successful bids. Compare saved reads with the age of each reply.':metrics['Bid checks at storage'] > 24 ? 'Earlier bids used up the budget. Which offers could have been rejected without a storage check?' : metrics['Late replies'] > 0 ? 'Trace the waiting bids. Did an unrelated lot block them?' : 'Trace the 4,980 ms bid and the second attempt at 5,030 ms. Did either change a winner after the bell?',
		success: 'Bo reached the app before the bell, but his bid reached the storage decision too late. His receipt said Closed and Mira kept Luna at 102.',
	}),
};
