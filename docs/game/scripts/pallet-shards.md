# Pallet yard · shards

Two studios send different reels at the same time. A warehouse processes one tray at a time. Predict which warehouse backs up if both shapes go to the same machine. Now collect the reels. Why must the empty trays use the same key as the loaded trays?

## Model notes

Paired replay on the shared engine. The sorter, tray transport and warehouse service are application operations. The engine owns time, broker order and cache state through shared resources. The profile supplies the load and deadlines. See the yard playtest report for tested builds.

The receiving bay holds two waiting requests in addition to the tray being serviced. Follow the third arrival at a full bay. Does the record on the shelf disappear? Compare with one more waiting place under the same burst. What would reduce the time spent waiting?

The shared queue helper admits or rejects work before service. The application returns a rejection and retains the packet identity. The scenario sets the queue limit and burst. The newsroom uses the same bounded handoff with unrelated records.
