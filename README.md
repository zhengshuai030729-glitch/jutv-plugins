# 聚视 TV 插件仓库

在聚视 TV「插件仓库」中填入订阅链接（jsDelivr 镜像，国内优先）：

```
https://cdn.jsdelivr.net/gh/zhengshuai030729-glitch/jutv-plugins@main/index.json
```

cdn 域名被拦时换 jsDelivr 其他镜像（同一文件）：

https://fastly.jsdelivr.net/gh/zhengshuai030729-glitch/jutv-plugins@main/index.json

jsDelivr 拉不到时换 GitHub 直连：

```
https://raw.githubusercontent.com/zhengshuai030729-glitch/jutv-plugins/main/index.json
```

共 21 个插件，文件均经 jsDelivr 镜像分发、sha256 校验。其中泥巴影院、努努影院、威视TV、91毒舌电影、Animoe动漫、韩剧达达
为声明式 JSON 版（需聚视 TV v1.2.9 及以上；Animoe v1.1.1 需 v1.3.2 及以上解密 enc! 加密清单），其余为 JS 版。

## 插件开发

开发规范（Plugin API v1，可直接发给 AI 编程工具生成插件）：
[PLUGIN_DEV_GUIDE.md](PLUGIN_DEV_GUIDE.md)
