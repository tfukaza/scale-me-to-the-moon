# The missing receipt

Maya has two purchases. The shop owes one credit for each purchase. A worker can tell the queue it is finished immediately or wait for the database. Follow the first delivery when the worker stops before saving. Then watch the second delivery when the save succeeds but the reply disappears.

Predict what the next attempt will find. A database can refuse a second insert with the same unique key. Which two events should share a key? Could a second real purchase be mistaken for a retry? Compare the receipt ledger with the orders and inspect the one damaged message that should be set aside.

The queue can deliver twice even when the balance changes once. Explain what must survive the worker restart and which other effects would still be unsafe.

## Model notes
A single unique ledger insert represents the effect. No external side effects. The broker retries unconfirmed deliveries up to three times.
