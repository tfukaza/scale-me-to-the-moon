# Nova Capacity · Part 2 — Room to grow

*Junior*

Nova Box Office opens sales on day 4. Fans need seat maps before the best seats disappear.

Nova’s next sale is four days away. Work back from opening time through the wait for both machines and Pods.

## Goal 1 · Before tickets go on sale

After opening night, Nova Box Office asks you to plan a whole week of seat sales. Fans usually browse a few shows at a time. Two rented machines handle that comfortably.

On day 4, a stadium tour goes on sale. Everyone wants to pick a seat at the same time. A map that loads after the front row sells out is little help.

The team runs copies of the map app in units called **Pods**. Each machine, or **node**, has room for two Pods in this exercise.

The forecast counts demand in small machines. On day 4 it jumps from two to six. That takes twelve Pods.

With **Dynamic** provisioning the pool can rent more nodes when Pods need space. A Pod waiting for space shows up as **Pending**.

Here a new node takes six hours to boot. Then the app takes another hour to start. A **Schedule** lets you pay for machines early. How much of the rush can you save?

Serve at least 99% of demand for at most 260 credits. No single shortage can last more than 12 hours.

After measuring, use the day slider below the result to inspect a particular day.

## What you learned

A ready machine still needs time to start the app. Work backward from ticket sales and allow time for both the node and its Pods to start.

## Review notes

Calendar · capacity and cost. Retain puzzle.
