# KKAV 2026-12-20 公开静态页面适配回归

本轮在保留旧 JSON/ENC3 路径的前提下，增加匿名公开 HTML 首页、分类、列表分页与详情元数据适配。静态源作品使用 `html:playN:ID`，分类使用 `html:listN`，分页游标使用 `html:listN:PAGE`；不将旧 API 数字 ID 映射到静态作品。旧记录不迁移、不覆盖。

静态播放、封面与搜索未适配。静态详情返回明确 locked 的单集，不返回可播流；直接请求其播放返回 UNSUPPORTED。没有执行网站脚本，没有访问图片或音视频。标题只提取明确 URI 编码字面量并调用标准 decodeURIComponent，不做任何自定义编码保护还原；现有 ENC3 实现保持原样。

## 可重复的离线测试

从仓库根目录执行：

```sh
node tests/kkav-repair20/run.mjs
qjs -m tests/kkav-repair20/run-qjs.mjs
node tests/kkav-repair/recovery.test.mjs
node tests/kkav-repair/playback-urls.test.mjs
```

冻结候选的真实结果：Node 125 断言、独立 QuickJS 125 断言、旧诊断 13 项、旧恢复 21 项、旧播放/封面 URL 27 项均通过。`run-qjs.mjs` 依赖 QuickJS 的 `os` 模块，不能用 Node 执行。追加授权最小维护旧 discovery 假宿主，补齐 hg.html；静态页也不可用时断言 static-site-discovery 并保留旧 probes，首项请求数增加一次静态验证；13 项全部保留。命令：`node tests/kkav-repair/discovery.test.mjs`。

新测试覆盖：首页、静态分类模板、标题标准 URI 解码、作品路径命名空间、去重、无状态分页、错误分类、旧记录拒绝错片、跨分类/外链/异常页码游标拒绝、当前页锚点与下一页结构变化、取消、截止时间、网络/未知异常、401/402/403/429 与密码/年龄门槛/人机 DOM 终止。HTML 桥只模拟本插件使用的选择器，不执行脚本；不是宿主原生 HTML 引擎或真机。

## 现场 HTML 重放（需本次临时证据仍在）

```sh
node --stack-trace-limit=0 tests/kkav-repair20/replay-public.mjs
```

该命令不联网，只读取 `/tmp/kkav20-{home.html,menu.js,list.html,detail.html,list2.html}`，测试实际插件返回值。临时材料不进入 Git，输出不含标题、封面地址或正文。

结果：3 分区，每区 38 条；23 分类；第 1/2 页各 30 条、无交集，游标 `html:list1:2` → `html:list1:3`；详情 ID 和标题与首项一致，播放明确 locked。真实第 2 页仍写 `data-page="1"`，所以分页以同分类高亮当前页链接为准，同时严格要求下一页链接。

没有 Rust 宿主或设备验收。解析按 512 KiB、分区/卡片上限有界，每 12 个卡片让出并检查取消/预算；未以 Node 总耗时冒充宿主 1 秒同步预算验收。
