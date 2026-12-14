# Moonrise Replication · Part 1 — The morning edition

*New Grad*

Moonrise News has more readers than one database can handle. Keep the morning edition fast and let Rae check her corrections as soon as she saves them.

Rae’s readers can wait for a correction to reach a copy. Can Rae afford to see the old headline after saving?

## Goal 1 · A city wakes up

You run the website at Moonrise News, a local newspaper. Rae’s morning newsletter used to reach a few hundred subscribers. Today every library in the city is sharing it.

One tap opens the arts page. Another opens a match report. The newsroom keeps these pages in PostgreSQL, where Rae can correct them as news comes in.

Even with an index, each lookup takes 5 ms here. The server that accepts edits, the **primary**, has one connection available for these readers. During a rush another request arrives every millisecond.

Rae can’t expand the primary this morning. What happens when readers arrive faster than the server answers?

Each wave brings 480 readers. At least 95% of all readers must see their story within **200 ms**.

Run the original site first. Missing reads gave up in line. Late reads got a reply after the deadline.

| In 100 ms | Requests |
| --- | --- |
| Arrive | 100 |
| One connection can finish | 20 |

Where do the other 80 requests wait?

Rae can rent a **read replica**, a second database server that keeps a copy of every story and follows changes from the primary.

Node.js sends edits to the primary. A separate cable carries changes to the replica. Node.js needs its own cable to ask the replica for a story.

The copy has four connections reserved for reading. Each lookup still takes 5 ms. Four people can now read at once while the original server stays free for edits.

That capacity costs another machine. The extra server can answer questions, but Rae still has only one place to save changes.

Choose **No reads** to keep every lookup on the primary. It always has the committed story, but the line grows during a rush.

**All reads** sends every lookup to the replica. **Public reads** leaves the editor’s checks on the primary. Both policies serve the crowd. They differ when Rae checks her own edit.

## Goal 2 · The concert moves to Saturday

At Moonrise News, Rae hears that Friday’s outdoor concert has moved to Saturday. She corrects the headline.

The replica still serves the morning crowd. Rae checks the story 100 ms after saving. Can the site serve both audiences?

Keep 95% of public reads within **200 ms**. Rae must see Saturday within 200 ms of opening the story again.

Measure first. In Record versions, compare the primary and copy when Rae checks.

| Version | Concert |
| --- | --- |
| 1 | Friday |
| 2 | Saturday |

Which version can each machine return when Rae refreshes?

In **asynchronous replication**, PostgreSQL can confirm the edit as soon as it commits locally. Work continues on the second machine.

The gap between a save and its appearance on the copy is called **replication lag**. With **All reads**, Rae’s check falls inside that gap.

Keeping every reader on the primary would bring back the original queue. Which checks actually need the newest version?

## What you learned

A **read replica** lets another machine answer questions about the same stories. The primary still receives every edit.

Rae could verify a save immediately by reading from the primary. Public readers got more capacity and accepted a short delay before seeing corrections.

## Review notes

A working PostgreSQL path. Place one read replica and wire both replication and queries. Retain puzzle.
