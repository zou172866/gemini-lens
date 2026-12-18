# CCFingerprint 2.10.0

- 上游 [HoneyMeta/ccfingerprint](https://github.com/HoneyMeta/ccfingerprint/tree/a8913cf9ddd09b0b4cb8cc55c0c2fbef3c9b3249)，提交 `a8913cf9ddd09b0b4cb8cc55c0c2fbef3c9b3249`，MIT 授权，见同目录 `LICENSE`。
- `iq.mjs` 摘自该提交的 [src/iq.js](https://github.com/HoneyMeta/ccfingerprint/blob/a8913cf9ddd09b0b4cb8cc55c0c2fbef3c9b3249/src/iq.js)，原文件 Git blob 为 `746119cff4671dd29ac16061f8b144651cb0efe1`。从 `export const IQ_VERSION` 到 `gradeAnswer` 结束之间的代码原样保留，添加了来源注释。未引入网络请求、命令行、历史管理或其他模块。
- 面板调用 `buildTasks(seed, 'quick')` 和 `gradeAnswer`。一次会话提交 12 题，用同一份 JSON 收集答案。得分是答对题目占比，四舍五入为整数。上游逐题请求的测试条件不同，不能直接比较成绩。
