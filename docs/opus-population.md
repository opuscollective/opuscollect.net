# Opus Population and joining

Bogo's brief, 2027-01-01. Preview only. No migration.

## What it is
The number of creatives who are really part of Opus, in the world and in a city. It is the one statistic a city has. It replaced real-world population, which said nothing about Opus.

## Who is counted
| Situation | World | City |
| --- | --- | --- |
| Published, email confirmed or invited, shown in World, shows their city | yes | yes |
| The same, but hides the city, shows a region only, or gave none | yes | no |
| "Show me in World" off, draft, hidden by moderation, access ended, deleted | no | no |
| Studio, group, sample listing | no | no |

A suburb counts toward its city. One person is one, however many pages they have. Blocking does not change the number: a number that changed would tell someone they were blocked.

Counted from the rows on every request, so changes show at once and simultaneous joins cannot be lost. At a very large size this becomes a summary table; nothing else has to change, because one function answers.

## Joining
Three questions, then the world grows. The profile is a draft after the second question and goes live with the third, in one request. The server's answer to that request carries the new numbers and `grew`. The screen moves from n - 1 to n only then. `arrival:<userId>` in KV makes it once: `due` while the welcome is unfinished, `seen` after.

Location: the browser's permission is asked for by the press alone. The point is matched to a city on the device with the bundled list, then dropped. Only the city's id is sent. Refused, slow, unsupported and unmatched all lead to the search, in kind words.

Someone without a city has a whole membership: the worldwide welcome, search, messages, remote Sessions (their own clock), Discord roles.

## Built, and not built
Built: setup, the city moment, the first creative, the worldwide welcome, invitations from it, the city card, map labels and both searches, privacy and the checks.
Not built: a live number that changes while you watch, history or growth over time, milestones, a neighbourhood level, telling a city's followers that someone joined.

## Checked
`scripts/qa-onboarding/population.mjs` (local Chromium). Not verified: Safari, a real iPhone, a real email, the deployed preview.
