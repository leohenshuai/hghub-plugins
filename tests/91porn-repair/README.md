# 91porn 游客访问限制回归

```sh
node tests/91porn-repair/restrictions.mjs
qjs -m tests/91porn-repair/restrictions-qjs.js
```

测试加载实际插件，仅 mock HTTP；不登录、不绕权限、不联网。覆盖新片登录限制、详情 locked 标记、正常游客片、注释/脚本误判以及取消不被地址回退吞掉。

`RESTRICTED_91_HTML=/path/captured.html node tests/91porn-repair/restrictions.mjs` 可额外验证现场抓取页面；页面夹具不提交仓库，避免残留会话信息。

2026-11-29 报告中的 `e478ba1b8e7a7b245b90` 页面明确提示新片限登录；游客模式对照 `1716989600` 的实际 MP4 请求返回206、ftyp标记、H264 profile100。这只能证明该次起播资源可达，不能证明全片或所有作品可播。
