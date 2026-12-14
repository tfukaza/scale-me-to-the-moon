# Tiny Orbit Scaling · Part 2 — The hash ring

*Junior*

Grow Tiny Orbit from four servers to five while movie fans follow existing links.

Four disks handled the festival. How much must move when a fifth joins, and where will edits go during the copy?

## Goal 1 · A fifth server

Tiny Orbit shortens movie trailer URLs. Four PostgreSQL servers hold 800 links. A fifth server joins tomorrow. Jo’s printed ticket must keep working after the change.

Node.js currently divides the hash by the server count and uses the remainder. Change that count and even old links can point somewhere else.

Same hash, new address

```
105 % 4 = 1
105 % 5 = 0
```

The record is still on the old server. Redirecting requests alone would leave Jo looking at an empty slot.

With **consistent hashing**, each server marks a position called a token on a circle. Start at the key and walk clockwise to the first token. Wrap around if necessary.

Follow Jo’s code, jo, from the gold mark to A. Add E between two positions. Only keys in the interval E takes over have to move. The ring mixes the hash bits to distribute nearby codes.

Compare prepared four-to-five server expansions. Each strategy starts with its own four-server map. Switching strategies on a running system would itself require moving data.

| Check | Target |
| --- | --- |
| Existing links | 800 |
| Move at most | 240 |

Which rule preserves most existing owners?

## Goal 2 · One busy neighbor

Tiny Orbit’s fifth server took part of one neighbor’s range. Two servers now hold much less than the others. The next ticket rush will spread across all 800 links.

Give server E a small range beside each original server. Each extra token is a **virtual node**. All four positions share one physical disk and one queue.

More boundaries take more routing metadata. They can even out record counts, but a single viral code still has one owner.

Compare the largest and smallest server counts after the move.

| Check | Target |
| --- | --- |
| Difference | At most 80 links |
| Move at most | 240 |

Can you divide the work more evenly without replacing the whole map?

## Goal 3 · Keep the ticket gates open

You run Tiny Orbit’s URL shortener. Four servers still hold the original links. This time you will install a fifth while fans scan tickets and editors correct destinations. The virtual-node map is prepared.

Ready starts a 30-second run. The game pauses for new instructions. You can also pause to build, cable and issue commands. Resume to let the work finish. A failed attempt restores your starting board.

Use five servers for at most $68/hr. Move at most 240 records and keep the spread within 80. Verify and switch before the rush at 22 s.

| Check | Target |
| --- | --- |
| Within 200 ms | 95% |
| Lost or wrong | 0 |

Select Ready to start the migration.

## What you learned

Modulo routing is simple, but changing the divisor moved most links. Stable tokens limited movement. Several tokens shared the load. Copying records and catching up on edits made the new map safe to use.

## Review notes

Two Measure experiments lead into a guided Ready run with concurrent edits. Retain puzzle.
