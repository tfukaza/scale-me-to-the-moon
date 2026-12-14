# Guestbook

*New Grad*

The Driftwood Inn pays for a database server to store a few guest notes a day. Run the guestbook on one host and verify that guests can read each saved note.

A few notes fit on one host. What changes when several hosts need the same notes?

## Goal 1 · A note for the next guest

You maintain the Driftwood Inn’s digital guestbook. Guests use a tablet in the lobby to pass along tips to the next person staying in their room.

Jo is checking out of room 7. She taps Save on a tip for early risers. “Try the bakery. It opens at five!”

The tablet sends Jo’s tip to Node.js, which saves this row on a separate PostgreSQL server.

Example guestbook row

```
note_id: 1
room: 7
message: "Try the bakery. It opens at five!"
```

The room tells the app which tips to show. The **primary key**, note_id, identifies one exact note even when room 7 has several.

The inn used the same design as its busy booking site. There, several app servers need to share one database.

The guestbook has one tablet and only a few notes a day. The owner wants to stop paying for a separate database server. Can the app server handle both jobs?

The test saves Jo’s note, then asks for it by ID.

Get both checks to pass with zero separate database servers. First, measure the current setup to see which target it misses.

| Check | What Jo sees |
| --- | --- |
| Write acknowledgement | “Saved” |
| Readback | The exact bakery tip |

Which requirement would still fail even if both replies were correct?

**SQLite** is an **embedded database**. Its code runs inside Node.js, so the app can save and read a file on its own disk.

| Database backend | Where Jo’s note lives |
| --- | --- |
| Database server | On the PostgreSQL server |
| Embedded SQLite | In a file on the app server |

Both can return the same note. Adding the file gives Node.js a choice. The **Database backend** setting tells it which one to use.

SQLite allows one writer at a time per file. A second writer has to wait or retry. With a single lobby tablet and a handful of notes each day, that’s an easy trade for the inn.

If a chain of inns ran several app servers, each local file would have different notes. A shared PostgreSQL server gives every app the same records and can handle many writers at once.

## What you learned

An **SQLite** file belongs to its host. Imagine the inn adds a second app server with its own file. A note saved on one could be missing when the next visit goes to the other.

Where would both servers look for the same guestbook? That need for shared access can justify a separate database even before the site gets busy.

## Review notes

Working remote database and readback. Retain puzzle.
