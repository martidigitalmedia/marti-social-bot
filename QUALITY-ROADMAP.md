# Content quality roadmap

The founder's bar: Marti's own posts must look as good as our best website work (cinematic, AI-era, premium).
Reel v2 was judged "somewhat better, not top-notch yet" (21 Dec 2026). It is used for the 22 and 23 Dec reels while
we keep upgrading. Rules stay the same: free tools only, no Claude tokens for rendering, original work (no stock
templates), facts only from `site/src/lib/site.ts`, examples clearly labelled, AI voice disclosed, files under 20 MB.

## Where we are

| Piece | Now | Tool |
|---|---|---|
| Reel v1 | Text cards with a synthesized beat | `tools/studio.cjs` |
| Reel v2 | Voice-led explainer: Kokoro voice, word-by-word captions, punch-ins, an example listing being fixed | `tools/reel2.cjs` + `reel-scripts/<post>.json` |
| Reel v3 (samples, 21 Dec) | Scene kit with two themes (paper, night). Full hook on frame 1, kinetic type with highlighter, hand-drawn notes, whip wipes, sound effects, af_heart voice, "Follow for Part 2" end card | `tools/reel3.cjs` + `reel-scripts/v3/*.json` |
| Reel v4 (23 Dec) | Cinematic: real light, glass, 3D, italic accent, sound design. The standard is `REEL-STANDARD.md`, enforced by `tools/check-reel.py` | `tools/reel4.mjs` + `reel-pages/*.html` + `reel-scripts/v4/*.json` |
| Carousels | Flat text on navy or topic colours | `tools/studio.cjs` |
| Stories | Static JPGs | `tools/studio.cjs` |

## Next upgrades, in order

1. **Measure v2.** Once the 23 and 24 Dec reels have been live for 48 hours, compare their views, watch time and shares with the v1 reels (from `stats.json`). Keep what works.
2. **Reel v3 with more scene variety.** Not always a phone. Add:
   - split-screen before/after;
   - animated charts and number counters (fees, margins);
   - a product turntable;
   - mask-wipe transitions;
   - designed whoosh and impact sounds.
   Use 5 rotating scene kits, so two reels in a row never look alike.
3. **Better voice.** Test other Kokoro voices (male and female), pacing and emphasis. Best of all is the founder's own weekly voice note, with captions from faster-whisper (free, offline).
4. **Carousel v2.** A cinematic first slide (depth, light, mockups), then a clean design system for the inside slides.
5. **Video stories.** 6–8 second animated MP4 stories (teaser, countdown, quiz reveal) instead of static images.
6. **Weekly writer writes reel scripts.** The Sunday Claude run adds a 7-beat `reel-scripts/<post>.json` for each post. Rendering stays code, so there are no extra tokens.
7. **LinkedIn-first pieces.** Founder text posts and LinkedIn-sized carousels with a professional tone.

## Edge cases every new format must pass

- Each file stays under 20 MB, because jsDelivr refuses bigger files and Meta can't fetch them.
- Captions stay readable over busy scenes: dark fade behind, 5-word maximum per line.
- Audio is normalized to social loudness (about -14 LUFS), with the music ducked under the voice.
- Example products are labelled as examples, with no invented results or clients.
- AI voice gets the caption note "Voiceover generated with AI.", plus Instagram's AI label where the API accepts it.
- No more than 5 hashtags, and no links in LinkedIn post text.
