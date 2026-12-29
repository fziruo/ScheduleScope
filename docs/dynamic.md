# 接入动态重排

一次改选可能让某项任务多执行一次，让另一项任务失去机会，还会改变后续处理和交付。`schedulescope.dynamic/v1` 按稳定的任务 ID 对齐两次排程，允许每项任务出现零个、一个或多个活动，也允许并行执行。若每个任务始终按固定工序串行加工，可使用[固定工序重排协议](adapter.md)。

## 先看一次改选

打开源码包的 [index.html](../index.html#dynamic) 或构建后的 `dist/ScheduleScope.html`，进入「联动分析 → 动态重排」。保留默认的「窗口先关闭」和第 2 次决策，点击「运行改选」。内置程序在浏览器里重新计算整份计划，无需启动服务。

[潮间带示例](../adapters/dynamic/demo.cjs)使用合成的 20 个观测目标、3 架航机、各自独立的处理器和 1 个接收站，时域为 88 分钟。`window` 优先选择窗口先关闭的目标，`value` 优先选择单次采集总价值高的目标。每架参与采集的航机产生一份产品。产品经机上处理后，传输时同时占用航机和接收站。逾期仍可接收，只有按时接收的产品得分。

第 0 分钟，雷达航机已分派给 CLIFF。此时把 SAND 的双机采集改成 EGRET 的单机采集，雷达安排保持不变，空出的红外航机从第 1 分钟开始采集 TIDE。后续决策继续使用原策略。

本版示例用 `wetlands-v2` 标识这批数据。所有资源分派都按承诺顺序编号，包括没有备选项的分派。同在第 0 分钟，CLIFF 的事件号为 1，SAND 的事件号为 2。若重排结果删除或修改先前的 CLIFF 分派，校验器会拒绝它。旧的 `wetlands-v1` 对比仍可用原来的基准、请求和结果一起查看。重新试排请用新版基准。

| `window` 第 1 个改选项 | 基准 | 改选后 |
| --- | ---: | ---: |
| 总得分 | 212 | 241 |
| 按时产品 | 23 | 24 |
| 生成产品 | 27 | 26 |
| 采集次数 | 22 | 23 |
| 资源占用总时长（资源分钟） | 328 | 316 |

点排程上的圆点选择其他决策。切换任务差异图的指标，查看哪些任务新增、未执行或交付发生变化。资源占用总时长按每项活动的持续时间乘以资源数量后求和。

## 从文件接入

**复查已有结果**时，按顺序操作即可。

1. 点击「导入动态基准」，选择 [baseline.json](../examples/dynamic/baseline.json)。
2. 展开「接入自己的调度器」，点击「恢复请求」，选择 [request.json](../examples/dynamic/request.json)。
3. 点击「导入结果」，选择 [result.json](../examples/dynamic/result.json)。

**自己运行示例**时，在项目根目录使用 Node.js 22 或更高版本。下面的重定向命令适用于 Bash 和 Windows 命令提示符。示例只用 Node.js 内置功能。

```sh
node adapters/dynamic/demo.cjs baseline > wetland-baseline.json
```

导入 `wetland-baseline.json`，选定决策和改选目标，点击「导出请求」。把下载的文件保存到项目根目录并命名为 `my-request.json`，再运行以下命令。

```sh
node adapters/dynamic/demo.cjs replay < my-request.json > my-result.json
```

在原页面点击「导入结果」选择 `my-result.json`。重新打开页面后，先导入同一基准，再恢复原请求。同一选项每次新建请求都可能产生不同的 `requestId`，旧结果只能与原请求配对。导入外部基准后若要再次使用浏览器内置程序，请点「恢复示例」。

## 直接调用本机程序

在项目根目录启动明确指定的适配器。

```sh
node scripts/serve.cjs --dynamic node adapters/dynamic/demo.cjs replay
```

打开[本机动态重排页](http://127.0.0.1:4173/#dynamic)，选定改选项，点击「本机重排」。若使用其他端口，先设置环境变量 `PORT`，例如在 PowerShell 中执行 `$env:PORT = '4174'`，并相应修改网址。结束时在终端按 Ctrl+C。

- 「运行改选」使用内置示例。「本机重排」把当前请求发送到同源的 `/api/replay`，只在页面检测到匹配的动态服务时显示。直接打开离线 HTML 可使用文件交换。
- 接入自己的程序时，将 `--dynamic` 后面的命令换成适配器的可执行文件及参数，并在页面导入该程序生成的基准。每次调用从标准输入接收一份 UTF-8 JSON 请求，成功时向标准输出写一份结果并以 0 退出。诊断信息留在调度端。动态协议仅定义成功结果，失败时以非零状态退出。
- 服务监听 `127.0.0.1`，一次处理一个请求。默认适配器超时为 30 秒，请求上限 16 KiB，输出上限 10 MiB。页面导入单个文件的上限也是 10 MiB。只启动可信命令，执行权限与启动服务的本机账户相同。

## 字段约定

三类文件的 `protocol` 都是 `schedulescope.dynamic/v1`。下面列出的字段均必填，活动的 `event` 为可选项。每层对象只接受约定字段。所有 ID、标题和名称均为 1–150 个 Unicode 字符，禁止首尾空白、控制字符和孤立代理码。时间和得分为 0 到 10¹⁰ 的有限数值，计数在同一范围内取整数。

| 对象 | 字段与含义 |
| --- | --- |
| 基准 | `type` 为 `baseline`。`runId` 标记基准版本，输入或调度逻辑变化时应更新。`title` 是场景标题，`unit` 为 `min`、`s` 或 `ms`，`horizon` 是正数。`resources`、`types`、`plans` 分别列出资源、活动类型和方案。 |
| 资源与类型 | 资源含 `id`、`name`、`group`。分组取 `device`、`cpu` 或 `ground`。类型含 `id`、`name`，示例使用 `single`、`joint`、`cpu`、`dl`。各列表内 ID 唯一。 |
| 方案 | `id`、`name`、`activities`、`alerts`、`choices`。只读方案的 `choices` 为 `[]`。所有方案保留同一组任务 ID，包括未执行的任务。 |
| 任务汇总 `alerts[]` | `id` 为任务 ID。`score` 是任务得分，`onTime` 是按时数量，不能超过产出数 `products`。`visits` 是执行次数。`first`、`last` 是首次和末次实际接收时刻，含逾期接收，须满足 `first ≤ last`。从未接收时两者均填 `null`。 |
| 活动 `activities[]` | `task` 引用任务，`kind` 引用活动类型。`resources` 是非空且无重复的资源 ID 列表。活动按 `start` 非递减排列，占用区间为 `[start, end)`，须在时域内且长度为正。同一资源的占用不能重叠。可选 `event` 是方案内唯一的正整数决策编号。 |
| 改选项 `choices[]` | `option` 是方案内唯一的正整数选项编号。`event` 指向基准活动，同一事件可有多个选项，决策时刻 `at` 须一致。`original` 和 `alternative` 分别为两个不同的任务 ID。`sat` 是两项共享的一个资源 ID。 |
| `old` 与 `new` | 两者均含 `start`、`kind`、`team`，分别描述原动作和备选动作的实际开始时刻、类型与资源集合。开始时刻可晚于 `at`。`old` 必须匹配基准活动，`new` 必须匹配结果中带同一 `event` 的改选活动。 |
| 请求 | `type` 为 `request`。`runId`、`planId` 选定基准和方案。逐字段复制改选项的 `event`、`at`、`original`、`alternative`、`option`，另生成唯一的 `requestId`。 |
| 结果 | `type` 为 `result`。`request` 原样回传完整请求。`plan` 包含改选后的完整方案，保留原方案 ID，`choices` 必须为 `[]`。 |

基准容纳 1–200 个资源、1–24 种活动、1–64 个方案和 1–5,000 个任务。任务数与方案数之积最多 80,000。每方案允许 1–16,000 个活动、最多 24,000 次活动资源引用和 80,000 个改选项。

## 哪些检查由谁完成

[协议校验器](../src/dynamic.js)可在 Node.js 中独立使用。以下代码在项目根目录运行，复核同一改选。

```js
const demo = require('./adapters/dynamic/demo.cjs')
const model = require('./src/dynamic').open(demo.baseline())
const request = model.request('window', 1, 'tidal-example-01')
const result = demo.replay(model.verify(request))
const plan = model.accept(request, result)
console.log(plan.alerts.reduce((sum, a) => sum + a.score, 0)) // 241
```

- `open` 检查基准、引用与资源冲突。`verify` 核对请求与基准选项。`accept` 核对请求回执、完整排程、任务集合、备选动作及已固定的活动。
- 对 `start < at` 或带有更早 `event` 的活动，校验器要求保留任务、类型、时间、事件号及资源集合。**同刻已承诺的活动也应标记事件号**，否则只看开始时刻无法判断先后。适配器仍须按实际决策顺序还原状态，保留所有先前承诺，只在指定事件改选一次。
- 调度器负责检查候选可行性、领域约束和统计口径，并重新计算后续活动及任务汇总。页面无法从时间重叠独立判定因果，也不会从活动推算业务得分。交换文件只放可公开的名称、记录和指标，输入数据、策略代码及内部日志留在调度端。
