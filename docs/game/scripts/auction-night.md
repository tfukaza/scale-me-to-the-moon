# Auction Night

## Design challenge

Bo bids while a crowd refreshes Luna. Compare grouping by bidder with grouping by lot. Can spectators see the winner quickly without competing with every bid for a storage check?

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Lunar Lots already checks bids at commit. Eighteen more lots open as the closing bell approaches. The winning bid must be right, replies must stay fast, and a bid that arrives a moment too late must lose.

Two bids for Luna can conflict. Bids by the same person on different lots need not wait. Which field should group requests? Check the clock again when the winner is saved.

## Goal 1 · Going once for Luna

You run the bidding service for Lunar Lots, an online auction house. Each item for sale is a **lot**. Ada bids 80 for a print called Luna. Bo offers 70 just ten milliseconds later. Both saw a starting price of 60.

Node.js receives the bids. PostgreSQL checks the price again as it saves each winner. That keeps a lower offer from replacing a higher one. Now 18 more lots open. Storage checks are now scarce.

The bid book holds one row per lot. Its **primary key**, auctionId, stays the same as the price climbs.

Example row after Ada’s bid

```
auctionId = Luna
highBid   = 80
winner    = Ada
closesAt  = 5000 ms
```

Price and winner change together. A handler that already sees Ada’s 80 can decline Bo’s 70 without another storage check. Does knowing Luna’s price help with Lot 1?

Keep every winner and amount correct. Every bidder must get the right reply, called a **receipt**. Deliver at least 95% within 200 ms. Use at most 23 storage checks.

Grouping by **Request ID** lets bids start together. Two handlers may both see 60 and both ask PostgreSQL to check their bids.

**One group** makes every bid wait its turn. You can also group by **Bidder** or **Auction ID**. Sol bids on several lots while Ada and Bo both bid on Luna. Which requests need to see each other’s results?

Which bids need to wait for each other? Compare storage checks with reply times across lots.

## Goal 2 · Twenty milliseconds to go

At Lunar Lots, Mira leads the bidding for Luna at 102. Bo offers 150 at 4,980 ms. He thinks he made it before the bell at 5,000 ms. The auctioneer asks you to check.

The rush continues. The extra bids buy you just one more storage check, for 24 in total. The auctioneer’s rule is strict. PostgreSQL must decide the bid before the bell, even if the app received it earlier.

Here is the price check on its own. It says nothing yet about the bell.

Pseudocode for the price check

```
if offer > highBid:
  highBid = offer
  winner = bidder
```

Bo’s 150 is greater than 102, so this code alone would accept it even after the auction closes.

Use at most 24 storage checks. Preserve the correct winner and price for every lot. Tell every bidder whether their offer was Accepted, Outbid or Closed. At least 95% must get the correct reply within 200 ms.

**Any time** leaves the auction open. **clock < closesAt** compares the clock with the deadline. The < sign excludes a bid exactly at the bell.

**Server read** can reject a late offer early. **Database commit** waits until storage decides, so the clock can cross the deadline between these two checks.

Compare Bo’s arrival, read and storage decision in Bids and receipts. Which time determines his reply?

## What you learned

Bids for one lot compete for the same winning price. Other lots can proceed independently. Check the deadline at the decision point because a bid can wait in line past closing.

## Review notes

Commit checks from Last seat and grouping from Order fulfillment. Use grouping keys.
