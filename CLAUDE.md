# VeroCopiato - working notes

Context for continuing work on this repository. The current version is whatever
`plugins/vero-copiato/.claude-plugin/plugin.json` says; no other file states one. The
plugin's name is always written **VeroCopiato** (display) or `vero-copiato` (key); the slogan
is *Copy it clean.*

## Working rules

- **A question gets an answer, nothing else.** When the owner asks for information -
  "how does X work", "what about Y", "why is Z" - reply with the information and change
  no files. Do not edit, stage, create or delete anything as a side effect of answering.
- **Ask before changing anything that was not asked for.** If you spot something worth
  changing - wrong documentation, a bug, a stale reference, an obvious improvement - say
  what it is and why it should change, then wait for a yes. Noticing a problem while
  doing something else is a reason to report it, not a licence to fix it. Approval for
  one change never extends to the next thing you notice.
- **Never commit.** Do not run `git commit`, `git push`, `git tag`, `git rebase` or
  anything else that writes history - not even when the work is finished, the tree is
  clean and the change is obviously correct. Editing files and staging them is fine;
  creating a commit is the repo owner's call, always.
- **Finish with a really short commit description.** When an implementation is done, hand
  back a one-line commit message for the owner to use. One line, no body, no explanation
  wrapped around it.
- **Documentation describes the plugin as it is, not its history.** No "was decided",
  "replaced", "earlier design" or similar in any published file; a section that moves a
  user from an older release is the one exception.

## What this is

A Claude Code plugin - a **mod**: one TypeScript hooks module - that puts copy buttons
under every quote and code block in Claude's reply: take it as clean text or as markdown.

Under each blockquote and each closed fenced block of a reply it draws
`[ copy as raw text ]` and `[ copy as markdown ]`; a press puts that one section on the
clipboard through `$.ui.copy`. The reply itself stays the engine's drawing: the module
cuts the block into parts and hands each part to `next`, never drawing markdown of its
own. It never writes a file, never touches the prompt outside the stopped mode, and
never gives buttons to `! commands` while VeroRunto is enabled - those are VeroRunto's.

Repository `GomelHawk/VeroCopiato`, plugin `vero-copiato`, display name `VeroCopiato`, command
`/vero-copiato`, MIT. English only, by the owner's decision. Installed only from
[VeroPlugins](https://github.com/GomelHawk/VeroPlugins) (marketplace `vero-plugins`), the
one catalog for every Vero plugin; that repository's CLAUDE.md has the catalog rules and
the canonical source check, and its STANDARD.md the rules every Vero plugin follows.

## Repository layout

```
VeroCopiato/                                      the plugin's repository (the catalog is VeroPlugins)
├── .gitattributes                          * text=auto eol=lf
├── .github/workflows/ci.yml                manifests + plugin test, shell lint, smoke, endings
├── .github/workflows/release.yml           a v* tag tells VeroPlugins' CI to re-check the entry
├── .github/dependabot.yml                  watches the CI actions; there are no deps
├── assets/                                 logo.png (1024×1024), horizontal-logo.png (1024×368)
├── tests/smoke.sh                          repo invariants: bash + grep + python3
├── install.sh / uninstall.sh               (--scope project|local DIR for a project)
├── CLAUDE.md                               this file
├── CONTRIBUTING.md                         testing, CI, publishing: for maintainers
├── README.md                               user-facing docs; byte-identical copy in the plugin
└── plugins/vero-copiato/                         the plugin, name "vero-copiato"
    ├── .claude-plugin/plugin.json          manifest: version, userConfig, "types" contract
    ├── hooks/hooks.json                    { "modules": ["./register.tsx"] }, nothing else
    ├── hooks/register.tsx                  the mod: the source check, /vero-copiato, the band, your hooks
    ├── hooks/source-check.ts               the shared source check: a byte-identical copy of VeroPlugins/shared/hooks/
    ├── types/index.d.ts                    $.state contract: PluginState['vero-copiato']
    ├── tests/stopped.test.tsx              `claude plugin test`: stopped mode on both surfaces
    └── tests/source-check.test.ts          the source check's table: a copy of VeroPlugins/shared/tests/
```

## How it works

**Cutting a reply.** `split()` in `hooks/sections.ts` (pure, `tests/sections.test.ts`)
cuts one `AssistantMessage` block's markdown into parts: prose, a quote (a run of `>`
lines) or a fence (opened by ```` ``` ```` or `~~~`, closed by the same character at
least as long; `fenceOpen()`: as in CommonMark, a backtick fence's info string holds no
backtick, so ```` ```x``` text ```` is prose). The parts joined with newlines are the block again, byte for byte. A
fence that has not closed yet - the reply is still streaming - and everything after it
stay prose, so buttons never flicker in and out. An empty quote stays prose.

**What each button copies.** A quote: `raw` is `clean()` of its text with the `>` marks
off - headings, rules, table rules, bold, italic, strikethrough, code spans and escapes
off, links as `text (url)`, `*`/`+` bullets as `-`, `snake_case` untouched, escapes
parked in the private use area while the inline rules run, in a block of 128 code
points the line does not hold (none free: the escapes stay as written); `md` is the same text with
only the `>` marks off. A fence: `raw` its lines as written, `md` the whole fence.

**Leaving `! commands` to VeroRunto.** While VeroRunto is enabled, a fence holding a
line VeroRunto reads as a command (`FENCE_BANG`, not in a data language: `diff`,
`patch`, `json`, `yaml`, `text`, `markdown`, `md`) and a quote made of `! command` lines
only (`BANG_LINE`) stay prose (`split(text, leaveCommands)`). The patterns and the
language list are copies of VeroRunto's `hooks/commands.ts`; change them there and here
together. Whether VeroRunto is here is `view.runto`: `checkRunto()` asks
`isRuntoHere()` (pure, tabled) whether `$.command.list()` holds a command `vero-runto`
with `source: 'plugin'` and `plugin: 'vero-runto'` - registered by VeroRunto itself, a
`--plugin-dir` copy included - and no other command of that name; a settings line or
another plugin's command of that name beside it makes the answer no. It is asked in
`session.start` after `next(e)` (VeroRunto registers its command in its own
`session.start`, on either side of this one) and in `turn.start` after `next(e)`, so the
turn never waits for it. Unknown (a list that cannot be read, or
before the first read) counts as here: the commands are left alone, as without the check.

**Drawing.** The `ui.render` hook on `AssistantMessage` returns `next(e)` untouched while
stopped, for a summary block (`isSummary`) and for a block with nothing to copy.
Otherwise it calls `next` once per part with `text` set to that part and
`isFirstOfReply` only on the first (the reply's bullet), and puts a row of the two
buttons under each copyable part: keys `vero-copiato-copy:<FNV-1a of md>:<part>:raw|md`,
indented two columns on the terminal to sit under the reply's text. The hook ends in
`.catch(($, e, next) => next(e))`, so a failure draws the engine's reply.

**Copying.** `copySection()` calls `$.ui.copy({ text, surface })` with the pressing
surface, sets `view.copied` to the button's key (the button reads `copied`, dimmed),
sleeps `COPIED_MS` and clears it if no other press took its place. A copy that did not
take toasts `TOAST.refused` (`no-clipboard`) or `TOAST.error`. A copy whose text (as
copied: after `clean()` for raw) holds a character the terminal does not show -
`hasHidden()` in `hooks/sections.ts`: controls but tab and newline (C0, DEL, C1) and
`\p{Cf}` (zero-width and bidi marks among them), the same set as VeroRunto's - is copied
unchanged and toasts `TOAST.hidden`. Right-to-left text and emoji joiners trigger it too.

**The command.** `/vero-copiato`, registered in `session.start`, answers `command.run` with
`{ text }`: the name, the slogan, what the plugin does, its state and its options' values.

**Source check.** VeroCopiato works only when installed from VeroPlugins or loaded as a
development copy. `refreshSource()` runs first in `session.start` and again on
`turn.start` - every turn while stopped, at most every 10 s (`RECHECK_MS`,
`$.clock.now()`) while working: `sourceOf($.plugin.root)` reads the marketplace off the
root (`<config dir>/plugins/cache/<marketplace>/<plugin>/<version>`; no such segment means
`dev`), and a `home` copy then reads `$.settings.read({ source })` for `user`, `project`
and `local` and asks `legacyCopies()` whether an older copy of `vero-copiato` is still enabled
under another marketplace; such a copy counts only when its install folder exists
(`$.fs.exists(cacheDirOf())`, a failed check counting as absent), so a settings line alone
never stops the plugin. `foreign`, or a legacy copy, means **stopped** (`view.source`,
`view.legacy`): every hook's first line is the engine's own behaviour; `session.start`
registers the command and shows one toast; `/vero-copiato` answers `stoppedMarkdown()` /
`legacyMarkdown()`; and the `AbovePrompt` hook, otherwise `next(e)`, draws the stopped
row - `stoppedBand()` with a `MOVE_LABELS` button per `moveSteps()` command
(`vero-copiato-move:1..4`), or `legacyBand()` with a `REMOVE_LABELS` button per
`removeSteps()` command (`vero-copiato-move:remove-1..2`), then `RESTART_NOTE`, then what
`next(e)` drew beneath - with no ×. The old marketplace's removal is offered only for
one named `vero…` (`isVeroMarketplace()`): any other may hold plugins the person uses.
A button puts its command
(`moveSteps()` / `removeSteps()`) into the prompt box with `$.prompt.fill({ mode: 'replace' })` for the
person to press Enter on. A draft in the box (`$.prompt.read()`) is asked about first
(`view.confirmingFill`, `REPLACE_QUESTION`, `vero-copiato-move:replace` / `vero-copiato-move:cancel`);
a refused fill toasts `fillRefusedToast()`. All texts, keys and rules come from
`hooks/source-check.ts`, the byte-identical copy of VeroPlugins' canonical file; its table
is `tests/source-check.test.ts`. The test seam: a `dev` copy reads
`$.env.get('VERO_TEST_ROOT')` and, when set, takes its source from that path; only a dev
copy consults it, so no installed copy can opt out.

## Gotchas discovered the hard way

- **Never declare `hooks` in `plugin.json`.** `hooks/hooks.json` is auto-discovered;
  naming it in the manifest loads it twice and the plugin fails to load.
- **`hooks.json` names the module and nothing else.** `tests/smoke.sh` asserts the content.
- **Never add a top-level `bin/`.** claude.ai organization distribution rejects it.
- **`version` in `plugin.json` pins the plugin.** The catalog is VeroPlugins; never put
  `version` in its entry.
- **`name` is the user-visible key** in `enabledPlugins`. Renaming needs `renames` in
  VeroPlugins' catalog.
- **`$.plugin` has `name` and `root` only, no provenance.** `<name>@<marketplace>` exists
  on the `plugin.register` event, which a plugin cannot hook for itself; the path is the
  source check.
- **`$.settings.read({ source: 'user' | 'project' | 'local' })`** returns that one file's
  object, `enabledPlugins` included, with no permission prompt; a scope with no file is
  `{}`. In a test it is an op answered with `{ value }`.
- **`$.env.get` takes a string literal**; `claude plugin validate` lists the names read.
  `mock.env` answers it in a test from a fixed set; a test that changes the environment
  between turns answers `env.get` itself.
- **The command name must be a literal** in both `$.command.register` and the
  `command.run` matcher. Through a `const`, `claude plugin validate` lists the hook as a
  gate without `.catch` instead of "answers its own command".
- **Every hook but `session.start`, `turn.start` and `session.end` ends with a `.catch`.**
  A hook that throws is skipped; `claude plugin validate` flags `ui.close`, `tool.call`
  and a render that replaces the engine's drawing without one. The handler is `next(e)`
  on the engine's own events (there it answers what the hook's own `next` settled to and
  runs nothing twice), `{ text: TOAST.error }` for `/vero-copiato`. A promise nobody awaits
  ends in a `.catch` too: a press goes through `pressed()`, and a toast built from a read
  that may have fallen back is never empty.
- **`/clear` fires `session.end` (`reason: 'clear'`) and no `session.start`.** The
  conversation goes on under a new session id with the same process, state and panes.
  `session.end` resets only what belongs to the conversation; what a later hook needs
  from `session.start` is kept there or worked out again when first needed; a pane left
  open keeps its content. Anything that must outlast the session goes in `$.store`.
- **A test answers every event the plugin's hooks call `next` on** - `ui.render`,
  `turn.start`, `session.end` - or the kit fails with "no implementation".
- **`$.fs` has no delete.** Anything written to disk stays.
- **A plugin cannot ask which plugins are loaded.** `$.plugin` is this plugin's own
  name and root; `$.command.list()` names the plugin behind each plugin command, which
  is how VeroRunto is found. A VeroRunto copy stopped by its own source check still
  registers its command, so it still counts as here.
- **Two plugins on `AssistantMessage`.** VeroRunto draws a block holding a `! command`
  itself and never calls `next`. Where it sits above VeroCopiato in the chain, a block
  with both a command and a quote gets VeroRunto's buttons only; where it sits below, it
  is handed each part and draws the command's part. Neither breaks the other.
- **The mod API is early access.** Re-run `claude plugin validate` and `claude plugin test`
  against each new Claude Code release before cutting one of ours.

## Testing

```bash
tests/smoke.sh                                   # repo invariants
claude plugin test ./plugins/vero-copiato              # stopped mode, the source check's table, your tests

claude plugin validate ./plugins/vero-copiato          # manifest, hooks module, state contract
claude plugin validate ./plugins/vero-copiato --strict # for CI
```

Loading the plugin once with `--plugin-dir` makes the engine write its declarations into
`plugins/vero-copiato/.claude-plugin/types/` (self-ignored) and a `tsconfig.json` beside
`plugin.json` (in `.gitignore`); after that, `npx -p typescript tsc -p plugins/vero-copiato`
type-checks the module and the tests.

Live, in a scratch repository:

```bash
claude --plugin-dir /path/to/VeroCopiato/plugins/vero-copiato
```

Ask Claude for a reply with a quote, a `text` fence, a `php` fence and a fence of
`! commands`. Each quote and fence but the last gets the two buttons; paste each copy
into an editor and check it. Try it in the normal view and in fullscreen mode, and
with VeroRunto enabled beside it.

Add a case to the tests for anything you fix in the module, and to `smoke.sh` for
anything in the scripts.

## Cutting a release

**Trigger.** The owner says "update version", "bump the version", "prepare a release" or
anything equivalent. Run the whole procedure; do not start it unprompted, and do not skip
steps because the change looks small.

### 1. Collect every change since the last release

```bash
# tags are plain `v<version>`, e.g. v1.0.0. A pattern that matches nothing fails silently
# and rebuilds a changelog for work already shipped, so keep these two in step.
LAST="$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null)"
[ -n "$LAST" ] || LAST="$(git log -1 --format=%H \
    -S'"version"' -- plugins/vero-copiato/.claude-plugin/plugin.json)"

git log --no-merges --format='%h %s' "$LAST..HEAD"
git diff --stat "$LAST..HEAD"
git diff "$LAST..HEAD" -- plugins/vero-copiato
```

Read the diff, not only the subjects. Keep CI, tests and internal refactors out of the
user-facing notes.

### 2. Propose a number

| What changed | Bump |
| :-- | :-- |
| a command, option or key removed or renamed | major - `2.0.0` |
| a new option, button or capability | minor - `1.1.0` |
| fixes, wording, docs, CI, tests only | patch - `1.0.1` |

### 3. Ask before editing anything

Put it to the owner with `AskUserQuestion`: the computed number first, the neighbouring
ones as alternatives, each labelled with why it fits. Their answer wins. Never bump
without a reply.

### 4. Make the edits

- **`plugins/vero-copiato/.claude-plugin/plugin.json`** - `version`. The only place a
  version has any effect. Never also in the marketplace entry.
- **`plugins/vero-copiato/CHANGELOG.md`** - a new `## <version> - <YYYY-MM-DD>` at the top,
  user-facing, grouped, never raw commit subjects.
- Anything the release makes untrue in `README.md`, `plugins/vero-copiato/README.md` (keep
  them byte-identical) or this file.
- Run `tests/smoke.sh`, `claude plugin test ./plugins/vero-copiato` and both
  `claude plugin validate` commands, and report the result.

### 5. Hand back - never execute

No commit, no push, no tag. Stage the edits and hand the owner:

1. The one-line commit message.
2. **Release notes** for the GitHub Release body: the changelog entry as a standalone
   note, opening with one sentence on why anyone should care.
3. The commands:

```bash
git add -A && git commit -m "VeroCopiato <version>" && git push
git tag v<version> && git push origin v<version>
gh release create v<version> --title "VeroCopiato <version>" --notes-file notes.md
```

### What a release actually is

Users' marketplace is VeroPlugins, whose `vero-copiato` entry follows this repository's
**`main`** (a `git-subdir` source, no ref), so pushing a bumped `version` to `main` **is**
the release; the tag and the GitHub Release announce it. The `v<version>` tag also runs
`.github/workflows/release.yml`, which sends `plugin-released` to VeroPlugins (secret
`VEROPLUGINS_DISPATCH_TOKEN`), whose CI then re-checks the entry against this repository.
A fix pushed without a version bump reaches nobody (the cache is keyed by version, at
`~/.claude/plugins/cache/vero-plugins/vero-copiato/<version>/`), and unfinished work on
`main` ships the moment the version changes - keep it on a branch. Users update with
`/plugin marketplace update vero-plugins`, then `/plugin update vero-copiato@vero-plugins`,
and a restart.

## Open ideas, not implemented

None yet.
