# Independent scenario playtest

This pass reviews the playable working tree on the shared local development server. Each case has a dedicated reviewer and an isolated browser save. Read the individual write-ups for the actual controls used, missed and successful designs, and any steps the reviewer could only inspect in the simulator or source.

## Scope

- Play Tutorial and the 21 ranked chapters visible on the Scenarios desk, covering 28 New Grad and 21 Junior goals.
- The standalone Queue Workshop, Front-page feature, Incident Lab, and Everything Floor were inventoried by URL before the workshop-only release gate went in. Standalone playthroughs are deferred.
- Senior and Staff displayed **Coming soon** and their workshop routes returned to the rank desk. `/sandbox` returned to the title screen. Old Factory, Premiere Night, Last seat, and Market Day URLs resolved to their current ranked chapters in the browser. Those redirects do not add separate scenario reviews.

The desk is the starting point for the first ranked run. Evidence includes the order in which premise, specifications and tutorial appear, changes made with the actual controls, pass and fail outcomes, and the location and modality of each cue. The premise should establish the customer, event and stakes before the technical goals. Universal actions should retain one home in the shared UI. Floating cues should lead the player to the live control at each handoff.

The temporary `standaloneLevelsEnabled` switch keeps direct standalone routes on the workshop desk and removes the associated WebMCP navigation and practice links. Play Tutorial remains the onboarding entry. Existing workshop aliases are resolved before the gate. Standalone workshop code and saved data remain available for the later review. [Release switch](../../../../app/src/lib/release.ts) · [Availability rules](../../../../app/src/lib/campaign/availability.ts)

Verified 17 direct links in development and in the production preview. The 12 New Grad and nine Junior cards and Play Tutorial still open. The type check reported no errors or warnings, all 742 tests passed, and the production build succeeded.

## Shared findings

[Shared workshop flow](shared-ui.md) documents the duplicate Measure control, the verified handoff to the toolbar after inspector dismissal, the inline guidance, and a two-setting exercise where following the cue produces a failure.

A separate simulator check used the live installed-workshop entry point, seed 7143, each goal’s full graded workload and its own fresh starter board. All 49 fresh starters missed at least one promise. Changing one available setting on one existing machine was enough to pass 6 of 28 New Grad goals and 12 of 21 Junior goals. This scan held topology and workload fixed. It excludes settings unlocked by a prior edit and the installation carried from a previous goal. Individual reviews test those paths in the browser. One-setting lessons can isolate a useful effect. The difficulty curve still needs follow-up goals that require players to combine the effects they learned, with a measurable new constraint. [Installed workshop entry point](../../../../app/src/lib/campaign/workshop-run.ts) · [Junior request path](jr-request-path.md) · [Junior Blog data](jr-blog-data.md)

**Combine goals where the next step adds no decision.** Blog data can take a single layout through normal browse traffic, a read surge and the author rename so the player sees where the same choice helps and hurts. Keep a passing normalized path on both PostgreSQL and MongoDB. Size the request path already has a worthwhile combined constraint. A 13-credit configuration completes 16 of 16 paced requests and only four of 16 sharp-burst requests. Keep that replay, make the capstone’s credit breakdown visible, and use the lessons to explain how to tell a link bottleneck, admission rejection and CPU wait apart. [Blog data](jr-blog-data.md) · [Size the request path](jr-request-path.md)

**Grade the promise across the installed paths.** Lost receipt passed in the browser with two PostgreSQL destinations set to reapply a write. The matched installed simulation recorded the same operation in both databases, while the result reported zero duplicate writes. The Public market ingress test accepted a parallel cable that bypasses NGINX because the benchmark followed the first path. Test every relevant route and count durable effects across the logical dataset so those passes reflect what the brief promises. [Lost receipt](ng-receipts.md) · [Public market](jr-public-market.md)

**Edge assets is a useful template for revising a lesson.** The actual goal asks for fast, current copies of a festival poster at two locations. The first brief offers the audience selector before explaining the poster correction or why a second edge matters. The lesson shows one edge, so purge and versioned URLs tie. In the graded run with two edges, purge returned 12 of 13 current versions and the failing far-edge reply took 50 ms. Versioned URLs returned 13 of 13, and that far viewer waited 270 ms for a cold-cache origin fetch. Explain the four policies, show the delayed purge on the graded demand, and use the far reader’s version and origin fetch as the immediate diagnosis. Keep one main tutorial and offer the one-edge replay afterward. [Edge assets report and glossary](jr-edge-assets.md)

### Recommended scenario sequence

Open with a short customer premise and the event that makes the job necessary. Show the limits immediately below it, followed by one primary action into the lesson or board. In the same lesson, offer a skippable **About [technology]** screen when a product first matters. Explain its job, one property the player will exploit, one downside, and how the corresponding game control behaves. Continue from the same lesson step after reading or skipping it.

Show a fixed comparison that distinguishes viable designs. Give players a reason to try each relevant option and explain the settings before they see them. Open the default graded workload first. Offer a clearly labeled practice replay after its result, with one sentence about what changes and what to watch. This keeps the useful workload variations from looking like a choice between tutorials.

On the board, put a floating cue beside the next available control. Teach the universal action in its regular place. Advance the cue when the player reaches the actual state required for the next step. A scorecard should name the customer outcome that changed, explain what to try after a miss, and offer **Next goal** or **Back to scenarios** after a pass. Carry the installation forward and say what new requirement makes the next goal worthwhile.

### Verification for the follow-up

1. From a new save, follow the visible cues through an entire chapter at desktop width and at 390 px. At each handoff, verify the cue points to a visible, operable target and leaves that target clickable. Tab and Escape should recover focus when Build or an inspector closes. Check that the only Measure control belongs to the toolbar.
2. Try a partial configuration in Guestbook, Premiere Night or Worker recovery. The cue should advance from the actual board state. A deliberate early measurement should explain the failed customer promise and the actionable next step on return.
3. Compare two plausible designs under the same workload. Inspect offered and completed work, correctness, deadlines and cost. For a goal that carries over a passing board, verify the new workload produces a new observation or decision and tell the player what it is.
4. Skip the technology detail screen and take the required lesson. Then reopen the primer and return to the same step. The opening and result should still make sense after a reload or a direct goal link.

## Review by chapter

The reports cover Play Tutorial and all 49 goals across the 21 playable chapters. The archive contains 1033 browser screenshots, organized by chapter and stage. [Screenshot archive](../../screenshots/scenario-review.zip)

| Rank | Review | Goals | Finding to address |
| --- | --- | ---: | --- |
| Onboarding | [Play Tutorial](tutorial.md) | 1 | Opening control tour delays the publication premise. Touch wiring has a small, partly intercepted target. |
| New Grad | [Guestbook](ng-guestbook.md) | 1 | The cue points to Measure before PostgreSQL removal. The grade accepts a two-host layout. |
| New Grad | [Catalog launch](ng-catalog.md) | 2 | The pool cue points to its numeric limit before wiring. Different pool sizes pass with different wait times. |
| New Grad | [The viral blog](ng-blog.md) | 2 | The Redis cue skips wiring, and every tested TTL passes under the graded seed. The eviction example uses a different access order from the grade. |
| New Grad | [Launch day](ng-launch.md) | 4 | Two goals have weakened progression. Growth passes the inherited setup, and Steady traffic repeats the opening surges. |
| New Grad | [Premiere Night](ng-premiere.md) | 2 | Measure appears before a priority class is chosen and while the private output is still unwired. |
| New Grad | [Dispatch desk](ng-dispatch.md) | 2 | The fairness goal can pass while rejecting two parcels. The trace shows the losses, but the headline result does not. |
| New Grad | [Lost receipt](ng-receipts.md) | 1 | Two stores can apply the same operation while the browser reports zero duplicates and passes. The cue starts at deduplication before retries are enabled. |
| New Grad | [The night shift](ng-night.md) | 3 | The gateway lesson assumes two endpoint owners while the board starts with one. The final rate-limit goal can pass without the prior routing and access policies. |
| New Grad | [Last seat](ng-seats.md) | 1 | The lesson isolates expiration, but the starter also needs atomic hold confirmation and hold-ID checks. Final state can look correct after wrong replies. |
| New Grad | [Chat catch-up](ng-chat.md) | 3 | The history cue teaches the cursor but leaves out the index needed for the deadline. Late audit starts without a subscriber and points to retention first. |
| New Grad | [Index updates](ng-indexes.md) | 2 | The direct search-goal link cues deduplication while Latest offset still prevents delivery. Location can pass by bypassing the app. |
| New Grad | [Stay online](ng-availability.md) | 5 | The ingress exercise accepts two direct paths. The inherited board can pass writer outage before any new decision. |
| Junior | [Blog data](jr-blog-data.md) | 3 | The default graded path passes Rename unchanged and leaves the embedding tradeoff in optional runs. |
| Junior | [Public market](jr-public-market.md) | 2 | A direct parallel path can pass the gateway fixture. Two distinct authorization failures show the same aggregate score without request-level receipts. |
| Junior | [Edge assets](jr-edge-assets.md) | 1 | The one-edge lesson hides the failure that distinguishes purge from versioned URLs on graded demand. |
| Junior | [Upload intake](jr-upload-intake.md) | 2 | Larger admission buffers add waiting time, which the lesson omits. A rejected-upload diagnosis opens a successful trace. |
| Junior | [Worker recovery](jr-worker-recovery.md) | 2 | The cue skips duplicate-write protection and the lesson omits the malformed-job result that distinguishes three attempts from six. |
| Junior | [Size the request path](jr-request-path.md) | 5 | The capstone has meaningful solutions under the cap. Its first four answers carry over to an over-budget board with no itemized cost. |
| Junior | [Shared compute](jr-shared-compute.md) | 1 | The lesson’s passing design serves all 85 requests in its example and only 39 of 95 on time in the grade. The practice switch changes both timing and demand. |
| Junior | [Auction Night](jr-auction.md) | 3 | Goal 2 already tests the closing boundary and can pass unchanged. Goal 3 resets the rule and tests the same boundary again. |
| Junior | [App outages](jr-app-outages.md) | 2 | The normal chapter path inherits a 1× database. The capacity cue only points toward apps even when storage prevents every timely reply. |
