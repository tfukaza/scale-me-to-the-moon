# The recall · byline correction

Can Moonrise confirm a new tank within 200 ms and deliver its latest revision to every crew? The rush is over. A tank used in 73 models must change. Replacing the master costs 3 ms and each embedded copy costs another 3 ms. A master tag needs a pickup when the order comes in.

Try the rush layout again. A fast acknowledgement can leave some copies behind while a crew opens the last blueprint. Waiting for the entire rewrite has its own cost. Compare the revision on the first delivered tank with the one on the new master. Other crews still need the five newest models with this tank. Can you satisfy both kinds of requests without delaying confirmation?

## Study notes

Reuse the same order, shared component, index and single-lane edit operations as The parts catalog and The depot opens. The profile changes the number of dependents, pace and target. A scheduled background edit can interleave with waiting reads. Every confirmed order is checked for the requested revision independently of index speed. See [the original correction](byline.md).

Follow the same kit through **Stored row** and **Delivery**. A fresh master can replace an old tank from a row still awaiting an update. Trace the first old tank as well as the last successful delivery.
