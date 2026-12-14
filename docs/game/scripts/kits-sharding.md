# 10 · Split the load

Eight loaded pallets arrive in a rush. Every one needs a write. Each has a part stamp marking its family. Can two PostgreSQL owners divide the work without losing the next four lookups?

Connect B, then set the stamp filters for loaded and empty pallets. Sending all families to the same disk moves the queue. A mismatch can send an empty tray looking for a kit on the wrong shelf. Check both the wait and the returned pieces.

## Study notes

Reuse service lanes and owner selection in PacketLine. The application routes writes and reads independently by stamp. This is initial placement on two stores, a smaller experiment than the four-server workshop. No live migration.

## Inspect the return address

Compare the owner on the previous save receipt with the owner visited by an empty tray. Two filters can each select two families yet disagree on which ones. Follow the family stamp on the missed tray.
