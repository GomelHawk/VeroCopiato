<p align="center">
  <img src="https://raw.githubusercontent.com/GomelHawk/VeroCopiato/main/assets/horizontal-logo.png"
       alt="VeroCopiato - Copy it clean."
       width="600">
</p>

<p align="center">
  <a href="https://github.com/GomelHawk/VeroCopiato/actions/workflows/ci.yml"><img src="https://github.com/GomelHawk/VeroCopiato/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/GomelHawk/VeroCopiato/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-8a63d2.svg" alt="Claude Code plugin">
</p>

Claude often writes something for you to send on: a reply to a colleague, a ticket
comment, a snippet. Copied straight from the terminal it arrives with the quote bar down
its left side, the indentation, lines broken where the screen ended, and `**stars**`
around every bold word.

VeroCopiato puts two buttons under every quote and every code block in Claude's reply.
**copy as raw text** gives you clean text, ready for a mail or a chat. **copy as
markdown** gives you the same section with its formatting, for Jira, GitHub or Slack.

<p align="center">
  <img src="https://raw.githubusercontent.com/GomelHawk/VeroCopiato/main/assets/promo.png"
       alt="VeroCopiato at work in Claude Code"
       width="840">
</p>

## What you get

Before - what a terminal copy gives you:

```
│ Hello,
│
│ The **Leads Reassignment** task is a scheduled job that applies lead-agent
│ reassignments planned for a future date.
```

With VeroCopiato, under the quote:

```
  [ copy as raw text ]  [ copy as markdown ]
```

**copy as raw text** puts this on your clipboard:

```
Hello,

The Leads Reassignment task is a scheduled job that applies lead-agent reassignments planned for a future date.
```

- A pair of buttons under every quote and every code block, however many the reply has.
- Raw text has no quote bars, stars, backticks or headings; a link keeps its address.
- A code block is copied exactly as written: raw gives its lines, markdown the whole block.
- Text holding characters the terminal does not show (zero-width, right-to-left or control
  characters) is copied as it is, and a note says so.
- The rest of the reply looks the same as without the plugin.

## Install

Two commands, typed inside Claude Code. Type the first, press Enter and wait for
`✔ Successfully added marketplace: vero-plugins`, then type the second:

```
/plugin marketplace add GomelHawk/VeroPlugins
```

```
/plugin install vero-copiato@vero-plugins
```

Then restart Claude Code. If you already added VeroPlugins for another Vero plugin, only
the second command is needed. There is nothing to configure and no API key involved.

> Type each line on its own. If a panel appears asking for a `marketplace source`, it
> wants only `GomelHawk/VeroPlugins` and nothing else on the line.

Prefer a terminal? The same two commands work there, back to back:

```bash
claude plugin marketplace add GomelHawk/VeroPlugins
claude plugin install vero-copiato@vero-plugins
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then
**Plugins**, **Add marketplace** with `GomelHawk/VeroPlugins`, then **Add plugin**.

To check it took, type `/vero-copiato`: it describes the plugin.

**Only from VeroPlugins.** VeroCopiato works only when installed from VeroPlugins. A copy
installed from anywhere else pauses and shows, above the prompt, the buttons that move
it here: press them one after another, pressing Enter after each, then restart Claude
Code. VeroCopiato keeps no data of its own, so nothing is lost on the way.

<details>
<summary>Installing from a copy of this repository</summary>

```bash
git clone https://github.com/GomelHawk/VeroCopiato
cd VeroCopiato
./install.sh                                    # for you, in every project
./install.sh --scope project ~/work/our-app     # for everyone who works in our-app
```

`install.sh` checks the plugin and installs it from VeroPlugins. `--scope project DIR`
writes VeroCopiato into `DIR/.claude/settings.json` - VeroPlugins and the plugin, never the
path of your copy - so once that file is committed, everyone who trusts the folder gets
VeroCopiato without installing anything themselves. `--scope local DIR` does the same in
`DIR/.claude/settings.local.json`, for you alone. Without a copy of the repository, the
same team install is two commands run inside that project:

```bash
claude plugin marketplace add GomelHawk/VeroPlugins --scope project
claude plugin install vero-copiato@vero-plugins --scope project
```
</details>

## Using it

Nothing to switch on. When Claude's reply has a quote (the part with the bar down its
left side) or a code block, the two buttons appear right under it. Click one: the button
reads **copied** for two seconds, and the section is on your clipboard.

| Button | What lands on your clipboard |
| :-- | :-- |
| **copy as raw text** | A quote as plain text: no `>` marks, no `**bold**` or `*italic*` stars, no backticks, no `#` headings; `[text](link)` becomes `text (link)`; list dashes stay. A code block as its lines alone. |
| **copy as markdown** | A quote as markdown without the `>` marks. A code block whole, with its ```` ``` ```` lines. |

Tip: ask Claude to put a message you want to send in a quote, as in "draft a reply to
the BA, as a quote". Then it gets its own buttons.

Commands Claude asks you to run, written as `! command`, are left to
[VeroRunto](https://github.com/GomelHawk/VeroRunto) when you have it: it puts **Copy**
and **Run** after them. Without VeroRunto, or with it turned off, they get VeroCopiato's
two buttons like any other code block.

`/vero-copiato` describes the plugin.

## Updating

Nothing updates by itself, and Claude Code will not tell you a new version exists. New
versions are announced at
[github.com/GomelHawk/VeroCopiato/releases](https://github.com/GomelHawk/VeroCopiato/releases);
watch the repository if you want an email.

Inside Claude Code, one command at a time, same as installing:

```
/plugin marketplace update vero-plugins
```

```
/plugin update vero-copiato@vero-plugins
```

Then restart Claude Code. From a terminal, where you can run them back to back:

```bash
claude plugin marketplace update vero-plugins
claude plugin update vero-copiato@vero-plugins
```

`claude plugin list` shows which version you have.

## Uninstalling

Inside Claude Code:

```
/plugin uninstall vero-copiato@vero-plugins
```

or, from a clone, `./uninstall.sh` (`./uninstall.sh --scope project ~/work/our-app` for a
project install). The VeroPlugins marketplace stays registered for your other Vero
plugins.

VeroCopiato keeps nothing on your computer, so nothing is left behind.

## Good to know

| What you see | Why |
| :-- | :-- |
| A click on a button does nothing | Your terminal does not send mouse clicks to Claude Code. Claude Code's fullscreen mode receives them. |
| A toast says nothing was copied | Claude Code found no clipboard to write to, as over some SSH connections. |
| A code block has no buttons yet | It is still being written: the buttons appear once the block is complete. |

## Requirements

Claude Code with plugin support, in the terminal or the desktop app. Nothing else to install.

## Contributing

How to test changes, what CI checks and how releases reach users are in
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
