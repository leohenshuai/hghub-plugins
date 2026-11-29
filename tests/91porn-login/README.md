# 91porn 登录

入口：HGhub「插件管理 → 91porn → 插件账号」。

- 优先选择镜像站网页登录（sp2026.com）；主站 91porn.com 是另一个独立登录选项。
- 在原站网页中输入账号、密码和图片验证码。站点 fingerprint 脚本在该独立网页中自行执行，不由插件伪造。
- 登录提交后通常返回站点首页；若未自动结束，登录成功后点窗口顶部「完成」。插件仍会再次读取同一站点首页，只有确认真实退出链接才认可登录。
- CLIPSHARE 是游客也会得到的会话 Cookie，不能单凭它证明已登录。
- Cookie 由宿主管理，不经过插件导出、不写诊断日志。插件仅保存登录站点的 origin；不会保存用户输入的密码。
- 登录后页面与签发请求使用该站点的会话。主站/镜像的 Cookie 不互相复制；已登录站点失败时不会默默切成另一站游客。
- 会话过期会提示重新登录。退出即使站点离线也会尝试清除两个已声明站点的本地 Cookie 和账号站点记录。
- iOS 必须安装包含 `IosLogin` 适配器的新版 App，只有更新插件不够。旧 App 仍可用游客模式，登录按钮会明确提示需要新版。

## 回归

```sh
node tests/91porn-login/auth.test.mjs
qjs -m tests/91porn-login/auth-qjs.js
node tests/91porn-repair/restrictions.mjs
node tests/failover/test-91porn.mjs
```

所有测试使用 mock 网页和宿主；不提交账号密码，不代表真实用户的登录或新片播放已经成功。Native Rust helper tests are in `src-tauri/src/ios_login.rs` in the app repository and have not been run before explicit build authorization.
