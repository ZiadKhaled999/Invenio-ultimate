# Language-Correct Doctor Sweep

Tested: 2026-10-07. One query per language tag (only tags with ≥3 providers swept).

| Language | Query | Total | ok | empty | error | timeout |
|---|---|---|---|---|---|---|
| ar | فيلم | 39 | 12 | 11 | 14 | 2 |
| de | Tatort | 26 | 9 | 12 | 5 | 0 |
| en | Inception | 32 | 11 | 15 | 6 | 0 |
| hi | Dilwale | 7 | 2 | 1 | 4 | 0 |
| pt | Cidade | 11 | 1 | 8 | 2 | 0 |
| mx | Naruto | 6 | 2 | 1 | 2 | 1 |
| id | Avengers | 4 | 2 | 2 | 0 | 0 |

## Real live count
Total providers returning `ok` across all language sweeps (tags are disjoint, no double-count): **39**

- ar (12): Aflaam, AlooyTvProvider, AnimeWitcher, Asia2tvProvider, EgyDead,
  Esheaq, GessehProvider, LodyNet, Tuniflix, YoutubeAr, eishk, tunProvider
- de (9): Aniworld, Arte, Filmo, Filmpalast, FlixiTV, KinoKing, MediaCCC,
  Megakino, Serienstream
- en (11): DailymotionProvider, DisneyPlusProvider, HotStarMirrorProvider,
  InternetArchiveProvider, InvidiousProvider, KissKH, NetflixMirrorProvider,
  PrimeVideoMirrorProvider, TwitchProvider, WatchWrestling, YoutubeProvider
- hi (2): CineStreamProvider, MoviesDriveProvider
- pt (1): Doramogo
- mx (2): AnimeAV, Flixlatam
- id (2): Dubbindo, LayarKaca

## Dead languages
None swept has `ok = 0`. Untested (fewer than 3 providers each, 7 total):
fr (Movix, Yablom), es (AnimeYTX), it (AnimeWorld), ru (OKRU), tr (Temel).

## Caveats
- `ok` means "search endpoint answered with ≥1 result" (liveness only).
  DisneyPlus/HotStarMirror/KissKH are `ok` here but unusable end-to-end (see
  PLAYBACK_VERIFICATION.md and status table).
- CF-solve tab crashes in this sandbox undercount CF providers: several ar
  `error`s are `page.goto: Page crashed` (environment memory pressure under
  8 concurrent solves), not site failures.
- Raw per-language JSON: `/tmp/doctor-<code>.json` (scratch, not committed).
