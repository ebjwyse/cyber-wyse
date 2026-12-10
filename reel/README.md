# reel

How the cyber-wyse project videos are made: every tool is filmed in use, with no stills or mock-ups.

- `rec.js` drives a real Chrome session (Playwright) for each tool: clicks, typing and scrolling, with a visible cursor. It records frames through Chrome's screencast and keeps their real timestamps.
- `mock.js` holds the scripted model replies used while filming, so each run is repeatable. The tools themselves run unchanged.
- `player/term.html` plays back terminal sessions for the projects that ran on local hardware. The commands and output come from `replays/*.json`, which `replays/build_term.py` builds from each write-up's own code blocks.
- `agent-run/` runs the real `agents/agent_local.py` with a stand-in model client: its tools (calculator, files, workspace confinement) do real work.
- `cards.js` renders the title cards, `assemble.py` turns frames into clips, and `render4.py` cuts the five area videos with ffmpeg.
