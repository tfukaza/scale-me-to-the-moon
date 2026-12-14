# Is my print ready?

*Pallet Yard · a physical experiment with long-running work*

You run the Moonrise print shop. Lina drops off a diamond print, then Jo sends a circle. Their prints take longer than the counter can stay open. Each customer wants a claim ticket soon enough to leave and a way to check progress while the printer works.

A ticket bears the same mark as the job. What should happen if Lina uses hers straight away? The API can hand one out when the file starts arriving, when the job is recorded and handed off, or when Celery finishes. Imagine asking PostgreSQL for a job that has yet to arrive. What would the empty shelf tell Lina?

The queue lets Celery work on one print while the other waits. Look for both marks in the filing rack. Node.js can start a record there. Celery knows when a print starts and finishes. If those updates have nowhere to go, what will a customer see even after the print is ready?

Each check sends the claim ticket back to Node.js for a fresh copy of its record. This repeated request is called polling. Turn the dial at the customer dock. At one extreme the customers see an old answer for a long time. At the other they keep the desk busy answering the same question. Jo still needs that desk to accept a file.

Pick one mark. Predict what the printer, the filed card and the customer will each show at the instant the printer stops. Explain why all three can disagree, and find a setup that meets both customers' deadlines.

## Design and sources

The scenario supplies demand, timing limits and the starter. The application composes ticket release, job admission, worker updates and read-by-key. The shared upload service already models chunks, API pressure, a queue, worker slots, status queries and a single engine clock. The indexed row store retains the status updates. The late shift changes demand and the evidence required. Tests vary labels and deadlines independently from the work.

The [interview prompt](https://interviewsam.com/prepare/system-design/designs/background-report-jobs) asks how someone can leave and check progress later. [HTTP 202](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.3) permits unfinished work. Our shop promises more by requiring a usable first lookup. [Microsoft's asynchronous request-reply pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/async-request-reply) explains the status endpoint and pacing. [Google AIP-151](https://google.aip.dev/151) separates the operation handle, progress and eventual outcome.

This experiment assumes a reliable handoff once the job is queued. A shared row lets readers see the last committed state. Recovering abandoned work, atomically handing off to an external broker and resuming a partial print require separate mechanisms. Keep them out of the introductory challenge.

## The late shift

The next two files are payroll reports. The office wants the same quick updates as the print shop, but your clients can afford only five status checks between them. After the reports are delivered, the office needs proof of when each one entered the queue, started processing and finished. Can you answer that question if the customer missed the middle of the job?

Keep the package at Celery. Its claim ticket has the job mark. In PostgreSQL the matching card can be stamped over, or the machine can file each stamp as a new receipt. Look at the paper left in the rack after a finished job. Does the customer's copy tell the whole story? Choose a receipt and replay the instant it was written. Who filed it? Did the client ever see that version? Can a customer learn the latest status and still miss the first one?

The late shift uses the same API and worker. The file sizes, worker durations, arrival times, read budget and required proof are data. Ask for evidence from the indexed store after the run. The grade checks for three committed states for each job and counts actual polls. A live response still returns the newest stored status. Each stamp costs one indexed write in either mode. Extra storage is visible as the number of records. No separate transaction is implied. This toy history is a timeline of status changes within one run, without tamper protection or an independent audit service.
