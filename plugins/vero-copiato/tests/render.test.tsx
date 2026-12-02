import { describe, expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { CommandInfo, On } from 'claude-code'

import { sectionHash } from '../hooks/sections'

// The buttons under a reply, driven through the engine on both surfaces. The engine's own
// reply drawing is one Text holding the part it was handed, so a test sees how the reply
// was cut; every copy and toast is recorded.

const HOME = '/h/.claude/plugins/cache/vero-plugins/vero-copiato/0.1.0'
const FOREIGN = '/h/.claude/plugins/cache/some-marketplace/vero-copiato/0.1.0'

// VeroRunto's own command, registered by VeroRunto.
const RUNTO: CommandInfo = { name: 'vero-runto', description: 'VeroRunto', source: 'plugin', plugin: 'vero-runto' }

type World = {
  root?: string
  clipboard?: 'ok' | 'no-clipboard'
  user?: Record<string, unknown>
  // the session's slash commands, as $.command.list() answers
  commands?: CommandInfo[]
  // commands the plugins beneath register in their session.start
  registersAtStart?: CommandInfo[]
}

function fakeWorld(on: On, { root = HOME, clipboard = 'ok', user = {}, commands = [RUNTO], registersAtStart = [] }: World = {}) {
  const seen = { copies: [] as string[], toasts: [] as string[], drawn: [] as { text: string; isFirst: boolean }[], order: [] as string[] }
  let listed = commands
  mock.store(on, {})
  const clock = mock.clock(on)
  on('env.get', ($, e) => ({ value: e.name === 'VERO_TEST_ROOT' ? root : undefined }))
  on('settings.read', ($, e) => ({ value: e.source === 'user' ? user : {} }))
  on('command.list', () => {
    seen.order.push('list')
    return { value: listed }
  })
  on('session.start', ($, e) => {
    listed = [...listed, ...registersAtStart]
    return { cwd: e.cwd }
  })
  on('turn.start', () => {
    seen.order.push('turn')
    return { turnId: 'T1' }
  })
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('ui.toast', ($, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', ($, e) => {
    if (clipboard !== 'ok') return { value: { isCopied: false, reason: clipboard } }
    seen.copies.push(e.text)
    return { value: { isCopied: true } }
  })
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    seen.drawn.push({ text: e.props.text, isFirst: e.props.isFirstOfReply })
    return <Text>{`engine: ${e.props.text}`}</Text>
  })
  return { ...seen, clock }
}

type T = Parameters<TestBody>[0]
type Surface = 'terminal' | 'desktop'

const start = ($: T, surface: Surface) => $.session.start({ cwd: '/repo', surface, isInteractive: true })
const mountReply = ($: T, surface: Surface, text: string) =>
  $.ui.mount({ plugin: 'vero-copiato', surface, component: 'AssistantMessage', requestId: 'm1', props: { text, isFirstOfReply: true } })

const QUOTE = '> Hello,\n>\n> The **task** runs.'
const CODE = '```php\n$a = 1;\n```'
const REPLY = `Draft:\n\n${QUOTE}\n\nAnd code:\n\n${CODE}`
const keyOf = (md: string, n: number, which: 'raw' | 'md') => `vero-copiato-copy:${sectionHash(md)}:${n}:${which}`

for (const surface of ['terminal', 'desktop'] as const) {
  describe(`the buttons on ${surface}`, () => {
    test('a pair under each section; the engine draws every part, the bullet on the first', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      const ui = await mountReply($, surface, REPLY)
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(4)
      expect(seen.drawn.map(d => d.text)).toEqual(['Draft:\n', QUOTE, '\nAnd code:\n', CODE])
      expect(seen.drawn.map(d => d.isFirst)).toEqual([true, false, false, false])
      await ui.unmount()
    })

    test('raw copies the text without markup, markdown without the quote marks', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      const ui = await mountReply($, surface, REPLY)
      const md = 'Hello,\n\nThe **task** runs.'
      await ui.press({ key: keyOf(md, 1, 'raw') })
      await ui.press({ key: keyOf(md, 1, 'md') })
      await ui.press({ key: keyOf(CODE, 3, 'raw') })
      expect(seen.copies).toEqual(['Hello,\n\nThe task runs.', md, '$a = 1;'])
      await ui.unmount()
    })

    test('a pressed button reads "copied", then its label again', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      const ui = await mountReply($, surface, CODE)
      await ui.press({ key: keyOf(CODE, 0, 'md') })
      expect((await ui.find({ key: keyOf(CODE, 0, 'md') }))?.text).toBe('copied')
      await seen.clock.advance(2000)
      expect((await ui.find({ key: keyOf(CODE, 0, 'md') }))?.text).toBe('copy as markdown')
      await ui.unmount()
    })

    test('hidden characters: copied unchanged, and a toast says so', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      const quote = '> Pay **now**\u200b.'
      const code = '```\nrm -rf /tmp/x\u202e\n```'
      const ui = await mountReply($, surface, `${quote}\n\n${code}`)
      await ui.press({ key: keyOf('Pay **now**\u200b.', 0, 'raw') })
      await ui.press({ key: keyOf('Pay **now**\u200b.', 0, 'md') })
      await ui.press({ key: keyOf(code, 2, 'raw') })
      expect(seen.copies).toEqual(['Pay now\u200b.', 'Pay **now**\u200b.', 'rm -rf /tmp/x\u202e'])
      expect(seen.toasts).toEqual([
        'VeroCopiato: copied, with hidden characters the terminal does not show.',
        'VeroCopiato: copied, with hidden characters the terminal does not show.',
        'VeroCopiato: copied, with hidden characters the terminal does not show.',
      ])
      await ui.unmount()
    })

    test('plain text: copied with no toast', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      const ui = await mountReply($, surface, REPLY)
      await ui.press({ key: keyOf('Hello,\n\nThe **task** runs.', 1, 'raw') })
      await ui.press({ key: keyOf(CODE, 3, 'md') })
      expect(seen.copies).toHaveLength(2)
      expect(seen.toasts).toEqual([])
      await ui.unmount()
    })

    test('no clipboard: a toast, nothing marked copied', async ($, on) => {
      const seen = fakeWorld(on, { clipboard: 'no-clipboard' })
      await start($, surface)
      const ui = await mountReply($, surface, CODE)
      await ui.press({ key: keyOf(CODE, 0, 'raw') })
      expect(seen.toasts).toHaveLength(1)
      expect((await ui.find({ key: keyOf(CODE, 0, 'raw') }))?.text).toBe('copy as raw text')
      await ui.unmount()
    })

    test('a reply with nothing to copy, or only ! commands while VeroRunto is on, is the engine drawing alone', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      for (const text of ['Just words.', 'Please run:\n\n```\n! gh auth login\n```']) {
        const ui = await mountReply($, surface, text)
        expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
        await ui.unmount()
      }
      expect(seen.drawn.map(d => d.text)).toEqual(['Just words.', 'Please run:\n\n```\n! gh auth login\n```'])
    })

    test('without VeroRunto\'s own command, ! commands get the buttons too: a settings line or another plugin\'s vero-runto command does not count', async ($, on) => {
      const seen = fakeWorld(on, { user: { enabledPlugins: { 'vero-runto@vero-plugins': true } }, commands: [{ ...RUNTO, plugin: 'other' }] })
      await start($, surface)
      const fence = '```\n! gh auth login\n```'
      const ui = await mountReply($, surface, `Please run:\n\n${fence}`)
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(2)
      await ui.press({ key: keyOf(fence, 1, 'raw') })
      expect(seen.copies).toEqual(['! gh auth login'])
      await ui.unmount()
    })

    test('VeroRunto registering its command in its session.start beneath this one: ! commands are its own from the first reply', async ($, on) => {
      fakeWorld(on, { commands: [], registersAtStart: [RUNTO] })
      await start($, surface)
      const ui = await mountReply($, surface, 'Please run:\n\n```\n! gh auth login\n```')
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    })

    test('a turn is passed on before VeroRunto is looked for', async ($, on) => {
      const seen = fakeWorld(on)
      await start($, surface)
      seen.order.length = 0
      await $.turn.start({ text: 'hello', turnId: 'T2' })
      expect(seen.order).toEqual(['turn', 'list'])
    })

    test('a stopped copy draws no buttons', async ($, on) => {
      fakeWorld(on, { root: FOREIGN })
      await start($, surface)
      const ui = await mountReply($, surface, REPLY)
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    })
  })
}
