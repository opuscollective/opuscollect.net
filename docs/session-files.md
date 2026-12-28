# Files in a Session: feasible, not built (2026-12-28)

Bogo's brief asks for WAV, MP3, FLAC, AIFF, MIDI, ZIP, stems and project files, and to evaluate 500 MB and seven days without committing to either. **It is feasible on what Opus already pays for. It is not built, so that it does not hold up Sessions.** Nothing in the product mentions it.

## What it takes
- **Upload**: the Worker accepts 100 MB in one request, so larger files go in parts (R2 multipart). Browser to R2 directly with short-lived signed part addresses is the lighter route; it needs R2 access keys as a Worker secret and one CORS rule on the bucket.
- **Reading**: only through the Worker, permission re-read each time, as Sounds do (`serveFile`). No public or signed download address.
- **Who**: chosen per file, never "whoever is in the room". Joining a public Session gives no access to what was shared before. Never in anyone's Library.
- **Going away**: an R2 lifecycle rule on the prefix (deletes within about a day of expiry) and a date checked on every read, so it is closed at the exact time.
- **Safety**: ZIP and project files are never opened by Opus, always sent as a download, never run or previewed; size and type checked on the server; a per-member allowance; report and removal.
- Table: migration 0057 at the earliest.

## Cost (Cloudflare's published prices, read 2026-12-28)
Storage $0.0185 per GB-month (accounts from before 2027 keep $0.015 until 2027-03-15), the first 10 GB-month free; no charge for downloads; writes $4.50 and reads $0.36 a million after a free million and ten million.

| Shared a month | Kept 7 days, average held | A month |
| --- | --- | --- |
| 100 files of 50 MB (5 GB) | 1.2 GB | $0 |
| 1,000 files of 100 MB (100 GB) | 23 GB | about $0.25 |
| 2,000 files of 500 MB (1,000 GB) | 233 GB | about $4.13 |

The free 10 GB is shared with every sound and picture on Opus. The real risk is abuse, not price: allowances matter more than the size limit.

## Recommended first version
100 MB a file, 1 GB a member, seven days, chosen people only, behind a switch. Raise to 500 MB once parts are proven on a phone.
