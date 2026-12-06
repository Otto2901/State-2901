---
name: frontend-website-rules
description: Use when building or restyling a website or landing page from scratch or from a reference image/screenshot - single index.html with Tailwind CDN. Covers matching a reference exactly, the localhost serve + screenshot compare loop (at least 2 rounds), brand_assets/ usage, and anti-generic visual guardrails (colors, shadows, type pairing, motion, interactive states).
---

# Frontend website rules

## Always do first
- Invoke the `frontend-design` skill before writing any frontend code, every session.
- Check the project's `brand_assets/` folder before designing (see Brand assets).

## Reference images
- **With a reference image:** match layout, spacing, typography and color exactly. Swap in
  placeholder content (images via `https://placehold.co/`, generic copy). Do not improve or
  add to the design.
- **Without a reference:** design from scratch with high craft (see guardrails below).
- Screenshot your output, compare against the reference, fix mismatches, re-screenshot.
  Do at least 2 comparison rounds. Stop only when no visible differences remain or the
  user says so.

## Local server
- Always serve on localhost. Never screenshot a `file:///` URL.
- `<skill>` = `C:/Users/dark/Desktop/AI Workspace/.claude/skills/frontend-website-rules`
- Start in the background, from the project root:
  `node "<skill>/scripts/serve.mjs" . --port=3000` → `http://localhost:3000`
- If the server is already running, do not start a second one (the script exits cleanly
  when the port is taken).

## Screenshot workflow
- `node "<skill>/scripts/screenshot.mjs" http://localhost:3000 [label] [--width=390]`
- Saves to `./temporary screenshots/screenshot-N[-label].png` (auto-increment, never
  overwrites). `--out=<dir>` to change the folder. It also prints page errors; any page
  error is a failure.
- Default width is 1440 (desktop). Also shoot `--width=390` for mobile.
- Uses Playwright from the npx cache + the newest installed Chromium. If missing, run once:
  `npx -y playwright@latest --version`.
- Read the PNG with the Read tool and analyze it directly.
- When comparing, be specific: "heading is 32px but reference shows ~24px", "card gap is
  16px but should be 24px".
- Check: spacing/padding, font size/weight/line-height, colors (exact hex), alignment,
  border-radius, shadows, image sizing.
- To show screenshots to the user, publish them as an Artifact (base64-embedded), not
  as a sent file.

## Output defaults
- Single `index.html`, all styles inline, unless the user says otherwise.
- Tailwind via CDN: `<script src="https://cdn.tailwindcss.com"></script>`
- Placeholder images: `https://placehold.co/WIDTHxHEIGHT`
- Mobile-first responsive.

## Brand assets
- Always check `brand_assets/` before designing. It may hold logos, color guides, style
  guides or images.
- If assets exist, use them. No placeholders where real assets are available.
- If a logo is present, use it. If a palette is defined, use those exact values. Do not
  invent brand colors.

## Anti-generic guardrails
- **Colors:** never the default Tailwind palette (indigo-500, blue-600, ...). Pick a custom
  brand color and derive from it.
- **Shadows:** never flat `shadow-md`. Use layered, color-tinted, low-opacity shadows.
- **Typography:** never the same font for headings and body. Pair a display/serif with a
  clean sans. Tight tracking (`-0.03em`) on large headings, line-height `1.7` on body.
- **Gradients:** layer multiple radial gradients. Add grain via an SVG noise filter.
- **Animations:** only animate `transform` and `opacity`. Never `transition-all`. Use
  spring-style easing.
- **Interactive states:** every clickable element gets hover, focus-visible and active
  states. No exceptions.
- **Images:** gradient overlay (`bg-gradient-to-t from-black/60`) plus a color treatment
  layer with `mix-blend-multiply`.
- **Spacing:** intentional, consistent spacing tokens, not random Tailwind steps.
- **Depth:** a layering system (base → elevated → floating), not everything on one plane.

## Hard rules
- Do not add sections, features or content that are not in the reference.
- Do not "improve" a reference design. Match it.
- Do not stop after one screenshot pass.
- Do not use `transition-all`.
- Do not use default Tailwind blue/indigo as the primary color.
- Project-specific rules (a project's own CLAUDE.md, memory rules such as "no em dashes"
  on Nahrein) override these.
