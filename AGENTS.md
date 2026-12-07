# Standing rules for every chat

Read `PROJECT_NOTES.md` at the start of every chat.

## Writing

- No em dashes in any text. Capital letter after a colon. Plain, simple wording, no marketing words.
- No teammate names anywhere. Publisher is "Yahya Automation", copyright line "© Yahya Automation" (no year).
- Icons only where they help understanding, not on everything.

## Code and releases

- Never edit `web/index.html` by hand; rebuild with `python build/build.py`.
- Never deploy, push, or delete anything without asking first.
- Follow the project structure in `PROJECT_NOTES.md`.
- Test every change in the browser (and the desktop app when it is affected) before saying it is done.

## Quality

- Every tool: easy to use without reading docs, clean layout, works in light and dark mode, fast. No lag when typing, scrolling, switching tools or opening the app. Long jobs run in a worker with a progress bar and never freeze the page. Big results load in pages or virtual lists. Sharp icons and images (SVG or high resolution), nothing blurry.
- Everything works on phones and tablets too: responsive layout, touch friendly controls, no hover-only features, and heavy tools warn before large downloads on mobile data.
- Every tool has its own small icon, in one consistent icon style across the app.
- Every tool has a short walkthrough that plays the first time it is opened (general tips on how to use it, not settings). It can always be replayed from the Walkthrough button in the left sidebar.
- Settings stay on the Settings page only. First-time and tool walkthroughs ask choices first, then tips, full screen.
- No needless scrolling on pages that fit on one screen.

## End of every chat

- Update `PROJECT_NOTES.md` (Progress: what was done, what is next) and make a git commit.
- If the message is just "continue", read the Progress section of `PROJECT_NOTES.md` and carry on from there using `Cursor prompts - BioLoom.md`.
