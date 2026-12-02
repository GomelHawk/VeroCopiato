// Cutting one block of a reply into prose and copyable sections, and turning a section
// into what each button copies. Pure: no `$`, strings in and plain data out, so every
// rule here is covered by tests/sections.test.ts. register.tsx only draws what `split()`
// returns.

import type { CommandInfo } from 'claude-code'

// What a section's two buttons put on the clipboard. `raw`: the text with the markdown
// taken off; `md`: the section's own markdown, ready to paste where markdown is read.
export type Copy = { kind: 'quote' | 'code'; raw: string; md: string }

// One part of the block, `markdown` exactly as the reply wrote it, so the parts joined
// with newlines are the block again. `copy` is set on a part that gets buttons.
export type Section = { markdown: string; copy?: Copy }

const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)/

// A fence's opening line, as CommonMark reads one: a backtick fence's info string holds
// no backtick (```` ```x``` text ```` is a code span), a tilde fence's may.
function fenceOpen(line: string): RegExpExecArray | null {
  const open = FENCE_OPEN.exec(line)
  const marker = open?.[2] ?? ''
  return open !== null && marker.startsWith('`') && line.slice((open[1] ?? '').length + marker.length).includes('`') ? null : open
}
const QUOTE = /^ {0,3}>/

// `! commands` are VeroRunto's while it is enabled: it puts Copy and Run after them. The
// same rules as its commands.ts, so a block never gets buttons from both plugins. A bang line outside a
// fence: bang, space, a word. Inside a fence the space is optional, but `!=`, `![`, `!!`,
// `!$` and `!-1` start other syntax. Fences in a data language are never commands.
const BANG_LINE = /^!\s+\S/
const FENCE_BANG = /^!\s?(?![=[!$]|-\d)\S/
const DATA_LANGS = ['diff', 'patch', 'json', 'yaml', 'text', 'markdown', 'md']

// Characters a terminal draws as nothing or that reorder text: controls but tab and
// newline (C0, DEL, C1), and format characters - zero-width and bidi marks among them.
// The same set as VeroRunto's commands.ts.
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]|\p{Cf}/u

export const hasHidden = (text: string) => HIDDEN.test(text)

// FNV-1a over the text's code points, as 8 hex digits: a section's buttons keep their
// keys across redraws, and two replies' buttons never share one.
export function sectionHash(text: string): string {
  let h = 0x811c9dc5
  for (const ch of text) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// A fence holding a `! command` is VeroRunto's, whatever else it holds.
function isRuntoFence(lang: string, body: string[]): boolean {
  if (DATA_LANGS.includes(lang.toLowerCase())) return false
  return body.some(line => FENCE_BANG.test(line.trimStart()))
}

// A quote made of `! command` lines only is a command, not a message.
function isCommandQuote(text: string): boolean {
  const lines = text.split('\n').filter(line => line.trim() !== '')
  return lines.length > 0 && lines.every(line => BANG_LINE.test(line.trimStart()))
}

// The closing line of a fence opened by `marker`: the same character, at least as many.
function closes(line: string, marker: string): boolean {
  const m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
  const fence = m?.[1] ?? ''
  return fence !== '' && fence[0] === marker[0] && fence.length >= marker.length
}

// Whether VeroRunto is here: its command `vero-runto`, registered by the plugin
// `vero-runto`, as `$.command.list()` reports it, and no other command of that name is
// listed.
export const isRuntoHere = (commands: readonly CommandInfo[]): boolean => {
  const named = commands.filter(c => c.name === 'vero-runto')
  return named.length > 0 && named.every(c => c.source === 'plugin' && c.plugin === 'vero-runto')
}

// `leaveCommands`: VeroRunto is here, so `! commands` stay prose for it.
export function split(markdown: string, leaveCommands = true): Section[] {
  const lines = markdown.split('\n')
  const out: Section[] = []
  let prose: string[] = []
  const flush = () => {
    if (prose.length) out.push({ markdown: prose.join('\n') })
    prose = []
  }

  const at = (k: number) => lines[k] ?? ''
  let i = 0
  while (i < lines.length) {
    const open = fenceOpen(at(i))
    if (open) {
      const marker = open[2] ?? '```'
      let close = i + 1
      while (close < lines.length && !closes(at(close), marker)) close++
      // An unclosed fence is still streaming: it and the rest stay prose until it closes.
      if (close >= lines.length) break
      const block = lines.slice(i, close + 1)
      const body = block.slice(1, -1)
      if (leaveCommands && isRuntoFence(open[3] ?? '', body)) prose.push(...block)
      else {
        flush()
        out.push({ markdown: block.join('\n'), copy: { kind: 'code', raw: body.join('\n'), md: block.join('\n') } })
      }
      i = close + 1
      continue
    }
    if (QUOTE.test(at(i))) {
      let end = i
      while (end < lines.length && QUOTE.test(at(end))) end++
      const block = lines.slice(i, end)
      const md = block.map(line => line.replace(/^ {0,3}>\s?/, '')).join('\n').trim()
      if (md === '' || (leaveCommands && isCommandQuote(md))) prose.push(...block)
      else {
        flush()
        out.push({ markdown: block.join('\n'), copy: { kind: 'quote', raw: clean(md), md } })
      }
      i = end
      continue
    }
    prose.push(at(i))
    i++
  }
  prose.push(...lines.slice(i))
  flush()
  return out
}

// One line's inline markdown off: code spans, images, links (`text (url)`, the url once
// when it is the text), autolinks, bold, italic, strikethrough, escapes. Underscores
// inside a word (`snake_case`) stay.
function inline(line: string): string {
  // An escaped character is parked in the private use area first, so `\*` is never
  // read as markup, then put back as itself. The 128 code points it is parked in are
  // ones the line does not hold, so no character of the reply is ever turned into another.
  // The blocks the line holds are gathered in one pass, then the first free one is taken.
  const held = new Set<number>()
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0xf0000) held.add(code - ((code - 0xf0000) % 0x80))
  }
  let base = 0xf0000
  while (base < 0x110000 && held.has(base)) base += 0x80
  // no free block at all: the escapes stay as written
  const parked = base < 0x110000 ? line.replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, (_, ch: string) => String.fromCodePoint(base + ch.charCodeAt(0))) : line
  return parked
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, text: string, url: string) =>
      text === url || text === url.replace(/^mailto:/, '') ? text : `${text} (${url})`,
    )
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, '$1$2')
    .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1$2')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
    .replace(/[\u{f0000}-\u{10ffff}]/gu, ch => {
      const code = ch.codePointAt(0) ?? 0
      return code >= base && code < base + 0x80 ? String.fromCharCode(code - base) : ch
    })
}

// Markdown to the plain text a person pastes into a mail or a chat: headings, rules,
// quote marks and inline markup off; `*` and `+` bullets become `-`; a fence's lines stay
// as written, its markers go.
export function clean(markdown: string): string {
  const out: string[] = []
  let marker: string | undefined
  for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    if (marker !== undefined) {
      if (closes(raw, marker)) marker = undefined
      else out.push(raw)
      continue
    }
    const open = fenceOpen(raw)
    if (open) {
      marker = open[2] ?? '```'
      continue
    }
    let line = raw.replace(/^\s*(>\s?)+/, '').replace(/\s+$/, '')
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue
    if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)) continue
    line = line
      .replace(/^ {0,3}#{1,6}\s+/, '')
      .replace(/^(\s*)[*+]\s+/, '$1- ')
      .replace(/^(\s*)- \[[ xX]\]\s+/, '$1- ')
    out.push(inline(line))
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
