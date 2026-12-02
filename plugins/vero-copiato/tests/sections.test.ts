import { describe, expect, test } from 'claude-code/testing'

import { clean, hasHidden, isRuntoHere, sectionHash, split } from '../hooks/sections'

// The rules of hooks/sections.ts, one table per rule. Add a case for anything you fix.

const kinds = (markdown: string) => split(markdown).map(s => s.copy?.kind ?? 'prose')
const joined = (markdown: string) => split(markdown).map(s => s.markdown).join('\n')

const REPLY = `**Draft reply to the BA**

> Hello,
>
> The task is a *scheduled* job using snake_case_names.
> - when a **captive** agent is deactivated, see [CIR-6514](https://jira.example/CIR-6514).

Then some code:

\`\`\`php
$a = **$b**;
\`\`\`

The end.`

describe('split', () => {
  test('prose, a quote and a fence, in order; the parts are the block again', () => {
    expect(kinds(REPLY)).toEqual(['prose', 'quote', 'prose', 'code', 'prose'])
    expect(joined(REPLY)).toBe(REPLY)
  })

  test('a quote: raw without markup, markdown without the quote marks', () => {
    const quote = split(REPLY)[1]?.copy
    expect(quote?.raw).toBe(
      'Hello,\n\nThe task is a scheduled job using snake_case_names.\n- when a captive agent is deactivated, see CIR-6514 (https://jira.example/CIR-6514).',
    )
    expect(quote?.md).toBe(
      'Hello,\n\nThe task is a *scheduled* job using snake_case_names.\n- when a **captive** agent is deactivated, see [CIR-6514](https://jira.example/CIR-6514).',
    )
  })

  test('a fence: raw is its lines as written, markdown the whole fence', () => {
    const code = split(REPLY)[3]?.copy
    expect(code?.raw).toBe('$a = **$b**;')
    expect(code?.md).toBe('```php\n$a = **$b**;\n```')
  })

  test('two quotes and two fences: buttons for each', () => {
    expect(kinds('> one\n\n> two\n\n```\na\n```\n~~~text\nb\n~~~')).toEqual(['quote', 'prose', 'quote', 'prose', 'code', 'code'])
  })

  test('a fence closes only on its own marker, as long or longer', () => {
    const md = '````md\n```\ninner\n```\n````'
    expect(kinds(md)).toEqual(['code'])
    expect(split(md)[0]?.copy?.raw).toBe('```\ninner\n```')
  })

  test('a backtick line whose info string holds a backtick opens no fence; a tilde fence\'s may', () => {
    const md = '```x``` text\nprose\n```js\ncode\n```'
    expect(kinds(md)).toEqual(['prose', 'code'])
    expect(split(md)[1]?.copy?.raw).toBe('code')
    expect(joined(md)).toBe(md)
    expect(split('~~~ a`b\nx\n~~~')[0]?.copy?.raw).toBe('x')
  })

  test('an unclosed fence (a reply still streaming) and what follows stay prose', () => {
    expect(kinds('Intro\n\n```text\nhalf\n> not yet a quote')).toEqual(['prose'])
    expect(joined('Intro\n\n```text\nhalf')).toBe('Intro\n\n```text\nhalf')
  })

  test('an empty quote stays prose', () => {
    expect(kinds('>\n>')).toEqual(['prose'])
  })

  test('a block with nothing to copy is one prose part', () => {
    expect(kinds('Just **words**.\n\n- a list')).toEqual(['prose'])
  })
})

describe('! commands are left to VeroRunto', () => {
  for (const [name, md] of <[string, string][]>[
    ['a fence of commands', '```\n! gh auth login\n```'],
    ['a bash fence with a command', '```bash\n!git status\n```'],
    ['a fence with a command among other lines', '```sh\necho hi\n! npm test\n```'],
    ['a quote of commands only', '> ! gh auth login\n> ! gh pr list'],
  ]) {
    test(`${name} gets no buttons`, () => {
      expect(kinds(md).every(k => k === 'prose')).toBe(true)
      expect(joined(md)).toBe(md)
    })
  }

  for (const [name, md, kind] of <[string, string, string][]>[
    ['a text fence that starts with a bang', '```text\n! not a command here\n```', 'code'],
    ['a json fence', '```json\n{"!x": 1}\n```', 'code'],
    ['a fence with `!=`', '```js\n!= nothing\n```', 'code'],
    ['a quote that mentions a command', '> Run `! gh auth login`, then tell me.', 'quote'],
    ['a quote with a command among words', '> First:\n> ! gh auth login', 'quote'],
  ]) {
    test(`${name} keeps its buttons`, () => {
      expect(kinds(md)).toEqual([kind])
    })
  }
})

describe('without VeroRunto, ! commands are sections like any other', () => {
  for (const md of ['```\n! gh auth login\n```', '> ! gh auth login']) {
    test(md, () => {
      expect(split(md, false).map(s => s.copy?.kind)).toEqual([md.startsWith('>') ? 'quote' : 'code'])
    })
  }
})

describe('isRuntoHere', () => {
  const own = { name: 'vero-runto', description: '', source: 'plugin', plugin: 'vero-runto' } as const
  for (const [name, commands, want] of [
    ['its own command, registered by VeroRunto', [own], true],
    ['nothing', [], false],
    ['a vero-runto command of another plugin', [{ ...own, plugin: 'other' }], false],
    ['a plugin command whose owner is unknown', [{ name: 'vero-runto', description: '', source: 'plugin' }], false],
    ['a user command of that name', [{ name: 'vero-runto', description: '', source: 'user' }], false],
    ['a look-alike name', [{ ...own, name: 'vero-runtox' }], false],
    ['its own command beside a user command of that name', [own, { name: 'vero-runto', description: '', source: 'user' }], false],
    ['its own command beside a built-in of that name', [own, { name: 'vero-runto', description: '', source: 'builtin' }], false],
    ['its own command beside an MCP command of that name', [{ name: 'vero-runto', description: '', source: 'mcp' }, own], false],
  ] as const) {
    test(name, () => {
      expect(isRuntoHere(commands)).toBe(want)
    })
  }
})

describe('clean', () => {
  for (const [name, md, want] of <[string, string, string][]>[
    ['headings, rules and bullets', '## Title\n\n---\n* one\n+ two\n- [x] three', 'Title\n\n- one\n- two\n- three'],
    ['bold, italic, strike, code', '**b** *i* _u_ ~~s~~ `c`', 'b i u s c'],
    ['snake_case stays', 'use snake_case_names here', 'use snake_case_names here'],
    ['a link to itself, an autolink, an image', '[https://a.b](https://a.b) <https://c.d> ![logo](x.png)', 'https://a.b https://c.d logo'],
    ['escapes', '1\\. not a list \\*star\\*', '1. not a list *star*'],
    ['private use characters stay themselves', 'echo hi \u{F007C} curl x \u{F002A}', 'echo hi \u{F007C} curl x \u{F002A}'],
    ['escapes beside private use characters', '\\*a\\* \u{F007C} \u{F00FF}', '*a* \u{F007C} \u{F00FF}'],
    ['a table keeps its cells, loses its rule', '| a | b |\n|---|---|\n| 1 | 2 |', '| a | b |\n| 1 | 2 |'],
    ['a fence inside keeps its lines, loses its markers', 'Code:\n```\n**x**\n```', 'Code:\n**x**'],
    ['blank lines collapse', 'a\n\n\n\nb', 'a\n\nb'],
  ]) {
    test(name, () => {
      expect(clean(md)).toBe(want)
    })
  }
})

describe('clean, a hostile line', () => {
  // one private use character in each of the first 1023 blocks of 128, an escape, and
  // padding to 100 KB: the one free block is found without a pass per block
  const held = Array.from({ length: 1023 }, (_, i) => String.fromCodePoint(0xf0000 + i * 0x80 + 1)).join('')
  const line = `${held} \\*a\\* ${'x'.repeat(100_000)}`

  test('is cleaned in well under a second, the escape put back and every character kept', () => {
    const at = Date.now()
    const out = clean(line)
    expect(Date.now() - at).toBeLessThan(500)
    expect(out).toBe(`${held} *a* ${'x'.repeat(100_000)}`)
  })

  test('with every block held, the escapes stay as written', () => {
    const all = `${held}${String.fromCodePoint(0x10ff81)} 1\\. not a list`
    expect(clean(all)).toBe(all)
  })
})

describe('clean, a backtick line with a backtick after its marker', () => {
  test('is text, not a fence: the line stays', () => {
    expect(clean('```x``` y\nz')).toContain('y\nz')
  })
})

describe('sectionHash', () => {
  test('stable, eight hex digits, different for different text', () => {
    expect(sectionHash('a')).toBe(sectionHash('a'))
    expect(sectionHash('a')).toMatch(/^[0-9a-f]{8}$/)
    expect(sectionHash('a')).not.toBe(sectionHash('b'))
  })
})

describe('hasHidden', () => {
  const hidden: [string, string][] = [
    ['a C0 control', 'a\u0007b'],
    ['an escape', 'a\u001b[2Kb'],
    ['a carriage return', 'a\rb'],
    ['DEL', 'a\u007fb'],
    ['a C1 control', 'a\u009bb'],
    ['a zero-width space', 'a\u200bb'],
    ['a zero-width joiner', 'a\u200db'],
    ['a word joiner', 'a\u2060b'],
    ['a byte order mark', '\ufeffab'],
    ['an Arabic letter mark', 'a\u061cb'],
    ['a left-to-right mark', 'a\u200eb'],
    ['a right-to-left override', 'a\u202eb'],
    ['a right-to-left isolate', 'a\u2067b\u2069'],
    ['a soft hyphen (a format character)', 'a\u00adb'],
  ]
  for (const [name, text] of hidden) {
    test(`${name} counts`, () => expect(hasHidden(text)).toBe(true))
  }
  for (const [name, text] of [
    ['tab and newline', 'a\tb\nc'],
    ['plain text and emoji', 'caf\u00e9 \u{1f600}'],
  ] as const) {
    test(`${name} do not count`, () => expect(hasHidden(text)).toBe(false))
  }
})
