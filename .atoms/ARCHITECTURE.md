---
last_updated: 2026-12-17T15:20:00Z
---

# Architecture Design

## System Overview

AtomsDemo 是一个迷你 AI 智能体平台：访客输入一句话，两个智能体接力产出可运行的网页应用。Iris｜规划师 输出简短构建计划，Alex｜工程师 输出一个自包含 HTML 文件，结果在右侧沙箱 iframe 中实时预览。

全栈为 FuncSea（React + Vite 前端 + FastAPI 后端 + PostgreSQL），无注册体系：首次访问在 localStorage 生成匿名 `visitor_id`，所有项目与消息查询都按该 id 过滤。

## Tech Stack

- 前端：React 18 + Vite + TypeScript + Tailwind + shadcn/ui + react-router-dom
- 后端：FastAPI（路由自动发现 `routers/`）+ SQLAlchemy AsyncSession + FuncSea MCP 生成的实体 CRUD
- AI：Atoms Cloud 内置 AIHubService（无需外部 Key）
- 数据：PostgreSQL（`projects`、`project_messages`、`app_records`）。沙箱使用 MessageChannel 发送 CRUD，宿主校验来源并附加项目及访客，经 SDK 访问 `/api/v1/app-records/run`。FastAPI 校验项目归属并按集合分区；导出使用独立 FastAPI + SQLite。
- 前端 SDK：`@metagptx/web-sdk`（`client.entities.*`、`client.ai.gentxt`、`client.apiCall.invoke`）

## Module Design
| Module | Responsibility | Key Files |
|--------|---------------|-----------|
| 首页工作台 | 输入卡、示例 prompt、项目/发现/模板三 Tab、空状态 | `src/pages/Index.tsx` |
| 项目工作区 | 三栏布局、对话流、消息队列、预览与代码面板 | `src/pages/Workspace.tsx` |
| 导航侧栏 | 收起/悬停展开、项目历史、切换到对应项目、状态持久化 | `src/components/atomsdemo/ProjectSidebar.tsx` |
| 智能体编排 | Iris 规划组件 + Alex 生成 React 源文件，固定 Vite 入口与依赖，旧工程兼容 | `src/lib/agent.ts`、`src/lib/reactProject.ts` |
| 预览面板 | React 与旧网页均通过 srcDoc 内联预览，不启动开发服务器 | `src/components/atomsdemo/PreviewPanel.tsx`、`src/lib/sourceFiles.ts` |
| 高亮器 | 零依赖 HTML 语法高亮（标签/属性/字符串/注释/关键字） | `src/lib/highlight.ts` |
| 数据访问 | visitor 过滤的项目与消息 CRUD | `src/lib/projects.ts` |
| 匿名身份 | localStorage 访客 ID | `src/lib/visitor.ts` |
| 后端生成兜底 | 非流式、可指定输出的完整 HTML 生成与修订 | `app/backend/services/generator.py`、`app/backend/routers/generator.py` |

## Tech Decisions
| Decision | Choice | Rationale |
|----------|--------|-----------|
| Alex 的 HTML 生成方式 | 优先前端 `client.ai.gentxt` 流式（真实流式可见），输出被截断或不可解析时回退到后端 `/api/v1/generator/build` | SDK 流式接口不暴露 `max_tokens`；完整单文件应用需要充足预算，后端非流式可设置 16000 tokens |
| 迭代修改 | Iris 列出目标文件，Alex 返回 edits；前端在副本逐条唯一匹配后统一保存 | 补丁无效提示并从原版全量回退，行数只做提示 |
| 访客过滤 | 所有读写查询都带 `visitor_id`，并在读取单条时二次校验归属 | 无登录体系下的数据隔离 |
| 对话持久化 | 每个智能体步骤一条 `project_messages` 记录，含 status/error | 刷新后可完整恢复对话与失败重试入口 |
| 未完成项目恢复 | 项目状态为 `generating` 且无成功结果时自动续跑 | 刷新中断后不留下永久卡住的项目 |
| iframe 安全 | `sandbox="allow-scripts allow-forms allow-modals"`，不含 `allow-same-origin` | 生成代码不能访问宿主页面 |
| 侧栏 | 默认收起为 64px 窄条，悬停或点击展开，宽度写 localStorage | 满足默认收起、持久化与自动收回 |

## File Tree Plan

```
app/frontend/src/
  pages/Index.tsx            首页工作台
  pages/Workspace.tsx        项目工作区
  components/atomsdemo/      PromptComposer / ProjectCard / FeedCard / AgentActivityCard / PreviewPanel / ProjectSidebar / StatusDot
  lib/agent.ts               智能体编排
  lib/projects.ts            数据访问
  lib/highlight.ts           HTML 高亮
  lib/format.ts              相对时间与标题截断
  lib/feed.ts                发现与模板素材
  lib/types.ts               共享类型契约
app/backend/
  services/generator.py      单文件应用生成与 HTML 提取校验
  routers/generator.py       POST /api/v1/generator/build
```

## Implementation Guide

- 数据契约：`Project{id,prompt,plan,code,status,visitor_id,created_at}`、`ProjectMessage{id,project_id,role,content,status,error,visitor_id}`；后端字段与前端类型保持一致。
- 生成流程：写用户消息 → Iris 流式计划（逐 chunk 更新卡片）→ Alex 生成 HTML → 归一化（截取 `<!DOCTYPE` 到 `</html>`、校验 `<body>`）→ 更新项目为 completed → 刷新预览。
- 失败路径：对应卡片置 `failed` 并写入 error，项目状态置 `failed`，卡片内提供「重试」。
- 验证：`pnpm exec tsc -p tsconfig.app.json --noEmit`、`pnpm run lint`、`pnpm run build`；后端 `python -m py_compile`。
