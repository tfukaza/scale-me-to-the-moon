# Pallet yard · shards

Two studios send different reels at the same time. A warehouse processes one tray at a time. Predict which warehouse backs up if both shapes go to the same machine. Now collect the reels. Why must the empty trays use the same key as the loaded trays?

## Model notes

Paired replay on the shared engine. The sorter, tray transport and warehouse service are application operations. The engine owns time, broker order and cache state through shared resources. The profile supplies the load and deadlines. See the yard playtest report for tested builds.
