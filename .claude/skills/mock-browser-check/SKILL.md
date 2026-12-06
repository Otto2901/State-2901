---
name: mock-browser-check
description: Use to visually verify UI changes in this workspace's Supabase single-page apps (State 2901 first) without touching the real backend - screenshot every screen with a fake Supabase client, click through key flows, catch page errors, and build a before/after comparison page for the user. Also covers the State 2901 ship steps (version bump, push gate, GitHub Pages check). Use before claiming any UI change works.
---

# Mock-browser check

The Claude-in-Chrome extension is never connected in this environment, and the user can
only check on their phone after a deploy. This skill gives real screenshots before that:
a headless Chromium loads the app from disk with a **fake Supabase client**. The real CDN
and `*.supabase.co` are blocked, so nothing reads or writes production data.

## Run it

```
node "<skill>/scripts/run.js" state2901 <outDir>
node "<skill>/scripts/run.js" state2901 <outDir> --only=home,rotation,adminpanel-list
node "<skill>/scripts/run.js" state2901 <outDir> --page=file:///<scratch>/head.html   # before shots
```

- `<skill>` is `C:/Users/dark/Desktop/AI Workspace/.claude/skills/mock-browser-check`.
  Put `<outDir>` in the session scratchpad.
- Output: one PNG per screen (`home`, `rotation-admin`, `adminpanel-list`, `profile`,
  `auth`, ...), the click-through log, and `errors: none` or the page errors.
  **Any page error is a failure. Fix it before going further.**
- **Before shots:** run `git -C <repo> show HEAD:index.html > <scratch>/head.html`, then
  pass `--page=file:///...head.html`. Take them before editing, or from HEAD at any time.
- Look at the PNGs with Read. Full-page shots show fixed bars, such as the tab bar,
  mid-page. That is an artefact of the capture, not a bug.

The runner finds Playwright in the npx cache and the newest installed Chromium by
itself. If Playwright is missing, run `npx -y playwright@latest --version` once.

## Mock data rules

- Mock rows must use the app's **real column names and id types**: `team_name`, `emoji`,
  string ids. A wrong field shows as "undefined" or empty and looks like an app bug.
- If a screen looks broken, first check the mock against the render code.
- Add data to `profiles/state2901.js` when a new module or table appears.
- A new project needs its own `profiles/<name>.js`, built from the same shape:
  - `page`
  - `initScript`: the fake `window.supabase.createClient` plus a fake session in localStorage
  - `screens`: each with `{name, setup(arg), arg}`, where setup runs in the page
  - optionally `flow(page, log, out)` and `loggedOut(page, url, out)`
- For a Vite or React app such as sermaye-takibi, point `page` at the dev server URL and
  intercept the Supabase REST calls with `page.route` instead of a global fake.

## Interaction checks

For a new flow, write a short Playwright script next to the profile, reusing its
`initScript`. Open the sheet or form, submit it empty (expect the validation toast and the
sheet still open), fill it, submit (expect the sheet closed), and check page errors.
`window.__calls` records every fake query and RPC, so you can assert what the app tried
to send.

## Show the user

The user reads Turkish and sees visuals best as an Artifact (SendUserFile did not render
for them). Run:

```
python "<skill>/scripts/compare.py" <scratch>/compare.html "Başlık" "Kısa açıklama" "Ekran|before.png|after.png" ...
```

Then publish the HTML with the Artifact tool and give the link. Say in the lead that the
data is sample data and the change is not live yet.

## State 2901 ship steps

Ship only after the screenshots are clean.

1. Bump `sw.js` `const CACHE = 'state2901-vNN'` **and** `var APP_VERSION = 'vNN'` in
   `index.html` to the same number.
2. Syntax-check the inline script:
   `node -e "...new Function(<script body>)..."` over each `<script>` block.
3. Commit with a message saying what changed for the user, plus the attribution lines.
   Commit only the files you changed. `supabase/` is untracked and not ours.
4. **Ask before pushing.** The user approves every push, with no exceptions.
5. After `git push origin main`, poll
   `gh api repos/Otto2901/State-2901/pages/builds/latest --jq '.status+" "+.commit[0:7]'`
   until it shows `built <sha>`, then confirm with
   `curl -s https://otto2901.github.io/State-2901/sw.js | head -1`.
6. Give the user a short phone checklist: close and reopen the app, then the specific
   screens and actions to try. Record the result in the project memory.
