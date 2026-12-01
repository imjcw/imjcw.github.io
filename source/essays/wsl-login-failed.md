---
title: WSL 登录失败：未授予请求的登录类型
date: 2026-12-01 00:00:00
layout: essay
tags:
  - Windows
  - WSL
---

在 Windows 10 中执行 `wsl` 时提示登录失败：未授予用户在此计算机上的请求登录类型，并出现错误代码：

```text
Wsl/Service/CreateInstance/CreateVm/HCS/0x80070569
```

> **重要：请以管理员身份**打开命令提示符或 PowerShell，然后重启 `vmcompute` 服务：

```bat
net stop vmcompute
net start vmcompute
```

然后再次执行 `wsl` 即可。
