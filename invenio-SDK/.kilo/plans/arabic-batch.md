# Arabic Batch — Autonomous Porting Plan

**PR:** #6 (create if missing from `auto/arabic-batch-<YYYY-MM-DD>`)
**Kotlin source:** `kotlin-source/Arabic/`
**TS target:** `src/providers/Arabic/`
**Total providers:** 39
**CF-protected:** 7 (Egydead pilot + 6 rollout)

## Contract
Follow `CODE_OF_CONTRACT.md`. Header comment format from `src/providers/German/Filmo.ts`.

## Batch A — Tier 1 Simple (11) — DONE 2026-10-07
- [x] Akwam (`Akwam`)
- [x] Cee (`CeeProvider`, JSON Android API)
- [x] aflaam (`Aflaam`)
- [x] alooy (`AlooyTvProvider`, dynamic domain discovery)
- [x] dt (`DimaToonProvider`, Cartoon→Others)
- [x] eishk (`eishk`, base64 links + packer unpack + 2-step watch POST)
- [x] eseek (`GessehProvider`, JSON+HTML server lists)
- [x] lody (`LodyNet`, vidlo ladder; SmartPlayer AES decrypt not ported)
- [x] syria (`SyriaLiveProvider`, AlbaPlayer/Clappr base64)
- [x] tu (`tunProvider`, Blogger JSON feeds + wixstatic ladder)
- [x] youtube (`YoutubeAr` — id deviates from Kotlin `YoutubeProvider`, taken by English; reuses English TS YouTube core, language `ar`)

**Commit + push after Batch A.**

## Batch B — Tier 2 Medium (10) — DONE 2026-10-07
- [x] Animerco (`animerco`, dynamic domain + nonce player_ajax POST)
- [x] Asia2tv (`Asia2tvProvider`, static sections)
- [x] CinemanaProvider (`Cinemana`, Shabakaty JSON API like Cee)
- [x] MyCimaProvider (`MyCimaProvider`, redirect base + Episodes.php AJAX; CF WebView bypass not ported)
- [x] Phoenix (`AnimePhoenixProvider`, phoenix_search AJAX + base64 servers)
- [x] Shahid4u (`Shahid4u`, slider + watch/download + canary filter)
- [x] bristegProvider (`BrstejProvider`, PHP site + xtgo two-hop; packer unpack not ported)
- [x] krmzy (`Krmzi` — id deviates from Multi `Krmzy`; sibling site krmzi.org, display "قرمزي")
- [x] tuk (`TukTukHd`, XSRF+Inertia + TukTukVIP ladder; SmartPlayer AES not ported)
- [x] yacin (`YacineTVProvider`, Live-only, Firebase token + XOR API)

**Commit + push after Batch B.**

## Batch C — Tier 3 Harder (11) — DONE 2026-10-07
- [x] CimaClubProvider (`CimaClub`, 13 sections + watch=1 POST)
- [x] Replaymatch (`FullMatchShows`, lang en per Kotlin; 22 leagues + pl.init regex)
- [x] animerift (`AnimeRift`, Firebase+JWT+unlock chain; session in-memory)
- [x] animewitcher (`AnimeWitcher`, Algolia+Firestore+per-name resolvers)
- [x] cimatn (`CimaTn`, Blogger feed chain; SmartPlayer AES not ported)
- [x] shahidwbas (`ShahidWBas`, ajax-search POST + liiivideo playlist)
- [x] topcinemaProvider (`TopCinema`, Server.php AJAX + vidtube file/label; packer unpack not ported)
- [x] tuniflix (`Tuniflix`, SeasonBx + recursive iframes; SmartPlayer AES not ported)
- [x] tvgarden (`Famelack` — id deviates from Multi `TVGarden`; lang en per Kotlin, GitHub JSON feeds)
- [x] viu (`Viu`, token lifecycle + playback map + subs)
- [x] wecimaProvider (`WecimaProvider`, JSON search + ajax/Episode + base64 servers; CF cookie session not ported)

**Commit + push after Batch C.**

## Batch D — CF Pilot (1)
- [ ] Egydead — set `requiresCloudflare: true`, use `cfFetch`.
- Verify: `CLOUDFLARE_CAPABILITY === 'full'` in the runtime.
- Verify: live CF challenge solves and returns a `cf_clearance` cookie.

**If pilot fails:** mark Batch E providers `blocked` with reason `"pilot failed"` and skip.
**If pilot passes:** proceed to Batch E.

**Commit + push after Batch D.**

## Batch E — CF Rollout (6)
- [ ] Anim3rb
- [ ] Anime4up
- [ ] Cimalight
- [ ] Elif
- [ ] Faselhd
- [ ] Witanime

**Commit + push after Batch E.**

## Done Criteria
- `npx tsc --noEmit` clean 3× in a row
- `npx vitest run` pass 3× in a row
- All 39 providers: `done` or `blocked` with reason in `PROVIDER_STATUS.md`
- All `done` providers: TS file + header + registration + contract test + unit test + status entry
- PR #6 open with required sections
- `AGENTS.md`, `CODE_OF_CONTRACT.md`, `PROVIDER_STATUS.md`, `README.md` updated

## Blocked Provider Reasons (allowed set)
- `"domain dead <date>"`
- `"HTTP <code> persistent"`
- `"auth required"`
- `"complexity exceeds window"`
- `"CF solver unavailable in runtime"`
- `"pilot failed — see Batch D notes"`
