# Gemini Lens

[English](README.en.md) · [下载源码 ZIP](https://github.com/zou172866/gemini-lens/archive/refs/heads/main.zip) · [使用指南](docs/guide.md) · [参与贡献](CONTRIBUTING.md) · [MIT](LICENSE)

在自己的电脑上测试 Antigravity 中的 Gemini。**模型指纹**看这轮回答最像参考库中的哪个型号，**能力评分**看它答对了多少题。把两项结果分开记录，可以追踪同一型号、同一思考档位在不同时间的表现。

支持 `agy` 一键检测和桌面端手动粘贴。中文界面，本地判分，支持历史曲线、异常提醒和 JSON 导出。独立社区项目，与 Google 无隶属关系。

![检测台，选择 Gemini 型号、思考档位和检测模式后即可启动](docs/dashboard.png)

## 开始使用

需要 [Node.js 22.16 或更高版本](https://nodejs.org/zh-cn/download)。评分引擎和指纹库都随源码提供，无需运行 `npm install`。

1. [下载项目](https://github.com/zou172866/gemini-lens/archive/refs/heads/main.zip)，完整解压到有写入权限的文件夹。
2. **Windows** 双击 `启动检测面板.cmd`。也可以在项目目录运行 `npm start`。浏览器会打开本机地址。
3. **自动检测**需要安装[官方 Antigravity CLI](https://antigravity.google/docs/cli/)，并在本机登录自己的账号。点「同步可用型号」，选好型号和思考档位，点「一键检测」。只想体验评分可以先选「仅能力评分」。
4. **手动粘贴**无需安装 CLI。在面板切换到手动模式，按提示把题目逐条发到新的聊天会话，再粘贴最终回答。判分可以离线完成。

也可以用 Git 获取项目，在 Windows、macOS 或 Linux 终端中运行以下命令。

```sh
git clone https://github.com/zou172866/gemini-lens.git
cd gemini-lens
npm start
```

若浏览器没有自动打开，复制终端打印的地址即可。关闭服务用「使用指南」底部的「停止本地服务」或在终端按 Ctrl+C。

## 选择检测模式

| 模式 | 模型会话 | 可查看的结果 |
| --- | ---: | --- |
| 仅能力评分 | 1 | 12 道随机题的得分与逐题对错，包含逻辑、计算、代码推演等 |
| 仅模型指纹 | 3 | 数字偏好与 83 个库内候选的匹配排名，含 11 个 Gemini 型号 |
| 完整检测 | 4 | 以上两项及历史对比 |

自动检测通过官方 `agy -p` 逐题新开会话，**使用当前登录账号的额度**。需要时可以停止，已发送的请求仍可能计入额度。启动面板不会自动发题。手动和 CLI 两种来源单独建立基线。

## 看懂一份报告

- **指纹相符**说明行为接近。置信度是库内候选的相对值，无法确认后台身份、思考档位或是否发生换模。
- **能力得分**是本轮答对题目的百分比。相同来源、型号、档位和题库版本的前三轮取中位数，从第四轮起，下降至少 15 分会提醒复测。
- **指纹差异**在所选型号已入库、样本无异常，且其他型号以至少 75% 置信度排在首位时提醒。低置信度和样本异常会单独提示。

这些阈值是复测提示。请结合多轮同条件测试和自己的真实编程任务判断。[详细方法、限制与数据维护](docs/guide.md)

## 隐私和分享

服务只监听 `127.0.0.1`。每人下载并在自己的电脑上运行，无需在面板输入 API Key。不要把面板端口暴露到公网或用于共享账号。[Google 的 CLI 使用说明](https://antigravity.google/docs/faq/)

报告摘要保存在本机 `data/`。面板不把原始回复写入历史文件。CLI 可能自行保留会话，未提交的手动草稿会暂存在浏览器标签页。更新时保留 `data/`，分享时请发本仓库链接，避免误传个人历史。

## 开发和许可

```sh
npm run check
npm test
```

这两项检查使用本地文件和模拟数据，无需登录，也不消耗模型额度。Windows 可加跑 `npm run test:browser`。详见[贡献指南](CONTRIBUTING.md)和[安全报告](SECURITY.md)。

本项目采用 [MIT 许可证](LICENSE)。感谢 [Dubias](https://github.com/Ikaleio/dubias) 提供行为指纹引擎和参考库，[CCFingerprint](https://github.com/HoneyMeta/ccfingerprint) 提供随机出题和判分实现。[第三方组件、版本及许可](THIRD_PARTY_NOTICES.md)
