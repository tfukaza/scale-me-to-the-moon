# Public market

*New Grad*

Copernicus Market is opening its online shops to the public. Let guests browse without exposing sellers’ earnings, then protect a product listing when it changes hands.

A customer may read the mug listing. After a sale, whose edit should still reach storage?

## Goal 1 · The night before launch

You’re a backend engineer at Copernicus Market, an online marketplace where independent sellers open their own shops.

Ada makes pottery. She’s sent your team a photo and a price for her Moon mug. Tomorrow, anyone will be able to browse the catalog and find it without signing in.

When someone buys a mug, the market collects the payment. The finance team uses a private page to see how much the market owes Ada and every other seller.

Until now, staff used one internal app to prepare the catalog and manage payouts. Tomorrow we’re opening the catalog to the internet.

“I don’t see a link to payouts in the shop. What happens if I type the address into my browser?”

A guest can ask the server for a page just by typing its address. Hiding the link won’t stop the request. The same **Node.js** app answers requests for the catalog at /catalog and for the finance team’s page at /staff/payouts.

To protect the payouts page, your team put a server running **NGINX** between the internet and Node.js. A server that receives requests and forwards them to an app is called a **reverse proxy**. Here it acts as the shop’s gateway.

During launch setup, the team also connected Node.js directly to the internet for testing. Both connections are still live on your test board.

| A guest asks for payouts | Who sees the request first? |
| --- | --- |
| Through the gateway | NGINX |
| Directly to the app | Node.js |

NGINX can refuse a request before it reaches the app. What happens when the guest uses the other connection?

Guests must be able to browse **/catalog** through every public connection you keep. No guest should see **/staff/payouts** through any of them.

Find both connections on **Public fiber**.

In each connection’s test results, **200** means the page loaded and **403** means access was refused. Which address should return 403?

The catalog loaded, but so did /staff/payouts. Any guest who guessed the address could see every seller’s earnings.

NGINX currently forwards every request. Node.js serves the report whether the guest comes through NGINX or connects directly.

An **HTTP route** tells the server how to handle a request for a path such as /catalog. Which paths do guests need?

- An **allowlist** names the paths to forward. Here NGINX forwards /catalog and /listings and refuses the rest
- NGINX rejects new staff pages by default because they are absent from the list

- Every new public page has to be added to the list, or guests cannot reach it

- A blocklist of known staff paths is easy to forget to update when someone adds a new one
- Keeping the address secret is not protection. Paths leak through links, logs and guesses

Better, but one staff request still got through.

Trace the leaked request back to **Public fiber**. It used the direct test cable and bypassed the rule you just added.

How should we protect the payouts page on the direct connection?

- Every visitor has to come through NGINX, so one rule covers everyone
- Fewer ways in means fewer places to get wrong

- Node.js can serve only the catalog and listings on its public side, and keep staff pages for the staff dashboard
- With this second layer of protection, a new entrance still leads to an app that refuses staff requests from guests. That’s **defense in depth**
- The two sets of rules must stay in sync

## Goal 2 · The Moon mug changes hands

Copernicus Market is live. Guests can browse the online shops, and the finance team’s payouts page stays private.

Ada wants to spend more time making pottery. Bo, another seller, is taking over online sales of her Moon mug. The market lets Ada transfer the existing product page, called a **listing**, so customers can keep using the same link.

“I took over the listing this morning. A customer just sent me a screenshot that says ‘Withdrawn by Ada’. How could Ada change my page?”

Just before the handover, Ada tried to take the mug off sale while she counted stock. Her request was still waiting when the market saved the transfer to Bo.

Could the gateway stop Ada’s edit? Both sellers use the same page. Blocking that address would stop Bo too.

Signing in tells the app who sent the edit. That’s **authentication**. Deciding whether that person may change this listing is **authorization**. Only the current owner may edit it.

Here’s the PostgreSQL row Node.js reads when Ada asks to withdraw the mug.

Example row in listings · before transfer

```
listing_id = 'mug'
owner_id   = 'ada'
title      = 'Moon mug'
```

After the transfer, **owner_id** holds Bo’s ID. The **listing_id** stays the same, so the old link still opens the same mug.

| Event | Listing owner |
| --- | --- |
| Ada asks to withdraw the mug | Ada |
| The transfer is saved | Bo |
| Ada’s edit reaches the database | Bo |

Would checking the owner only when the request arrives have prevented Bo’s problem?

Reject Ada’s late edit. A guest should still see “Moon mug”. When Bo renames it “Blue moon mug”, the next guest should see that new title.

Keep the catalog public and payouts private throughout the handover.

In the replay, **PATCH** means a request to change the listing. Compare Ada’s request with Bo’s. Which title does a guest see after each edit?

The first guest saw “Withdrawn by Ada” on Bo’s listing.

**Write permission** is set to **Anyone**. The app accepts edits without checking who owns the listing. Which rule would let Bo edit his own page while protecting other sellers’ pages?

- Node.js compares the signed-in seller with the listing’s owner, stored in PostgreSQL

- **Merchants** checks whether the person is a seller. Ada and Bo both qualify, even after the transfer
- **Nobody** freezes all edits. Bo would lose the ability to rename his own mug

Node.js checked Ada’s permission when her request arrived. She still owned the listing, so the check passed. By the time PostgreSQL saved her edit, Bo was the owner.

The answer changed between checking permission and using it. Engineers call this a **time-of-check to time-of-use race**. It can happen even when both sellers follow the rules.

PostgreSQL can check the owner as part of the update. Ada’s request then means “withdraw the mug only if Ada still owns this listing.”

**When the request arrives** can turn away a stranger early. **In the database write** makes the seller wait for the database but catches ownership changes up to the moment the database saves the edit, called the **commit**.

The app gets the seller ID from Ada’s signed-in account. Both conditions after **WHERE** must hold.

Example SQL · Ada’s delayed edit

```
UPDATE listings
SET title = 'Withdrawn by Ada'
WHERE listing_id = 'mug'
  AND owner_id = 'ada';
```

The listing ID matches, but the owner is now Bo. No row matches both conditions, so the database leaves the title alone.

## What you learned

A gateway can block the payouts page only on connections it handles. Every public route must keep seller earnings private.

Ada and Bo both signed in. Checking ownership when the database saved each edit let Bo rename the mug and kept Ada’s delayed request from changing his listing.

## Review notes

Existing gateway with a bypass. Retain puzzle.
