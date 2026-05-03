# User Agent System — Blog Scenario (worked example)

> Status: draft for review. Companion to `user-system.md`. Behavior-level only.
>
> This doc describes what blog users *do* and *care about*, from their own perspective. It deliberately avoids implementation details. Underlying mechanics — endpoints, databases, sessions, tokens, how the platform actually stores and serves anything — belong in separate documents. The whole point of the game is for the *player* to design the infrastructure that fulfills these behaviors; the spec just says what the users want.

## Common to both roles

Every blog user — poster or reader — wants to participate in the platform. Before they can do anything else, they go through the same first-time setup. After that, they don't think about authentication anymore; they just use the platform.

### What a user is aware of about themselves

1. **Their username.** They pick it when they sign up. It is theirs alone.
2. **Their password.** They pick it when they sign up. It stays the same for as long as they're around.
3. **How they're feeling about the platform.** A satisfaction level that drifts based on how their actions go.
4. **A short memory of recent experiences.** Used when reflecting on how things have been going lately.

The user has no awareness of how the platform stores any of this, whether they're "logged in" in any technical sense, or how their requests are routed. They just know they signed up, they're in, and they can do things.

### First-time setup

When a user joins the platform, in order:

1. **Pick a username and password.** They invent both on the spot.
2. **Register.** They tell the platform: "I want an account with this username and password." If the platform doesn't accept after several attempts, they give up and leave with a strong negative impression.
3. **Log in.** They tell the platform: "I'm me — here are my username and password." Same fallback: repeated failure means they leave.
4. **Start using the platform.** From here on, they behave according to their role.

Once a user has logged in, they stay logged in for the rest of their time on the platform. They do not log in again, and they do not think about whether they're "still authenticated." They just use the site.

## Roles

The blog platform has two kinds of users.

### Poster

A poster is someone who wants to publish blog posts under their own name.

**What a poster wants:**

- A presence on the platform under a recognizable identity.
- To be able to publish a new post whenever they have something to share.
- To be confident that what they published actually went out.

**What a poster does, in order:**

1. Goes through first-time setup (register, log in).
2. Claims a blogger identity for themselves — a public name that other users can see and follow.
3. From then on, every few minutes: writes a new post and submits it under their blogger identity. (The actual content doesn't matter for the simulation; only that they wanted to publish something.)

**What a poster cares about each time they publish:**

- It actually went through.
- It happened reasonably quickly.
- The platform didn't lose their post.

### Reader

A reader is someone who wants to read other people's blog posts.

**What a reader wants:**

- To find posts on topics they're interested in.
- To keep up with bloggers they already like.
- For the platform to be responsive and to give them what they asked for.

**What a reader does, in order:**

1. Goes through first-time setup (register, log in).
2. Picks a handful of bloggers (3 to 7) to follow. They choose from whoever is around on the platform when they arrive.
3. From then on, every few seconds, does one of these things:
   - **Search.** Picks a topic they're curious about and asks the platform to find posts about it. If at least one match comes back, opens the top result and reads it.
   - **Check a followed blogger.** Picks one of the bloggers they follow at random, opens that blogger's latest feed, and reads the most recent post in it.

   They're noticeably more likely to check on followed bloggers than to search — roughly 70% feed-checks, 30% searches.

**What a reader cares about each time they act:**

- They got actual content back, not an empty result or an error.
- The content matched what they asked for — if they asked for a specific blogger's feed, they got *that* blogger's posts, not someone else's.
- It all happened reasonably fast.

## How users feel about the platform

Every time a user finishes one of their actions, they form an impression of how it went, on a continuum from "perfect" to "completely broken." Their overall satisfaction is a smoothed running impression of recent actions — one bad experience nudges them, a sustained pattern reshapes them.

**A single action's impression:**

- **Instant and correct** — the best possible experience. Pushes their feeling toward fully satisfied.
- **Slightly delayed** — still works, but they noticed. Pushes their feeling slightly down from perfect.
- **Sluggish** — they had to wait noticeably long for an answer. A clearly negative experience.
- **Unbearably slow** — long enough that they would have walked away in frustration. Effectively the same as a failure.
- **Failed** — the action timed out, was refused, or never came back. Strongly negative.
- **Wrong** — the action came back, but with the wrong content. Strongly negative.

The boundary between these isn't a hard threshold. A feed that loads in half a second feels good, one that takes a couple of seconds feels okay-but-noticeable, and one that takes much longer is just a bad time. Different actions have different patience budgets — users tolerate a slower upload than a slower feed-fetch.

**Over time:**

- A user who has had nothing but smooth, instant experiences trends toward fully satisfied (close to maxed out).
- A user with a steady mix of slow experiences settles somewhere in the middle.
- A user who has had a long string of failures slides toward fully unsatisfied and eventually leaves.
- A user's mood doesn't simply drift back to neutral on its own — it tracks whatever recent platform experience has been telling them.
- A happy user is more eager and acts more often. An unhappy user pulls back.
- A user who hits rock bottom gives up entirely. After a while away they may come back fresh, but with no automatic recovery while they're away.

**The single worst outcome is not even being able to get on the platform** — if a user can't register or log in at all, they never had a chance, and they leave with a strong negative impression that they don't recover from.

The platform's overall score is the average mood of the readers currently using it. Posters' moods matter too, but indirectly — an unhappy poster posts less, which means readers have less to read.

> The concrete math behind this — how each individual action gets scored, what tolerances apply to each kind of action, and how those scores combine into a running satisfaction value — lives in [`satisfaction-model.md`](./satisfaction-model.md).

## A user's journey

The game starts with the platform empty. Users arrive in waves.

1. **Posters arrive first.** A small handful of posters sign up over a short window. Each one claims a blogger identity once they're in.
2. **Readers arrive next.** A larger group of readers signs up over a longer window. Each one picks bloggers to follow from those who are already around.
3. **Steady-state use.** Posters publish every so often. Readers search and check feeds. Each user is on their own rhythm.
4. **Some users leave.** A user who has too many bad experiences gives up. They may come back later, fresh.
5. **The simulation resets.** When the scenario changes, everyone leaves and a new wave begins.

## Open questions

1. **Can readers change who they follow?** Default for now: no. They pick at sign-up and stick with it. A more lifelike version would let frustrated readers drop a blogger and pick up a new one.
2. **What topics do readers search for?** A small fixed set of topics is fine — the platform doesn't need to actually understand relevance.
3. **Population mix.** Initial guess: roughly 1 poster per 10–20 readers.
4. **Returning users.** When a user who left comes back, are they the same person (same username, same follow list, same blogger identity if they're a poster), or someone new?
5. **How patient is a user during sign-up?** This decides whether a transient hiccup costs the platform a population, or whether users are willing to retry a few times before giving up.
6. **Do unhappy posters affect the score directly, or only through reduced posting?**
