# Changelog

## 1.0.0 - 2026-12-02

### New

- **copy as raw text** and **copy as markdown** buttons under every quote and code block
  in Claude's reply. Raw text has no quote bars, stars, backticks or headings; markdown
  keeps the formatting for Jira, GitHub or Slack.
- A copy holding characters the terminal does not show (zero-width, right-to-left or
  control characters) is copied as it is, and a note says so.
- `! commands` are left to VeroRunto when it is enabled; without it they get the two
  buttons like any other code block.
- Installs from [VeroPlugins](https://github.com/GomelHawk/VeroPlugins), the one
  marketplace for every Vero plugin. A copy installed from anywhere else pauses and shows,
  above the prompt, the buttons that move it there.
