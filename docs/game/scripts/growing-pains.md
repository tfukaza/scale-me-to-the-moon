# Tiny Orbit Scaling · Part 3 — Growing pains

## Design challenge

Three servers hold printed links. Compare how many keys move before the rush and trace a producer edit during the copy. How will you know when switching is safe?

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Expand a running URL shortener before a televised premiere. Keep every printed ticket working.

Rehearse the move on a different three-server cluster. Can the broadcaster use every ticket while you copy and switch?

## Goal 1 · A televised premiere

You operate Tiny Orbit’s short links. Once you select Ready, a national broadcaster will show your trailers in 18 simulated seconds. Three servers are already busy and producers are still correcting links.

Expand to four servers while keeping every printed URL working. Choose a routing plan on Node.js before Ready. During the 30-second run, pause whenever you need to build, connect or plan. Abandon or fail and the starting board returns. Each plan rehearses a cluster already using that rule.

Verify and switch before 18 s. Keep 95% within 200 ms, lose no edits and serve no wrong destinations. Move at most 240 links, keep the spread within 80 and spend at most $56/hr.

The run lasts 30 seconds. Pause to plan. Copying faster competes with visitors. A map with few moves can still leave one server overloaded.

Which design moves few enough links without overloading one server?

## What you learned

Preparing capacity and transferring ownership are separate steps. A fast copy can starve visitors. A premature switch can lose edits. Verify the data and leave time to handle the rush.

## Review notes

Choose routing before Ready. Place, wire, copy, catch up, verify and switch under load. Retain puzzle.
