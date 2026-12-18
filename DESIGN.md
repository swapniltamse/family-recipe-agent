# Design

## Aesthetic anchor

A Marathi kitchen notebook: cream paper (#FDF6EC) with a 3% grain, terracotta ink (#B23C0B) for titles and actions, one turmeric accent (#E8A020) for the share image rule. Tiro Devanagari Marathi for headings, one regular weight, no italics; Mukta for body text (both cover Devanagari if Marathi text is added later). Ruled rows instead of cards, 8 px radius on controls, 12 px on panels.

## Less AI-made (Dec 18, 2026)

Swap said the site looked AI-made. Changes: Playfair Display and its italic intro (the default "warm serif" of generated pages) replaced by Tiro Devanagari Marathi; the numbered 1-2-3 step row replaced by one plain sentence; the intro runs the full column (no `34ch` cap); the family picture is mounted like an album print with a paper border; the painted backdrop is desaturated and dimmer (`saturate(0.55) sepia(0.2)`, 0.42 on desktop). Check new text with `wrap-scan.py`, which flags squeezed paragraphs.

## The cooks are the design (Dec 15, 2026)

- Each cook has a kitchen colour, in profile order: terracotta #C2410C, turmeric #B7791F, kokum #8E3B5E, curry leaf #4D7C3A, coconut husk #8A5A2B. It tints her card, her starter, her rules box and the ring round her portrait. Text stays in ink colours, so contrast never depends on her colour.
- Portraits are watercolour illustrations made from one family photo (`web/portraits/`, 320 px WebP, plus `sisters.webp` for the group). The original photo is not in the repo. Cooks without a portrait show their initial in their colour.
- The home page leads with the family picture, then one-tap starters (her signature dish), then the cook cards. Nobody has to face an empty box.
- Her tips appear as "her kitchen rules": two shown, the rest behind one tap.
- "Larger text" scales the root font size by 18.75%. Every size is in rem, so nothing else needs to change.

## Rules this site follows

- Phone first. Most visitors arrive from WhatsApp or LinkedIn on a phone. Every tap target is 40 px or taller; text inputs are 17 px so iOS does not zoom.
- One style per headline. No eyebrows, no uppercase labels, no coloured side borders.
- Motion: screens and kitchen rows enter with opacity plus an 8 to 10 px rise (320 to 360 ms, `cubic-bezier(0.22, 1, 0.36, 1)`), kitchen rows staggered 50 ms. The skeleton shimmer is the only `linear` animation. `prefers-reduced-motion` turns all of it off.
- Loading waits 300 ms before showing the skeleton, so fast answers do not flash.
- Errors always name what happened and give one recovery action (Try again, or the setup guide when the daily limit is reached).
- The share image (`web/og.png`) is rebuilt with `node tools/render-assets.cjs` from `tools/og.html`.
