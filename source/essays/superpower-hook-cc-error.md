---
title: 解决Superpower的Hook在CC中的报错
date: 2026-08-30 21:00:00
layout: essay
tags:
  - 工具
---

把 Git Bash 安装到默认路径，或者在 `settings.json` 中设置环境变量 `CLAUDE_CODE_GIT_BASH_PATH`，值为 Git Bash 的实际安装路径，例如：

```json
{
  "env": {
    "CLAUDE_CODE_GIT_BASH_PATH": "C:\\Program Files\\Git\\bin\\bash.exe"
  }
}
```
