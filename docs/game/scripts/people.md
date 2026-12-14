# People you may know

*Junior*

Help Jo discover new connections through people she knows without searching the entire network.

Jo wants mutual connections. What does a popular neighbor cost and which introductions could a limit hide?

## Goal 1 · Jo joins a professional network

You work on Orbit Connect. Jo wants to invite colleagues to a meetup. Opening her contacts gets slower every time the network grows, even though Jo knows only Bo and Cy.

PostgreSQL stores a pair of IDs for each connection. Without an index the service checks every pair, including people Jo has never met.

For a contact list, an index on each end of the pair lets PostgreSQL jump to Jo’s connections. Each new friendship updates those indexes, but the team can keep using its existing accounts table.

This tutorial also gives you a copy of the same connections in Neo4j. In a live service, keeping a second copy would mean making sure new friendships and removals reach both stores.

Return at least 95% correct within 200 ms.

Measure the installed design first. Check Storage work per request in the results.

| Request | Detail |
| --- | --- |
| Jo | Bo |
| Jo | Cy |

What work does the current design do to answer this request?

Read each entry as a pair of IDs in PostgreSQL. In a **graph database** like Neo4j, picture each person as a dot called a node and each friendship as a line called a relationship.

Connections

| Person | Connected to |
| --- | --- |
| Jo | Bo |
| Jo | Cy |
| Bo | Rae |
| Cy | Rae |

Start at Jo. Which two people can you reach without passing through anyone else?

## Goal 2 · Who else might Jo know?

Orbit Connect wants to suggest a guest Jo hasn’t invited. Bo and Cy both know Rae. A list of Jo’s existing contacts leaves Rae out.

A **hop** follows one relationship. A **traversal** repeats that step. At two hops, both paths lead to Rae. Exclude Jo and existing contacts, then show Rae once with two mutual contacts.

The SQL plan here finds Jo’s contacts, then searches the index again for Bo and Cy. A fixed two-step query can work well that way. What if the team also wants paths of three or more steps?

Neo4j lets us follow connections from each person we reach. That makes changing the path easy. Our replay charges one step to start each neighbor list instead of another index search. Both plans still pay for every neighbor they visit.

| Request | Detail |
| --- | --- |
| Through Bo | Rae |
| Through Cy | Rae |

What work does the current design do to answer this request?

SQL can join the connection table to itself. Neo4j uses a language called Cypher to describe a path. Each pair of parentheses represents one person.

Ask for a path

```
MATCH (j:Person {name:"Jo"})--(m)--(c)
WHERE c <> j AND NOT (j)--(c)
RETURN c, count(DISTINCT m)
```

Try Neo4j with one hop, then change depth. Three hops reaches farther but costs more. A cap stops after eight neighbors and can miss candidates.

## Goal 3 · Bo organizes a conference

At Orbit Connect, Bo adds 140 attendees. Jo still wants one strong suggestion. Expanding Bo’s entire contact list now dominates every search.

Even a graph database has to visit relationships. The number of paths can grow with every hop. Check the steps for the same suggestion.

A cap checks only the first eight connections per neighbor in this sample. It can miss someone deeper in a list. Rae is still a good answer only if the search finds her through both friends.

| Request | Detail |
| --- | --- |
| Bo | 142 connections |
| Cy | 2 connections |

What work does the current design do to answer this request?

## What you learned

An indexed table was enough for a contact list. Following stored relationships saved repeated index searches as paths grew. Even a graph has to visit Bo’s neighbors. A cap saves work at the risk of missing a good suggestion.

## Review notes

Follow two paths and bound expansion at a popular user. Retain puzzle.
