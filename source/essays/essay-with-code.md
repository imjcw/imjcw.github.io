---
title: 一段小代码
date: 2026-08-30 11:30:00
layout: essay
tags:
  - 代码
excerpt: 偶尔遇到一段耐人寻味的小代码。
---
今天看到一段 JavaScript，把数组去重写得格外短：

```js
const unique = (arr) => [...new Set(arr)];
```

短归短，可读性也不差。新语法用对了地方，就是一种美。
