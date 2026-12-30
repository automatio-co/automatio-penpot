# Automatio for Penpot

[Automatio](https://automatio.ai) is an AI agent for automation, coding and research. This plugin brings it into [Penpot](https://penpot.app).

![New texts for a product card, shown before they go into the design (sample data)](docs/texts.png)

## What it does

- **Texts.** Select a board, a group or text layers and say what should change: "Translate into German", "Make every button shorter", "Fill in three real cities". You see each new text beside the old one, can edit it, and decide when it goes into the design. One undo takes it back.
- **Ask.** Ask for anything the design needs, for example three short reviews or the opening hours of a museum. The agent can look it up on the web. The answer goes into the design as a text layer.
- **Web page.** Type a web address, and a picture of the page is placed in the design, as a reference or for a before and after.

## Install

In Penpot, open the plugin manager with Ctrl+Alt+P, paste this address and press Install:

```
https://automatio-co.github.io/automatio-penpot/manifest.json
```

Then add your API key:

1. Sign up at [automatio.ai](https://automatio.ai). It is free and starts with 1,000 credits, with no card.
2. Open [Integrations, API Keys](https://automatio.ai/integrations?tab=api-keys) and press **Generate Key**. Tick **Agent runs** and **Data tools**. **Max credits per job** limits what one task can spend.
3. Paste the key into the plugin.

Tasks and pictures of pages use credits. When the free ones are used up, paid plans start at $18 a month ([pricing](https://automatio.ai/pricing)).

## Your data

- When you press **Write new texts**, the texts of the selected layers go to `https://automatio.ai` with your instruction. When you press **Ask** or **Add a picture of the page**, your question or the address goes there. Nothing else of the design is sent, and nothing without a press.
- Automatio keeps your tasks and results in your account until you delete them: [privacy policy](https://automatio.ai/privacy), [terms](https://automatio.ai/terms-of-service).
- Your key stays in the storage of your browser. The plugin files are served by GitHub Pages. There is no telemetry.
- Answers are written by an AI and can be wrong: read them before you use them.

A text layer with several styles in it takes the style of its beginning when it gets a new text.

## Help

Write to [support@automatio.ai](mailto:support@automatio.ai) or open an issue here. The plugin is plain JavaScript in `plugin/`, without a build. `npm test` runs the unit tests; on every push, GitHub Actions also works through the plugin in the real Penpot (`e2e/run.js`). MIT license.
