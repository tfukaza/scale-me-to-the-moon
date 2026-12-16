# A spare for every launch

## Junior extra shifts

Should we spend time building an engine when its plan changes or when someone asks for one? A repair shop now buys the same two engines the launch crews use. It needs one of each as soon as a change is confirmed. The repair order enters the lane first, with all six rocket orders right behind it.

The catalog's two presses still fit a tank to a nozzle and add a cone. A copy puts a value in the enclosing plan. A key asks PostgreSQL for another row. The tap on the engine output determines when to press it. On order, Node.js needs the ingredients each time. On save, it fetches the affected plans and presses each changed engine once. That finished engine travels with the row. Every copy of a finished engine has to change when a part changes, even if its plan uses a key.

Replace the shared nozzle within 30 ms. Give the crews 300 ms for the last rocket. Watch the pair of spares leave before the rockets. Try to save faster, then try to launch faster. Which of those improvements costs time on the other promise?

Now the shared nozzle and one tank change together. You have 100 ms to save the correction. The repair shop needs both engines within 52 ms and the last rocket must arrive within 256 ms. Can the same plan satisfy all three? Compare a saved engine with a saved plan by tracing the actions on the press before and after the correction.

## Study notes

Reuse the two-input recipe tree, press, PostgreSQL lane, edit steps, packing slips and optional lab saves. Scenario data declares both repair orders, changes and deadlines. The application routes engine-only orders through the same press and sends actual refresh work to Node.js before committing. The record store owns materialized values, dependencies and the staged refresh plan. Test the same mechanism on repeated books in a print order. No new request type or timer.

The first example order uses the existing inventory. The timed edit begins at 128 ms and the eight simultaneous orders arrive at 360 ms after the edit. As in the catalog, a row read costs 16 ms, a row write 7 ms, one stroke 12 ms and a hop 4 ms. The press reads affected engine plans plus distinct keys in one batch. Changed values are applied privately to the plans. All writes become visible together. The prebuilt result occupies its existing engine row. We omit storage pricing and assume a fixed size per row.
