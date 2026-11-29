---
permalink: 2026/11/29/ai/from-mcp-to-cli-skill/
title: 从 MCP 到 CLI + Skill：我为什么把大部分 MCP 换掉了
date: 2026-11-29 20:39:32
tags:
  - MCP
  - Agent
  - Skill
  - AI
categories:
  - AI
mermaid: true
---

去年给 agent 接了一堆 MCP server，很兴奋；用了一年，痛点集中在上下文、排障和维护上。今年我把大部分换成了「可执行脚本 + SKILL.md」（下称 **CLI + Skill**）。为什么？每个动因配一个例子说明。

## 一、两种方案一句话

```mermaid
flowchart TB
    subgraph MCP["MCP：协议栈方案"]
        M1["模型"] -- "工具调用协议" --> M2["MCP Client"]
        M2 -- "握手/初始化" --> M3["Server A (常驻进程)"]
        M2 --> M4["Server B (常驻进程)"]
        M3 & M4 -- "JSON Schema 全量注入" --> M6["模型上下文"]
    end
    subgraph CLI["CLI + Skill：文件方案"]
        C1["模型"] -- "一条 shell 命令" --> C2["脚本 (随用随起)"]
        C1 -- "触发才读" --> C3["SKILL.md 说明书"]
    end
```

**MCP** 把工具做成模型要"现场学习"的协议接口；**CLI + Skill** 把工具做成模型早已学会的命令行 + 一份按需阅读的说明书。

## 二、动因一：上下文账单

**MCP 在会话开始时，把所有 server 的全部工具定义塞进上下文。** 一个工具长这样：

```json
{
  "name": "create_note",
  "description": "在博客中创建一篇新笔记，会根据分类自动选择目录，生成 frontmatter……",
  "inputSchema": {
    "type": "object",
    "properties": {
      "title":    { "type": "string", "description": "笔记标题" },
      "content":  { "type": "string", "description": "笔记正文，支持 Markdown" },
      "category": { "type": "string", "description": "分类目录，如 AI、Docker、随笔" },
      "tags":     { "type": "array", "items": { "type": "string" }, "description": "标签列表" },
      "publish":  { "type": "boolean", "description": "是否立即提交并推送发布" }
    },
    "required": ["title", "content"]
  }
}
```

十来个 server、几十个工具，会话还没开始就烧掉几万 token。Anthropic 实测：工具定义最夸张时让 agent 开工前先"背" 15 万 token，改成按需加载后降到 2 千（省 98.7%）。

Skill 平时常驻的只有一句 `description`：

```yaml
---
name: note-taker
description: 用户说「记笔记」「记录一下」或要求保存信息时使用，将笔记作为 Hexo 博文写入并自动提交推送。
---
```

几十个 token，任务真涉及了才读正文。

更隐蔽的是**中间结果也要过模型**。把会议记录里的待办写进 Jira：

```text
MCP:  read_file("会议记录.md")   ← 3 万 token 进上下文
      create_issue(整份待办)      ← 复述一遍，又过一次模型
```

CLI 用管道，中间结果根本不进上下文：

```bash
./meeting extract 会议记录.md --json \
  | jq -r '.action_items[]' \
  | ./jira issue create --stdin
# 模型只看到最后输出的几行 issue 链接
```

## 三、动因二：链路与排障

**MCP 的一次调用要穿过：常驻进程 → 握手初始化 → schema 校验 → 传输层。** 挂掉时你看到的是：

```text
MCP server "note" not connected
```

是进程死了、握手失败、schema 不匹配，还是超时？排查要穿透协议层，每个客户端的配置格式还不一样：

```json
{
  "mcpServers": {
    "note": {
      "command": "node",
      "args": ["./note-server/build/index.js"],
      "env": { "BLOG_DIR": "/workspace/blog" }
    }
  }
}
```

CLI 挂了长这样：

```text
$ ./blog note add --title "测试" --category AI
Error: 分类目录 source/_posts/AI 不存在，可先执行 ls source/_posts/ 查看
```

报错直接指向原因，排障方法与 `git`、`npm` 完全相同。进程随命令起止，没有孤儿 server。

## 四、动因三：模型的主场作战

shell 是模型预训练里见过天量的东西——管道、重定向、`--help`、报错换参重试，全是内化的本能。所以 SKILL.md 正文里写的示例，模型照抄就会：

```bash
# 列出所有分类
ls source/_posts/

# 干跑一遍确认没问题，再真正推送
./blog note add --title "标题" --category AI --dry-run
./blog note add --title "标题" --category AI --push
```

而 MCP 工具是"客场"：`note_create` 这种私有语义要靠注入的描述现学，工具一多还会撞车——两个 server 都有 `list_files`、描述含糊，模型就开始选错。

## 五、动因四：开发与维护

写一个最小的 MCP server，也要 SDK + 装饰器 + 常驻进程：

```python
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("blog")

@mcp.tool()
def create_note(title: str, content: str, category: str = "随笔") -> str:
    """创建一篇博客笔记"""
    ...

if __name__ == "__main__":
    mcp.run()
```

写完还要注册进每个客户端的 JSON、管版本兼容、保证进程活着。

CLI + Skill 是两个文件，改完即生效：

```text
.agents/skills/note-taker/
└── SKILL.md    # 触发条件、分类规则、frontmatter 模板、
                # git 提交推送的完整命令，全写明
```

分享给别人 = 把目录拷走，零配置分发。

权限也精确到命令级，一条正则就表达清楚：

```yaml
allow:
  - Bash(git add source/_posts/*)
  - Bash(git push origin master)
deny:
  - Bash(blog publish --force*)
```

而 MCP 的确认通常只能到 server / 工具级，调用过程对使用者是黑盒。

## 六、公平起见：MCP 仍然合适的场景

1. **没有 shell 的环境**：桌面客户端、网页 agent，MCP 是唯一入口；
2. **第三方托管服务**：接别人的 SaaS，OAuth 由客户端托管，自己包 CLI 反而要管凭证；
3. **团队共享的服务**：一个 server 全员接上，比每人装一套脚本省事；
4. **需要长驻状态**：订阅推送、保持会话的交互式服务。

分界线一句话：**本地、自有、以文件为中心的工作流 → CLI + Skill；远程、第三方、要托管鉴权的标准化服务 → MCP。**

## 七、迁移清单

1. 把 MCP 工具压平成 CLI：参数变成命令行参数，输出收敛为文本，复杂场景加 `--json`；
2. SKILL.md 的 `description` 写清"**什么时候**该用我"（触发准确率的关键），正文给可直接复制的命令示例，坑（错误码、超时、`--dry-run`）也写进去；
3. 脚本三要求：幂等、stderr 说人话、危险操作默认干跑；
4. 先换"上下文大户"——工具定义多但使用频率不高的 server，收益立竿见影。

## 结语

MCP 把"给模型加工具"标准化了，方向没错；但本地开发场景的最优载体仍是模型最熟悉的形态——一条命令、一份说明书。我现在的配置：**少数远程服务留给 MCP，其余全部回到 shell。**
