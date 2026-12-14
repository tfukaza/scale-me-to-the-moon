# The shared machine

*Junior*

Paper Kite Studio has ten units of compute. Deliver one urgent trailer, then a whole batch of previews.

One trailer needs to finish sooner. A whole batch needs more simultaneous work. Can both fit on one machine?

## Goal 1 · First cut

Uma needs the trailer by 6.1 s. RabbitMQ gives it to the first available FFmpeg encoder. On one unit the encode alone takes ten seconds.

An image packages an application. Running it creates a container. Kubernetes places a group of containers called a Pod on one host. Each square reserves one unit of compute. Four units halve the time for one encode here.

## Goal 2 · Ten previews

Now ten artists submit a preview each at 1 s. All ten have to arrive by 12 s. You still have the same ten squares.

A Deployment keeps the requested number of copies running. Each FFmpeg Pod takes one video at a time. Four units make one video twice as fast, but four one-unit Pods can process four videos together.

## What you learned

A larger encoder finishes one file sooner. Independent copies can work on several files at once. Both draw on the same finite machine.

## Review notes

FFmpeg and a connected host are supplied. A Pod must fit on one machine. Retain puzzle.
