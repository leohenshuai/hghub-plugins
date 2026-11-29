# KKAV 2026-11-29 API 地址轮换恢复

运行：

```sh
node tests/kkav-repair/recovery.test.mjs
node tests/kkav-repair/quickjs.mjs
```

加载真实插件代码，mock HTTP；覆盖近期缓存仍指向旧站、旧 API 返回 200 HTML、入口发现新站、ENC3 解密、内存缓存更新、分类与分页、封面 datauri、取消/认证/限流不重试、只重新发现一次、17秒 API恢复预算。测试不访问生产网络。

## 现场证据

2026-11-29：`62mwxk.com/home.htm` 公布 `www.53fuwk.com`；旧 `www.57hqky.com/api/movie/tags` 返回相同的跳转HTML（HTTP200），新站同一接口返回 ENC3 JSON。旧插件12小时内直接复用地址缓存，非JSON响应不触发重新发现，导致首页及分类列表报告 UPSTREAM_CHANGED。

修复后，从故意写入的旧站新鲜缓存开始，实际首页得到3分区/36项，分类26得到20项及下一页，详情278618通过；样例封面解包为JPEG。播放主节点连接失败后，原有备用h1.qhkjapp.com返回清单、16字节密钥、首片206，AES解密后TS同步字节通过。

这不等于全片和所有作品已验证，也不保证将来入口/站点不再变化。本次没有修改视频节点、解密算法或放宽TLS。

## 完整播放 URL 修复（v1.1.5）

用户后续报告作品270371和275369仍404。复现得到接口的h264m3u8url/2已经是完整HTTPS链接，旧代码却继续在前面拼M3U8_LINES域名，实际请求路径为`/https://另一节点/data/...`。上轮样片278618是相对路径，未覆盖这种格式；因此不能以单样片通过代表所有播放地址格式正确。

本次完整URL原样使用，相对路径仍使用已有主备；保留签名查询参数、按实际origin设置serverId、重复候选去重。未知HTTPS官方地址不跨CDN改写，不增加域名，不接受HTTP或内嵌凭据地址。

```sh
node tests/kkav-repair/playback-urls.test.mjs
# Node和QuickJS共用的主备矩阵已加入完整URL场景
node tests/failover/build-tests.mjs
node tests/failover/bundle.cjs
qjs -m tests/failover/bundle-qjs.js
```

两部报告作品均实际取得官方URL对应的清单、16字节AES密钥和首片206；首片解密后偏移0/188/376为TS同步字节0x47。未在iPhone中观看、拖动或验证全片。

同批报告的两张封面也返回完整地址，旧封面构造又重复了图床基址中的`/data`，实际变成`/data/data/...`。已只剥离一次匹配的基址路径前缀，再保持原cover_64_2/datauri协议。两张实际封面均HTTP200且解包为JPEG；其中原data URI误标image/png，现按JPEG/PNG文件头纠正类型。新增回归覆盖这两个真实路径、相对封面、根图床配置和错误MIME。
