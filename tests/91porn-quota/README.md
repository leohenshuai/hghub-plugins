# 91porn 账号每日额度（注册未满 7 天）

站点规则（用户截图 2026-12-01 确认）：注册未满 7 天的账号，每天最多观看 **10 个最新视频**；7 天前发布的影片不受限制。

## 结论

- 额度是 **服务端按账号计数**，客户端删提示、改 UA、换指纹都没有用；作品页在超限时直接不输出播放器（无 `#player_one`、无 `var vbG`、无 `<source>`），也没有可呼叫的签名接口。
- 真正能省/绕的部分只有三条路：
  1. **游客线路**：发布满 7 天的作品，游客会话可直接取到播放器与签名地址，**不消耗账号额度**。额度用完时插件自动降级走这条。
  2. **地址复用**：同一作品两小时内重看，直接复用已解析的签名地址，不再打开作品页 → 不再计额度。
  3. **账号池 / 等 7 天**：每个新账号各自 10 条/天；账号注册满 7 天自动解除限制。
- 体检、详情预览会真实打开作品页，属于会烧额度的操作，插件已把额度计数本地上限住并明确提示。

## 实现（v1.1.4）

- `quotaGate()`：只认「注册未满 7 天 / 每日最多 N 个最新视频 / 今日已达上限」中英繁文案，与「游客仅限登录」区分，不误导重登。
- 额度页 → 先用游客会话重取同作品；游客可播则返回 `游客线路`；否则 `CONTENT_LOCKED`，`extra.quota={limit,used,day}`、`retryAfterSec=到 0 点的秒数`。
- 本地计数 `91porn:quota:v1`（按本地日期，跨天归零），只在账号会话成功打开带播放器的作品页时 +1。
- 地址缓存 `91porn:urlcache:v1`，TTL 2 小时，只存地址不存 Cookie。
- 签名 Referer 与 `vlk.php` 请求站点跟随实际取页的那一站（游客可能落在镜像）。

## 测试

```sh
node tests/91porn-quota/quota.test.mjs      # 10 例
node tests/91porn-login/auth.test.mjs       # 27 例
node tests/91porn-login/multilingual.test.mjs
node tests/91porn-repair/restrictions.mjs
qjs -m tests/91porn-login/auth-qjs.js
qjs -m tests/91porn-repair/restrictions-qjs.js
```

夹具来自真实页面文案；**没有用真实账号验证额度是否按作品页渲染计数**，也没有验证签名地址 2 小时后是否仍绑定会话/IP。
