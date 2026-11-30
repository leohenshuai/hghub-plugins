# 91Porna 封面错误修复（2026-11-30）

```sh
node tests/porna-repair/images.test.mjs
node tests/porna-repair/quickjs.mjs
node tests/91porn-login/multilingual.test.mjs
```

实际作品459519：分享meta的expose.eisees.com图片返回HTTP200空体；官网 `_detail_` JSON 的poster指向pic.qnlycc.cn，返回73328字节AES图片，解密为73320字节JPEG。两个相关PNG封面也用原密钥真实解密通过。视频签发代码未改变；实际HLS清单200、首资源206已通过，不代表全片/iPhone观看验证。

详情只解析与当前作品ID相同的官方JSON，不执行站点JS、不拼造图片域名。旧分享meta保留为无法识别新版JSON时的兜底。图片transform先识别明文JPEG/PNG/GIF/WebP，空体和非法分组明确报封面错误，不调用AES；加密内容用原密钥解包后再次验证图片头。

所有仓库测试离线运行；Node执行真实AES，QuickJS仅mock原生AES桥接检查分支，不应称为QuickJS真实加解密成功。现场抓取网页和图片没有提交仓库，以免残留签名信息。

91porn另核对同作品中英文页面：英文为`New videos are for logged-in members only`，旧中文规则漏判。新增匹配只修错误分类，不代表用户当前账号会话已恢复，也没有绕过登录或观看权限。
