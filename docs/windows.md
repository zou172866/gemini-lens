# Windows 单文件免安装版

[返回项目首页](../README.md)

## 给使用者

1. 在 Windows 10 或 11 的 x64 电脑上，双击 `Gemini-Lens.exe`。不用安装 Node.js、运行命令或以管理员身份启动。首次打开时程序会准备约 105 MiB 的运行文件。
2. 默认浏览器会打开仅本机可访问的检测台。再次双击同一版本的 EXE，或双击任务栏通知区域的指纹图标，可以回到运行中的面板。
3. 若只需要离线评分，选择「手动粘贴」。若需要「一键检测」，请先安装[官方 Antigravity CLI](https://antigravity.google/docs/cli/)，在本机登录并确保 `agy` 可用。每个人使用自己的账号和额度。
4. 关闭标签页仍保留本地服务。退出时右击托盘图标选择「停止服务并退出」，或打开面板的「使用指南」并选择「停止本地服务」。

### 文件与更新

| 位置 | 内容 |
| --- | --- |
| `%LOCALAPPDATA%\GeminiLens\data` | 当前 Windows 用户的检测历史。可在托盘菜单中打开 |
| `%LOCALAPPDATA%\GeminiLens\runtime` | 内置 Node.js、前端、离线指纹库和开源许可。按内容摘要分目录缓存 |

这是单文件分发版，运行时会在本机保存文件。不会把旧的源码版历史或发布者的账号打进 EXE。源码版和 EXE 版的默认数据目录彼此独立。若需要迁移，先退出两个服务并备份数据，再把旧项目 `data` 下所需的记录复制到上述历史目录，遇到同名文件先核对。

更新前请先退出托盘服务，再替换 EXE。清理缓存只需在退出后移走 `runtime` 文件夹，下一次启动会重新展开。若彻底移除程序，先备份历史记录，再删除 EXE 和对应的用户数据目录。

### 校验文件

外层 EXE 没有代码签名，Windows 可能显示未知发布者。请从可信来源取得文件，下载后在文件所在目录执行下列 PowerShell 命令，核对结果与发布方提供的 SHA-256。若不同，请勿运行。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Gemini-Lens.exe
```

## 给构建者

使用 Windows x64、系统自带的 .NET Framework 4.x C# 编译器及[官方 Node.js 24.22.2 x64 Windows 包](https://nodejs.org/dist/v24.22.2/node-v24.22.2-win-x64.zip)。构建时保留与 node.exe 同目录的 LICENSE，无需安装 npm 包。

```powershell
npm run check
npm test
npm run build:windows
npm run test:portable
```

构建脚本只打包明确列出的程序文件，并核对 [Node 运行时的官方摘要](https://nodejs.org/dist/v24.22.2/SHASUMS256.txt)、许可和项目的 vendor.lock。产物是 `artifacts/Gemini-Lens.exe` 及 `artifacts/Gemini-Lens.exe.sha256`。验证脚本在隔离用户目录和不含 node 或 agy 的 PATH 中运行，使用合成回答，核对本地评分与重启后的历史。测试不会登录账号或发起模型请求。

运行时许可随 EXE 一起提供，可在托盘菜单选择「查看开源许可」。其中包含 [Node.js 及自带组件的完整许可](https://github.com/nodejs/node/blob/v24.22.2/LICENSE)和[项目所用的第三方组件许可](../THIRD_PARTY_NOTICES.md)。
