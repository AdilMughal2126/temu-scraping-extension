# Demo Video — Production Plan

## Overview

| Property | Value |
|----------|-------|
| Tool | Remotion (React-based programmatic video) |
| Target length | 60–75 seconds |
| Output resolution | 1920×1080 @ 30fps |
| Target platform | LinkedIn (native video upload) |
| Project location | `~/Desktop/my-projects/temu-scraper-demo/` |

---

## Clips

All clips live at `~/Desktop/temu-demo-clips/`.  
Check exact duration in QuickTime Player → Cmd+I for each file.

| File | Content | Est. Size | Trim end |
|------|---------|-----------|----------|
| `product-scrape.mov` | Scraping a single product page | 21 MB | −2s |
| `search-scrape.mov` | Search scrape + progress bar filling | 53 MB | −2s |
| `Data-table.mov` | Data tab — sort, filter, results | 41 MB | −2s |
| `Data-export.mov` | Export tab → CSV download | 16 MB | −2s |
| `bulk-scrape.mov` | Bulk scrape — paste URLs + progress | 38 MB | −2s |

### How Remotion trims clips

Remotion uses the `trimAfter` prop on `<OffthreadVideo>` (values are in **frames**, not seconds).  
To cut the last 2 seconds at 30fps:

```tsx
// First get the clip duration (useVideoConfig or hardcode after measuring)
const TRIM_END_FRAMES = 2 * 30; // 2 seconds × 30fps = 60 frames

<OffthreadVideo
  src={staticFile("clips/product-scrape.mov")}
  trimAfter={clipDurationInFrames - TRIM_END_FRAMES}
/>
```

`OffthreadVideo` is preferred over `Video` for rendering — it decodes frames off the main thread and produces frame-accurate exports.

---

## Video Structure / Storyboard

Total target: **~65 seconds** at 30fps = ~1950 frames

```
┌─────────────────────────────────────────────────────────┐
│  INTRO           3s   Logo mark animates in + title     │
│  HOOK            3s   "Stop scraping Temu by hand."     │
│  CLIP 1          9s   Product scrape                    │
│  LABEL           2s   "Single product → instant data"   │
│  CLIP 2         11s   Search scrape + progress          │
│  LABEL           2s   "Entire search page, paginated"   │
│  CLIP 3          9s   Data table                        │
│  LABEL           2s   "Filter · Sort · Review"          │
│  CLIP 4          7s   Export CSV                        │
│  CLIP 5          9s   Bulk scrape (optional)            │
│  STATS           4s   Animated numbers reveal           │
│  OUTRO           4s   Logo + handle + CTA               │
└─────────────────────────────────────────────────────────┘
```

---

## Remotion Project Structure

```
temu-scraper-demo/
├── public/
│   └── clips/
│       ├── product-scrape.mov
│       ├── search-scrape.mov
│       ├── Data-table.mov
│       ├── Data-export.mov
│       └── bulk-scrape.mov
├── src/
│   ├── Root.tsx              ← registers <Composition>
│   ├── MainVideo.tsx         ← master sequence (all scenes in order)
│   ├── tokens.ts             ← design tokens (colors, fonts)
│   └── scenes/
│       ├── Intro.tsx         ← logo mark + title animation
│       ├── Hook.tsx          ← text reveal "Stop scraping by hand"
│       ├── ClipScene.tsx     ← reusable: video + label overlay
│       ├── StatsReveal.tsx   ← animated stat numbers
│       └── Outro.tsx         ← logo + LinkedIn handle + CTA
├── package.json
└── remotion.config.ts
```

---

## Design Tokens (matches extension)

```ts
// src/tokens.ts
export const tokens = {
  bg:      "#0D0F16",
  surface: "#13161F",
  border:  "#252838",
  accent:  "#FF5C1A",
  text:    "#E8E9F0",
  muted:   "#7B7E94",
  success: "#22C55E",
  indigo:  "#5B5BD6",
  violet:  "#7C3AED",
};
```

---

## Key Remotion APIs to Use

| Need | API |
|------|-----|
| Play a clip with trim | `<OffthreadVideo trimAfter={n} />` |
| Time-shift a scene | `<Sequence from={frame} durationInFrames={n}>` |
| Animate values | `interpolate(frame, [0, 30], [0, 1])` |
| Springy entrance | `spring({ frame, fps, config: { damping: 14 } })` |
| Static assets | `staticFile("clips/product-scrape.mov")` |
| Current frame | `useCurrentFrame()` |
| FPS / dimensions | `useVideoConfig()` |

---

## Scene Details

### Scene 1 — Intro (3s = 90 frames)
- Black background (`#0D0F16`)
- Logo mark (2×2 grid SVG) scales in with `spring()`
- "TEMU SCRAPER" text fades + slides up with `interpolate()`
- Subtitle: "Chrome Extension" in muted mono type

### Scene 2 — Hook (3s = 90 frames)
- Large centered text: **"Stop scraping Temu by hand."**
- Word-by-word reveal using staggered `<Sequence>` per word
- Accent underline animates under "by hand"

### Scene 3–7 — Clip Scenes (each 9–11s)
- `<OffthreadVideo>` fills most of the frame
- Bottom-left label badge slides up: e.g. `"Product Scrape"`
- Optional: accent-colored progress callout overlaid during search clip

### Scene 8 — Stats Reveal (4s = 120 frames)
- Dark card, 3 stats animate up with spring:
  - `100+ products` per search
  - `CSV + JSON` export
  - `Bulk scrape` any URL list
- Each stat staggers by 15 frames

### Scene 9 — Outro (4s = 120 frames)
- Logo mark + name
- Your LinkedIn handle (e.g. `@adilkhursheed`)
- CTA text: `"Link in comments"`
- Subtle fade to black

---

## Build Steps

1. **Scaffold project**
   ```bash
   cd ~/Desktop/my-projects
   npx create-video@latest temu-scraper-demo
   ```

2. **Copy clips**
   ```bash
   cp ~/Desktop/temu-demo-clips/*.mov ~/Desktop/my-projects/temu-scraper-demo/public/clips/
   ```

3. **Measure clip durations** — open each in QuickTime → Cmd+I, note duration in seconds, multiply by 30 for frame count

4. **Build scenes** — write each scene component in `src/scenes/`

5. **Preview** — `npm run dev` opens browser preview at `localhost:3000`

6. **Render**
   ```bash
   npx remotion render MainVideo out/temu-demo.mp4
   ```

7. **Upload** — upload `out/temu-demo.mp4` directly to LinkedIn (no YouTube link — native video gets 3–5× more reach)

---

## Checklist

- [ ] Scaffold Remotion project
- [ ] Copy clips into `public/clips/`
- [ ] Measure exact duration of each clip (QuickTime Cmd+I)
- [ ] Write `tokens.ts`
- [ ] Build `Intro.tsx`
- [ ] Build `Hook.tsx`
- [ ] Build `ClipScene.tsx` (reusable)
- [ ] Build `StatsReveal.tsx`
- [ ] Build `Outro.tsx`
- [ ] Wire everything in `MainVideo.tsx`
- [ ] Preview and tweak timing
- [ ] Final render to MP4
- [ ] Upload to LinkedIn
