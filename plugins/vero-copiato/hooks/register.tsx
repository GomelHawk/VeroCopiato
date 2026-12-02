import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface } from 'claude-code'

import type { View } from '../types'
import {
  MOVE_LABELS,
  REMOVE_LABELS,
  REPLACE_NO,
  REPLACE_QUESTION,
  REPLACE_YES,
  RESTART_NOTE,
  cacheDirOf,
  fillRefusedToast,
  legacyBand,
  legacyCopies,
  legacyMarkdown,
  legacyToast,
  moveSteps,
  removeSteps,
  sourceOf,
  stoppedBand,
  stoppedMarkdown,
  stoppedToast,
} from './source-check'
import type { LegacyCopy, ScopeSettings, Source } from './source-check'
import { hasHidden, isRuntoHere, sectionHash, split } from './sections'
import type { Copy } from './sections'

// VeroCopiato - Copy it clean.
// Copy buttons under every quote and code block in Claude's reply: take it as clean text or as markdown.
//
// This module is the part every Vero plugin shares: the source check and its stopped
// mode, the command, the band above the prompt. Add your hooks below "the plugin's own
// hooks"; every one of them starts with `if (isStopped(v)) return next(e)`.

const PLUGIN = 'vero-copiato'
const DISPLAY = 'VeroCopiato'
// What the move leaves in place, for the stopped message: a phrase such as
// "VeroCopiato's cache lives in ~/.cache/vero-copiato". `undefined` when the plugin keeps nothing.
const KEEPS: string | undefined = undefined

const TOAST = {
  error: 'VeroCopiato could not do that.',
  refused: 'VeroCopiato: nothing was copied, this window has no clipboard Claude Code can reach.',
  hidden: 'VeroCopiato: copied, with hidden characters the terminal does not show.',
}

const LABEL = {
  raw: 'copy as raw text',
  md: 'copy as markdown',
  copied: 'copied',
}

// How long a pressed button reads "copied".
const COPIED_MS = 2000

const INITIAL: View = { source: { kind: 'dev' } }
const view = atom({ plugin: 'vero-copiato', key: 'view' } as const, INITIAL)

// A new session or turn starts from nothing, except where this copy came from: that is
// re-read, never forgotten.
const reset = ($: EngineInterface) =>
  update($, view, cur => ({ ...INITIAL, source: cur.source, legacy: cur.legacy, runto: cur.runto }))

// --- the source check -------------------------------------------------------------------
// VeroCopiato works only when installed from VeroPlugins (the `vero-plugins` marketplace) or
// loaded as a development copy. A copy from any other marketplace is stopped: every hook
// passes through, and the band above the prompt holds the commands that move it. A home
// copy beside an older copy of itself (enabled in the settings under another marketplace)
// stops too, so two copies never act together.

async function checkSource($: EngineInterface): Promise<{ source: Source; legacy?: LegacyCopy }> {
  try {
    let root = $.plugin.root
    let source = sourceOf(root)
    if (source.kind === 'dev') {
      // the test seam: only a development copy consults it, so no installed copy can opt out
      const testRoot = await $.env.get('VERO_TEST_ROOT')
      if (testRoot) source = sourceOf((root = testRoot))
    }
    if (source.kind !== 'home') return { source }
    const sources: ScopeSettings[] = []
    for (const scope of ['user', 'project', 'local'] as const) {
      sources.push({ scope, settings: await $.settings.read({ source: scope }).catch(() => undefined) })
    }
    // an old copy counts only when its install folder exists: a settings line alone never pauses
    for (const legacy of legacyCopies(PLUGIN, sources)) {
      const dir = cacheDirOf(root, legacy.marketplace, PLUGIN)
      if (dir !== undefined && (await $.fs.exists(dir).catch(() => false))) return { source, legacy }
    }
    return { source }
  } catch {
    return { source: { kind: 'dev' } }
  }
}

const isStopped = (v: View) => v.source.kind === 'foreign' || v.legacy !== undefined

// While a copy works, its source is re-read at most this often: another copy appearing
// beside it mid-session is rare, and the band tells the person to restart anyway. A
// stopped copy re-reads on every turn, so the old copy's removal is seen at the next Enter.
const RECHECK_MS = 10_000
let checkedAt = -Infinity

// --- VeroRunto beside it -------------------------------------------------------------
// `! commands` are left to VeroRunto while it is here: its own command is registered, by
// the plugin `vero-runto`. Read once every plugin's session start has run, and after each
// turn has started. A list that cannot be read leaves the commands to VeroRunto, as
// without this check.
const checkRunto = ($: EngineInterface): Promise<boolean> => $.command.list().then(isRuntoHere, () => true)

async function refreshSource($: EngineInterface, isForced: boolean): Promise<{ source: Source; legacy?: LegacyCopy }> {
  const v = await read($, view)
  const now = await $.clock.now()
  if (!isForced && !isStopped(v) && now - checkedAt < RECHECK_MS) return { source: v.source, legacy: v.legacy }
  checkedAt = now
  return checkSource($)
}

// The stopped message: the command's answer.
function stoppedMessage(v: View): string {
  if (v.legacy !== undefined) return legacyMarkdown(DISPLAY, PLUGIN, v.legacy)
  return stoppedMarkdown(DISPLAY, PLUGIN, v.source.kind === 'foreign' ? v.source.marketplace : '', KEEPS)
}

// Puts one move command into the prompt box, for the person to press Enter on. A draft
// already there is never overwritten without asking.
async function fillCommand($: EngineInterface, command: string, isConfirmed = false) {
  if (!isConfirmed) {
    const { text } = await $.prompt.read()
    if (text.trim() !== '' && text !== command) {
      await update($, view, cur => ({ ...cur, confirmingFill: command }))
      return
    }
  }
  await update($, view, cur => ({ ...cur, confirmingFill: undefined }))
  const filled = await $.prompt.fill({ text: command, mode: 'replace' })
  if (!filled.isFilled) $.ui.toast(fillRefusedToast(DISPLAY))
}

// Every press runs through here, so a failure is a toast rather than an unhandled
// rejection.
const pressed = ($: EngineInterface, work: () => Promise<unknown>) => () => {
  void work().catch(() => $.ui.toast(TOAST.error))
}

// What `/vero-copiato` answers while the plugin works: the name, the slogan, what it does.
// Extend it with the plugin's state and its options' values.
function statusText(): string {
  return [
    '**VeroCopiato** - *Copy it clean.*',
    '',
    'Copy buttons under every quote and code block in Claude\'s reply: take it as clean text or as markdown.',
    '',
    `- **${LABEL.raw}**: the text with the markdown taken off; a code block as its lines alone.`,
    `- **${LABEL.md}**: the section's own markdown, without the \`>\` marks of a quote.`,
    '- `! commands` get no buttons while VeroRunto is enabled: it puts Copy and Run after them.',
  ].join('\n')
}

// Puts one section on the clipboard and marks its button "copied" for a moment.
async function copySection($: EngineInterface, id: string, text: string, surface: RenderSurface) {
  const done = await $.ui.copy({ text, surface })
  if (!done.isCopied) {
    $.ui.toast(done.reason === 'no-clipboard' ? TOAST.refused : TOAST.error)
    return
  }
  if (hasHidden(text)) $.ui.toast(TOAST.hidden)
  await update($, view, cur => ({ ...cur, copied: id }))
  await $.clock.sleep(COPIED_MS)
  await update($, view, cur => (cur.copied === id ? { ...cur, copied: undefined } : cur))
}

export const register: Register = on => {
  // Each step fails quiet: the session starts whatever happens here.
  on('session.start', async ($, e, next) => {
    const { source, legacy } = await refreshSource($, true).catch(() => ({ source: INITIAL.source, legacy: undefined }))
    await update($, view, () => ({ ...INITIAL, source, legacy })).catch(() => undefined)
    await $.command
      .register({
        name: 'vero-copiato',
        description: 'VeroCopiato: what it does',
      })
      .catch(() => undefined)
    // stopped: the command answers, the band says how to move; nothing else happens
    if (legacy !== undefined) $.ui.toast(legacyToast(DISPLAY, legacy), { timeoutMs: 8000 })
    else if (source.kind === 'foreign') $.ui.toast(stoppedToast(DISPLAY, source.marketplace), { timeoutMs: 8000 })
    // VeroRunto registers its command in its own session.start, on either side of this one
    const done = await next(e)
    const runto = await checkRunto($)
    await update($, view, cur => ({ ...cur, runto })).catch(() => undefined)
    return done
  })

  // A /clear ends the conversation with no session.start after it.
  on('session.end', async ($, e, next) => {
    const done = await next(e)
    await reset($).catch(() => undefined)
    return done
  })

  // The source is read again each turn: an install or uninstall mid-session is picked up
  // here (every turn while stopped, at most every 10 s while working). Whether VeroRunto
  // is here is read once the turn has been passed on, so the turn never waits for it.
  on('turn.start', async ($, e, next) => {
    try {
      const { source, legacy } = await refreshSource($, false)
      await update($, view, cur => ({ ...INITIAL, source, legacy, runto: cur.runto }))
    } catch {
      // the turn starts whatever happens here
    }
    const done = await next(e)
    const runto = await checkRunto($)
    await update($, view, cur => ({ ...cur, runto })).catch(() => undefined)
    return done
  })

  on('command.run', { command: 'vero-copiato' }, async ($) => {
    const v = await read($, view)
    return { text: isStopped(v) ? stoppedMessage(v) : statusText() }
  }).catch(() => ({ text: TOAST.error }))

  // The band above the prompt: nothing, unless this copy is stopped. Then the reason and
  // the buttons that put the move commands into the prompt box, with what the plugins
  // beneath drew kept under it. No ×: the row stays until the copy is moved.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = await read($, view)
    if (e.props.hasSurvey || !isStopped(v)) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const below = await next(e)
    const legacy = v.legacy
    const marketplace = v.source.kind === 'foreign' ? v.source.marketplace : ''
    const fill = (command: string, isConfirmed = false) => pressed($, () => fillCommand($, command, isConfirmed))

    const buttons =
      v.confirmingFill !== undefined ? (
        <Box flexDirection="row" gap={1}>
          <Text>{REPLACE_QUESTION}</Text>
          <Button key="vero-copiato-move:replace" variant="primary" onPress={fill(v.confirmingFill, true)}>
            {REPLACE_YES}
          </Button>
          <Button key="vero-copiato-move:cancel" onPress={pressed($, () => update($, view, cur => ({ ...cur, confirmingFill: undefined })))}>
            {REPLACE_NO}
          </Button>
        </Box>
      ) : legacy !== undefined ? (
        <Box flexDirection="row" gap={2}>
          {removeSteps(PLUGIN, legacy).map((command, i) => (
            <Button key={`vero-copiato-move:remove-${i + 1}`} onPress={fill(command)}>
              {REMOVE_LABELS[i]}
            </Button>
          ))}
          <Text dimColor>{RESTART_NOTE}</Text>
        </Box>
      ) : (
        <Box flexDirection="row" gap={2}>
          {moveSteps(PLUGIN, marketplace).map((command, i) => (
            <Button key={`vero-copiato-move:${i + 1}`} onPress={fill(command)}>
              {MOVE_LABELS[i]}
            </Button>
          ))}
          <Text dimColor>{RESTART_NOTE}</Text>
        </Box>
      )

    return (
      <Box flexDirection="column">
        <Text>{legacy !== undefined ? legacyBand(DISPLAY, legacy) : stoppedBand(DISPLAY, marketplace)}</Text>
        {buttons}
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  // --- the plugin's own hooks ----------------------------------------------------------

  // A reply block with a quote or a fence: cut at those sections, each part still drawn by
  // the engine (one `next` per part, so the plugins beneath see each part too), and the
  // two buttons under every section. A block with nothing to copy is the engine's alone.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const v = await read($, view)
    if (isStopped(v) || e.props.isSummary) return next(e)
    const sections = split(e.props.text, v.runto !== false)
    if (!sections.some(s => s.copy)) return next(e)
    const { Box, Button } = $.ui.resolve(e)

    const button = (id: string, label: string, text: string) => (
      <Button
        key={id}
        dimColor={v.copied === id}
        onPress={press => {
          void copySection($, id, text, press.surface).catch(() => $.ui.toast(TOAST.error))
        }}
      >
        {v.copied === id ? LABEL.copied : label}
      </Button>
    )
    const buttons = (copy: Copy, n: number) => {
      const id = `vero-copiato-copy:${sectionHash(copy.md)}:${n}`
      return (
        <Box key={`${id}:row`} flexDirection="row" gap={2} paddingLeft={e.surface === 'terminal' ? 2 : 0}>
          {button(`${id}:raw`, LABEL.raw, copy.raw)}
          {button(`${id}:md`, LABEL.md, copy.md)}
        </Box>
      )
    }

    const parts = []
    for (const [i, section] of sections.entries()) {
      // the bullet opening a reply belongs to its first part only
      const props = { ...e.props, text: section.markdown, isFirstOfReply: e.props.isFirstOfReply && i === 0 }
      parts.push(await next({ ...e, props }))
      if (section.copy) parts.push(buttons(section.copy, i))
    }
    return <Box flexDirection="column">{parts}</Box>
  }).catch(($, e, next) => next(e))
}
