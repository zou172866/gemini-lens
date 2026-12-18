# Gemini Lens

**[Download for Windows x64 (EXE)](https://github.com/zou172866/gemini-lens/releases/latest/download/Gemini-Lens.exe)** · [SHA-256 checksum](https://github.com/zou172866/gemini-lens/releases/latest/download/Gemini-Lens.exe.sha256) · [All releases](https://github.com/zou172866/gemini-lens/releases)

[简体中文](README.md) · [Download source ZIP](https://github.com/zou172866/gemini-lens/archive/refs/heads/main.zip) · [MIT license](LICENSE)

A local dashboard for comparing Gemini responses in Antigravity over time. It separates behavioral fingerprint rankings from scores on 12 verifiable tasks. The interface and capability prompts are in Chinese. This independent project is unaffiliated with Google.

![Dashboard with model, reasoning effort and test mode controls](docs/dashboard.png)

## Quick start

**Windows 10/11 x64** users can [download Gemini-Lens.exe](https://github.com/zou172866/gemini-lens/releases/latest/download/Gemini-Lens.exe) and double-click it without installing Node.js. The first release is unsigned. Before opening it, compare the output of `Get-FileHash .\Gemini-Lens.exe -Algorithm SHA256` in PowerShell with the [published checksum](https://github.com/zou172866/gemini-lens/releases/latest/download/Gemini-Lens.exe.sha256). The executable expands its runtime under `%LOCALAPPDATA%\GeminiLens`, opens the dashboard in your browser and offers a system tray menu. Automatic checks require your own signed-in agy CLI. [Windows instructions and build steps (Chinese)](docs/windows.md)

**From source**, install [Node.js 22.16 or newer](https://nodejs.org/en/download). The source archive includes the two scoring engines and the reference bank. There is no npm install step.

Extract the archive to a writable folder. On Windows, double-click `启动检测面板.cmd`. Alternatively, run the following in a terminal.

```sh
git clone https://github.com/zou172866/gemini-lens.git
cd gemini-lens
npm start
```

Open the loopback address printed by the terminal if the browser does not open automatically. Stop the service with Ctrl+C.

- **Automatic (自动检测)** requires the [official Antigravity CLI](https://antigravity.google/docs/cli/) on your PATH, signed in to your own account. Select **同步可用型号** to refresh available models. Choose a model, reasoning effort and mode, then click **一键检测**. The program runs a fresh `agy -p` conversation per prompt. This uses your quota.
- **Manual (手动粘贴)** works without the CLI. Send each prompt unchanged in a new chat and paste the final answer into the dashboard. Scoring works offline.

| Test | Conversations | Output |
| --- | ---: | --- |
| 仅能力评分 | 1 | Accuracy and per-task results on 12 questions in one prompt |
| 仅模型指纹 | 3 | Closest candidates from number preference patterns |
| 完整检测 | 4 | Both results and history |

## Interpretation

The detector ranks candidates within its bundled reference bank. A high confidence score cannot establish the backend identity or reasoning budget. A clean sample with a different top candidate at 75% confidence or above triggers a retest suggestion if the selected model is in the bank.

For each sampling method, model, effort and question generator version, the first three capability scores establish a fixed median. Subsequent scores at least 15 points lower trigger an in-app alert. A single low score does not establish a regression.

## Privacy and development

The server binds only to `127.0.0.1`. Keep it local. Each user needs their own CLI login for automatic runs. Do not expose the service as an account-sharing proxy. History summaries are written to `%LOCALAPPDATA%\GeminiLens\data` on the portable edition and `data/` when running from source. Manual drafts use tab session storage. The CLI may retain its own conversation history.

Back up your history folder before upgrading. Share the repository URL to keep your local files private. Run `npm run check` and `npm test` without credentials. See [contribution notes](CONTRIBUTING.md), [security reporting](SECURITY.md) and [third-party notices](THIRD_PARTY_NOTICES.md).
