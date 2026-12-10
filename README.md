# 资源拆包站

登记模块拆包记录，核对分片前后的加载体积与下载耗时变化。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 模块登记 | `module` | 模块登记 | 模块路径、导出符号、依赖数量 |
| 拆分策略 | `split` | 拆分策略 | 策略名称、分割依据、产出数量 |
| 导入图谱 | `imports` | 导入图谱 | 源模块、目标模块、导入方式 |
| 公共抽离 | `shared` | 公共抽离 | 抽离模块、复用次数、抽离体积 |
| 供应商库 | `vendor` | 供应商库 | 库名、版号、按需状态 |
| 入口清单 | `entry` | 入口清单 | 入口路径、挂载路由、首次加载 |
| 动态导入 | `dynamic` | 动态导入 | 目标模块、导入条件、触发方式 |
| 体积统计 | `size` | 体积统计 | 分片编号、压缩前、压缩后 |
| 死码检测 | `dead` | 死码检测 | 文件路径、函数名、引用链 |
| 循环依赖 | `cycled` | 循环依赖 | 起始模块、循环路径、依赖长度 |
| CSS抽离 | `extract` | CSS抽离 | 样式文件、提取规则、生成路径 |
| 文件名哈希 | `hashes` | 文件名哈希 | 原始路径、哈希算法、指纹字符 |
| 运行时块 | `runtime` | 运行时块 | 块标识、包含清单、更新标记 |
| 异步分块 | `async_chunk` | 异步分块 | 分块名称、触发路由、预加载标记 |
| 源码映射 | `sourcemap` | 源码映射 | 源映射文件、映射类型、覆盖模块 |
| 拆包报告 | `report2` | 拆包报告 | 报告标题、分析版本、改善建议 |
| 版本对比 | `compare2` | 版本对比 | 基准版本、对比版本、体积差异 |
| 压缩实验 | `brotli` | 压缩实验 | 算法名称、原体积、压缩体积 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `chunk-station:entries` 这一项，或调用 `resetModule(模块)`。

## 拆分策略撤回核验演练

针对「拆分策略撤回后，生产图册没有撤回状态、现场在途访问如何收尾」的演练，入口在侧边栏
**撤回核验演练**（路由 `/withdrawal-drill`），现场图册页 `desk.html` 是演练中的原标签窗口，
`desk.html?entry=alternate` 是替代入口窗口。

演练代码在 `frontend/src/drill/`，采用事件溯源：所有操作只追加不可变事件，页面状态由
`engine.ts` 的 `replay()` 回放推导，因此已完成和迟到的脚本段会永久与**发生时绑定的制品版本**
结对。持久化在浏览器 `localStorage` 的 `chunk-station:withdrawal-drill`（事件）与
`chunk-station:withdrawal-verifications`（核验记录）两项。

剧本覆盖的关键规则：

- 同一撤回单（`WD-2026-0117`）挂两份制品：原图册在用制品（v1.4.0）与仅供替代入口的制品
  （v1.4.1，初始备用）。
- 原标签放行脚本时**只暂停尾部**：前两段按绑定版本到达，最后一段挂起；恢复后按同一版本续发
  收齐。打开「注入续发失败」开关可演练原请求不能续办、页面改走替代制品兜底的分支。
- 回收经办人须在策略撤回**之前**领取撤回办理；策略一旦撤回，撤回单关闭新领取入口，再领会被
  拒绝，已领取的办理仍可继续。
- 运行时块接班人凭同一条撤回结果领取原块释放单（`REL-RUNT-0001`）；提交时登记原制品的放行
  版本，替代入口制品随同一笔办理同步启用（不占释放单行），新标签随即能实际访问替代入口。
- 工作台「拆分策略」页对已确认策略执行撤回记录时，会同步关闭演练撤回单，并在该页展示撤回
  核验结论（在途访问结局、接续释放单、续发版本与逐段版本结对明细）。

无头断言（Node 22，无需浏览器）：

```bash
cd frontend
npm run test:drill
```
