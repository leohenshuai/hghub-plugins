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
