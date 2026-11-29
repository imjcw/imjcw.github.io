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

去年给 agent 接了一堆 MCP server：Jira、Confluence、SLS 日志、MySQL、Kafka、邮件。用下来发现几个反复出现的问题：上下文被工具定义占满、server 挂了不好排查、换个客户端要重新配置一遍。今年我把大部分换成了「可执行脚本 + SKILL.md」的形式（下称 **CLI + Skill**），只留少数场景给 MCP。这篇把原因说清楚，每个动因配一个例子。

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

**MCP** 是协议层方案：工具跑在独立的 server 进程里，以 JSON Schema 向客户端声明，模型通过"工具调用"使用。

**CLI + Skill** 是文件层方案：能力写成一个可执行脚本，配一份 SKILL.md（什么时候用、怎么调、有哪些坑），模型直接用 shell 调。

一句话概括：**MCP 把工具做成模型要现场学习的协议接口，CLI + Skill 把工具做成模型本来就会的命令行，外加一份按需阅读的说明书。**

## 二、动因一：上下文占用（常驻 vs 按需）

**痛点**：MCP 客户端在会话开始时，把所有已启用 server 的全部工具定义（名称、描述、JSON Schema）一次性注入上下文。一个工具的定义长这样：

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

一个工具如此，十来个 server、几十个工具，会话还没开始就占掉几万 token。Anthropic 实测过：工具定义最夸张时，agent 开工前要先处理 15 万 token 的定义，改成按需加载后降到 2 千（省 98.7%）。

Skill 平时常驻的只有一句 `description`：

```yaml
---
name: note-taker
description: 用户说「记笔记」「记录一下」或要求保存信息时使用，将笔记作为 Hexo 博文写入并自动提交推送。
---
```

几十个 token，任务真的涉及了，模型才去读 SKILL.md 正文。

**例子（中间结果）**：把本周的 Jira issue 整理成日报，MCP 的路径是：

```text
jira_search(JQL)             ← 整份 issue JSON（几十 KB）进上下文
模型逐条读出 → 复述成日报     ← 全量数据又过一次模型
```

CLI 用管道，中间结果留在 shell 里，进上下文的只有裁剪后的三列：

```bash
jirab search 'assignee = currentUser() AND updated >= -1d' --format json \
  | jq -r '.issues[] | [.key, .fields.status.name, .fields.summary] | @tsv'
```

## 三、动因二：调用链路（一条命令 vs 一套协议栈）

**痛点**：MCP 的一次调用要穿过好几层——常驻进程、握手初始化、schema 校验、传输层（stdio / SSE / HTTP）。挂掉时看到的是：

```text
MCP server "note" not connected
```

是进程死了、握手失败、schema 不匹配，还是超时？要穿透协议层排查，而且每个客户端的配置格式不一样：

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

报错直接指向原因，排障方法和 `git`、`npm` 一样：看输出、改参数、重跑。进程随命令起止，没有常驻 server 要管。

## 四、动因三：模型熟悉 shell

**本质**：模型在预训练里见过大量 shell 用法——管道、重定向、`--help`、报错后换参数重试，这些都是已经内化的知识，不用教。所以 SKILL.md 正文里的示例，模型照着执行就行：

```bash
# 列出所有分类
ls source/_posts/

# 先干跑确认，再真正推送
./blog note add --title "标题" --category AI --dry-run
./blog note add --title "标题" --category AI --push
```

MCP 工具则要靠注入的描述现场学：`note_create` 这种私有语义，描述写得含糊模型就理解偏。工具一多还会撞车——两个 server 都有 `list_files`，模型就开始选错。

## 五、动因四：开发与维护（两个文件 vs 一套工程）

**痛点**：最小的 MCP server 也要 SDK + 装饰器 + 常驻进程：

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

写完还要注册进每个客户端的配置、管版本兼容、保证进程活着。

CLI + Skill 是两个文件，改完即生效：

```text
.agents/skills/note-taker/
└── SKILL.md    # 触发条件、分类规则、frontmatter 模板、
                # git 提交推送的完整命令，全写明
```

分享就是把目录拷过去，没有配置分发。

权限也能精确到命令级，一条规则就能表达：

```yaml
allow:
  - Bash(git add source/_posts/*)
  - Bash(git push origin master)
deny:
  - Bash(blog publish --force*)
```

MCP 的确认通常只能到 server / 工具级，调用过程对使用者不透明。

## 六、动因五：Skill 能沉淀"怎么用好"的知识

**痛点**：MCP 的使用知识只能挤在工具描述里。为了省上下文，描述必须短，于是模型只知道"有这个工具、参数是什么"，不知道什么场景该用、该按什么顺序、容易在哪里出错。

**本质**：Skill 是一份文档，不是接口声明。文档能装的东西多得多——触发条件、完整流程、决策规则、模板、坑。而且是按需加载的，写多详细都不占常驻上下文（对应动因一）。

拿我博客的 `note-taker` 举例，它告诉模型的不只是"有 git 可用"，而是一整套流程：

```markdown
## 笔记存放位置
- 分类子目录由 frontmatter 里的 `categories` 决定
- 已有匹配的分类目录 → 复用；没有 → 新建该分类子目录

## 记笔记流程
1. 信息不完整时，可以问一两个关键问题补全，但不要过度审问
2. 文件名：`YYYY-MM-DD_短标题.md`，日期前缀保证列表按时间排序
3. 提交前先 `git status` 确认只包含本次笔记文件，避免误提交其他改动
```

同样的知识塞进 MCP，只能压缩成工具描述里的一句"会根据分类自动选择目录"——流程、规范、判断标准都放不下。

**更多的可能性**也由此而来：skill 可以把多步操作写成工作流（选目录 → 生成 frontmatter → 提交推送），把团队规范写成规则（文件命名、提交信息格式），把判断标准写成决策分支（没有匹配分类时怎么办）。模型不只是"会用工具"，而是知道"怎么用对"。

还有一层：**经验能持续沉淀**。用一段时间发现新坑，直接写进 SKILL.md，下次就不再踩，skill 越用越顺手。工具描述很少这样迭代。

## 七、迁移成果：nico-buddy CLI 家族

这套迁移落地下来，是把原有 MCP server 的能力逐个包成 CLI，定位是「面向人和 AI agent」，也就是博客[项目栏目](/projects/)里的这批工具：

| 工具 | 命令 | 覆盖的能力 |
| --- | --- | --- |
| jira-buddy | `jirab` | Jira：JQL 搜索、issue、评论、工作日志、附件下载 |
| confluence-buddy | `cfb` | Confluence 读取，并补上 MCP 没有的附件下载 |
| sls-buddy | `slsb` | 阿里云 SLS 日志查询 |
| db-buddy | `dbb` | MySQL 查询，内置 SQL 解析器只放行查询语句 |
| kafka-buddy | `kafkab` | Kafka 巡检：topics、消费组、消息 |
| email-buddy | `emailb` | IMAP 读信、SMTP 发信 |
| qiyu-buddy | `qiyub` | 七鱼工单模板 |

统一的设计约定，正好对应前面的动因：

- 默认只读，写操作必须显式 `--yes`，支持 `--dry-run` 预览；
- 输出限幅：字段限长、payload 限量，agent 不用为大结果买单（对应动因一）；
- 失败也是机器可读的：稳定 JSON 信封（`ok` / `code` / `reason`）、语义化退出码，配置问题跑 `doctor` 自检（对应动因二）；
- 权限做进工具本身：dbb 只放行查询语句，emailb 发信必须显式确认（对应动因四的可控性）。

## 八、公平起见：MCP 仍然合适的场景

1. **没有 shell 的环境**：桌面客户端、网页 agent，MCP 是唯一入口；
2. **第三方托管服务**：接别人的 SaaS，OAuth 由客户端托管，自己包 CLI 反而要管凭证；
3. **团队共享的服务**：一个 server 全员接上，比每人装一套脚本省事；
4. **需要长驻状态**：订阅推送、保持会话的交互式服务。

分界线一句话：**本地、自有、以文件为中心的工作流 → CLI + Skill；远程、第三方、要托管鉴权的标准化服务 → MCP。**

## 九、迁移清单

1. 把 MCP 工具压平成 CLI：参数变成命令行参数，输出收敛为文本，复杂场景加 `--json`；
2. SKILL.md 的 `description` 写清"**什么时候**该用我"（触发准确率的关键），正文给可直接复制的命令示例，踩过的坑（错误码、超时、`--dry-run`）也写进去；
3. 脚本三个要求：幂等（重跑不产生副作用）、stderr 说人话、危险操作默认干跑；
4. 先换"上下文大户"——工具定义多但使用频率不高的 server，收益最明显；
5. 平滑迁移：CLI 可以兼容旧配置，比如 `jirab` 会回退读取旧 MCP 配置里的 `mcp.servers.jira.env`，不用一口气改完。

## 最后

MCP 把"给模型加工具"这件事标准化了，这个方向没错。但对本地开发场景，更合适的载体还是模型最熟悉的形态：一条命令、一份说明书。我现在只把少数远程服务留给 MCP，其余都回到了 shell。
