# Dubias 离线组件

来源为 [Ikaleio/dubias](https://github.com/Ikaleio/dubias)。SDK 与参考库沿用上游 MIT 协议，见 LICENSE。SDK 内嵌的 [fzstd 0.1.1](https://unpkg.com/fzstd@0.1.1/LICENSE) 另附 LICENSE.fzstd。

| npm 发布包 | 源码提交 | 本地文件 |
| --- | --- | --- |
| [lmfpd-sdk 0.3.0](https://registry.npmjs.org/lmfpd-sdk/-/lmfpd-sdk-0.3.0.tgz) | [c8bf37e](https://github.com/Ikaleio/dubias/tree/c8bf37e31ed0969fd53d214616954ab22fd6c92c) | index.js 原样改名为 index.mjs |
| [lmfpd-data 0.0.1797503137006](https://registry.npmjs.org/lmfpd-data/-/lmfpd-data-0.0.1797503137006.tgz) | [320d03d](https://github.com/Ikaleio/dubias/tree/320d03d900013e54df2d39190b19905805935c03) | bundle.json 原样改名为 unified_bank.json，另附解压后的 shared_detector.bin |

参考库构建于 2026-12-17 10:18 UTC，包含 83 个型号，其中 11 个属于 Gemini。按 bundle.json 中 files 下 shared_detector.bin 的 parts 顺序拼接 chunks，再以 Zstandard 解压。解压结果的 SHA-256 应为 `a209ffa4f8b88620c884bbb3ae4494308b2a81d95996672f034413cb759ebf0f`，与清单一致。

两个 npm 压缩包均已按发布时的 SHA-512 完整性值核对。

```text
lmfpd-sdk   sha512-kPeeUWfBXBwqxg1EM7YU/i1yrF2frnggZDkYVRsWbaacvk8B+QSUW6vKFDqWPDW6kMw5qaiyZYU0Ek7am6yyjA==
lmfpd-data  sha512-6Shg0fdzsrl94NNUN41D8mMYHYhs34EN8td4yiwy4IGYLn/Qfya2XgPYD2BhXA0BmSabETvXEzUmRvsj+dDFnw==
```

面板仅调用 SDK 的本地题目生成、数字解析与排名方法。加载时指定本目录，不使用远程数据源和用户缓存。三条回复分别计分所用的数字数量不超过各题要求，最低有效数量为要求数量的 55% 向上取整。面板在 SDK 的分布检查之前还会拦截重复回答、等差数列和精确循环。SDK 使用多种语言生成题目，建议逐题原样复制。

[项目方法说明](https://lm.ikale.io/docs/principles/)介绍了排名和校准过程。置信度限于库内候选，无法确认后台身份或思考强度。已用[上游公开参考回答](https://github.com/Ikaleio/dubias/blob/320d03d900013e54df2d39190b19905805935c03/data/unified_reference.jsonl)回放 Gemini 4 Neon、Carbon、Hydrogen、Argon 各自的首批 query-10、query-11、query-12。四组都能返回相应型号为首选。回放只用于检查接入流程，不能推算独立准确率。
