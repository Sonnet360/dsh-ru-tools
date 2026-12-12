# dsh-ru-tools — Russian writing helpers for DeepSeek Harness

Three small offline tools for the composer, for people who type Russian:

| Tool | What it does |
|---|---|
| **Layout** | Typed `ghbdtn` instead of `привет`? Converts between en and ru keyboard layouts in one click (auto-detected by vowel ratio). |
| **Spelling** | Checks Russian text: `Превет` → `Привет`, `руского` → `русского`. Yandex Speller, 10,000 characters per request. |
| **Translit** | GOST-like transliteration both ways: `privet mir` ↔ `привет мир`, `shchuka` → `щука`. |

Everything lives in a panel behind the **«РУ»** button to the right of the composer.

## Install

```bash
dsh plugin --profile desktop add github:Aeroflot2021/dsh-ru-tools
```

Or install it from **Plugin Market** (search “Русские инструменты”).

Restart DSH after installing: the client half of the plugin is loaded at app start.

## Privacy

- Layout and translit run **locally**.
- Spelling sends the text to `speller.yandex.net` (Yandex's free official API). Nothing is stored.

## Requirements

- DSH 0.2.x (desktop or web)
- Node.js ≥ 18

## License

MIT.
