---
permalink: 2026/12/01/wsl/login-failed/
title: WSL 登录失败：未授予请求的登录类型
 tags:
    - WSL
 date: 2026-12-01 00:00:00
 categories:
    - 系统
---

### 问题

Windows 10 中执行 `wsl` 时提示登录失败：未授予用户在此计算机上的请求登录类型，并出现错误代码：

```text
Wsl/Service/CreateInstance/CreateVm/HCS/0x80070569
```

### 处理方式

以管理员身份打开命令提示符或 PowerShell，重启 `vmcompute` 服务：

```bat
net stop vmcompute
net start vmcompute
```

然后再次执行 `wsl` 即可。