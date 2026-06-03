# DeepSeek Importer for Obsidian

An Obsidian plugin that imports DeepSeek conversations into your vault as formatted Markdown notes.

## Features

- Import conversations via DeepSeek share links
- Preserve DeepSeek's thinking/reasoning process
- Clean Markdown formatting with `# 问题`, `# 思考`, `# 回答` headings
- Append to current note or create a new one

## How to Use

1. Open a conversation on [DeepSeek](https://chat.deepseek.com)
2. Click the **Share** button in the top-right corner of the conversation
3. Copy the share link (format: `https://chat.deepseek.com/share/xxxxx`)
4. In Obsidian, click the download icon in the left ribbon (or run "从 DeepSeek 导入对话" from the command palette)
5. Paste the share link and click **导入**

## Limitations

- The DeepSeek share API replaces search URLs in thinking content with `Page browsed.` placeholders. For full content preservation including search links, consider using [Obsidian Web Clipper](https://obsidian.md/) alongside this plugin.
- This plugin is desktop-only (requires `requestUrl` API).

## Installation

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/ike333/obsidian-deepseek-importer/releases)
2. Create a folder named `deepseek-importer` in your vault's `.obsidian/plugins/` directory
3. Copy the three files into that folder
4. Restart Obsidian and enable the plugin in Settings → Community Plugins

## Development

This plugin uses Obsidian's built-in `require('obsidian')` and `requestUrl` API. No build step needed.

### File Structure

```
deepseek-importer/
├── main.js         # Plugin logic
├── manifest.json   # Plugin metadata
├── styles.css      # Modal styles
└── README.md
```

## License

[MIT](LICENSE)
