# 19 · The last launch part

**Which receipt can claim the only nozzle?**

Ada and Bo ask for A1 ten milliseconds apart. A successful hold returns a capsule stamped with a hold number. The nozzle stays on the shelf until pickup. Both requests may see an empty reservation at the app. Compare the second capsule with the owner on the row as the write takes effect.

Ada abandons H1. Bo returns for H3 after H1 expires. Someone offers Bo’s badge with H1, then Ada’s badge with H3. Can either pair take the nozzle? Bo reserved A1 at the east counter but must collect it with H3 at the west counter. Will a blanket check of every stamp get in his way? Separately, Cy tries to claim the tank B7 exactly as H4 expires. An expiry time is the first forbidden instant.

Grade all eight replies within 200 ms and check the two records after pickup. A successful sale removes the physical part from available stock. A hold reserves it temporarily. Both applicant and receipt can change independently between visits.

## Study notes

Reuse the existing FieldSession engine, its conditional writes and clock, with a declarative inventory profile. The application converts stored part identities and returned hold stamps into deliveries. The inventory and expected contents live in the profile. No second clock runs. The same parts can be reassigned to unrelated reservations in tests.

This follows the [interview booking exercise](https://interviewloop.dev/system-design/ticket-booking-system/) about concurrent holds and the live Last seat campaign. The expiry boundary and simulated service times are game assumptions. Payment processing sits outside the experiment.

### Playtest

The phone starter scored 3/8. Enforcing all four stamps even with a conditional hold scored 7/8. Bo’s valid cross-counter pickup failed. Releasing the counter constraint kept the buyer, hold and deadline checks and shipped A1 at 3,340 ms for 8/8. The deterministic test exercises all 32 combinations, including the wrong hold, wrong buyer and exact-expiry cases individually. Replacing the nozzle in storage with fins still wrote the expected sale but broke one delivery.

A hold request asks for a numbered receipt. Its pallet arrives empty. At pickup the pallet carries the actual capsule. Open **Order**, **Before write**, then **Refused** or **Delivery**. Compare the old H1 presented by Bo with the H3 now on file. For the last pickup the same H3 appears on both sides. Only the counter differs. Ignoring hold ID gives the correct final owner despite two incorrect replies.
