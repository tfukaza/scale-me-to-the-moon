# Which pipe was mine?

[Database design](../blueprint-library.md) · [Try the design preview](http://localhost:5173/preview/blueprint-library)

## The first shift

Rae is fitting out a small rocket called Moth. She sends the lunar repair desk a purple pipe design. Every port has a replicator. Your service has to remember which pipe to print when she comes back.

The desk already has a server and a database. Follow the purple pipe to the database. A receipt comes back. Now Rae asks for her Moth pipe. Her request carries two words, **Rae** and **Moth**. It leaves the color blank. See what the server finds. Look in the drawer after printing. The database still has the design.

Bo docks with a rocket he also calls Moth. His pipe is green. Watch where the second save lands. Before Rae returns, point to the pipe you think she’ll get.

The server stamps an address on every save and lookup. We call that address a **key**. With an empty stamp, every request opens the same drawer. Fit a field from the request into the stamp. Replay the same orders. Can Rae and Bo each get their own color? Watch which words appear on the drawers and which pipe comes back.

Rae has a second rocket, Kite. This one uses an orange pipe. She saves it and heads straight back to Moth. Can we still find her purple one? You can fit both words into a single address. When two fields together identify a record, that’s a **composite key**.

One last trip. Rae changes Moth to green. Bo’s Moth is green too. How many records should the desk keep? Watch which drawer changes. Rae checks Moth and Kite. Bo checks his Moth. A pipe’s color is allowed to change. The words Rae brings back tell us which record to open.

## For the designer

Give the player one choice, the fields under the server’s key stamp. Leave both fields available from the start. The two pilots have unique account handles and each reserves a unique rocket name within that account. There is one pipe position per rocket. Teach naming limits before adding another slot. A customer’s name alone works in the one-rocket case.

The first save and read establish persistence. The drawer still holds purple after the first read. Bo exposes the shared slot and the rocket-only key. Kite exposes the owner-only key. Replacing the color and reading three records checks that the updated address stays independent. A player who fits both fields early can keep them. Ask that player to predict the record count and compare with a stamp removed.

Show a receipt only after a confirmed write. On a miss put the requested and returned samples together, keep the replaced row visible in replay, and let the player change the stamp in place. Rerun from the empty shelf with the same orders. The printer never guesses a color. A delayed response and a wrong value should be distinguishable, but the first shift has no speed target.
