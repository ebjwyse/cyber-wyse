# cyber-wyse

Source for **[cyber-wyse.com](https://cyber-wyse.com)**, Eamon Wyse's workshop for AI-partnered technical projects: agent governance, evaluation, security, local AI and a few builds for fun. Each project is written up on the site, and most come with a tool you can use in the browser.

Eamon is a senior producer with 30+ years across Apple, Autodesk, Wells Fargo, Google and the agency world, currently delivering enterprise AI assistants. This repo is the hands-on side of that work.

## What's here

| Folder | What it holds |
|---|---|
| [`site/`](site/) | The website exactly as deployed: pages, write-ups, images, downloads and every browser tool |
| [`agents/`](agents/) | The Python agent loops from *Building an AI Agent*: `agent.py` (teaching version), `agent_local.py` (real local tools, confined to a workspace) and `agent_live.py` |
| [`reel/`](reel/) | The tooling that films the project videos: scripted browser runs, title cards, a terminal replay player and the cutting scripts |

## The tools

All single-file HTML, with no build step and no framework. The tools that call a model go through `site/muse.php`, a small relay that keeps the API key on the server and uses free models by default.

**Agents & governance:** Handoff, Agent Bill, Agent Replay Live, Agent Replay  
**Trust & evaluation:** Eval Sheet, Memory Audit, Nexus v2, Plain English, Token Window, Promptwatch  
**Security:** Tool Guard, Log Lab, Entropy Meter  
**Builds:** First Pressing, Weather Window, Rust, The Lighterman's Tide, Smarter Than 1981 (adaptive shoot-'em-up)

Open any of them at `cyber-wyse.com/<name>.html`, or open the file from `site/` in a browser.

## Running the relay yourself

`muse.php` (OpenRouter) and `plainenglish.php` (Anthropic) each read their key from a separate file that is **not** in this repo:

```php
<?php // site/muse-key.php
$OR_KEY = 'your-openrouter-key';
```

```php
<?php // site/plainenglish-key.php
define('ANTHROPIC_API_KEY', 'your-anthropic-key');
```

Create those next to the PHP files on your own server. `.gitignore` keeps every `*-key.php` out of git.

## Videos

Five short videos, one per area of the site, show each project running. They're published on YouTube and linked from the site.

---

© Eamon Wyse · [cyber-wyse.com](https://cyber-wyse.com) · [wyseproduction.com](https://wyseproduction.com) · [LinkedIn](https://www.linkedin.com/in/eamon-wyse-40999711)
