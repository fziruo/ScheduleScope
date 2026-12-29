# 接入自己的调度器

ScheduleScope 提供基准排程、一次改选和重排结果的交换协议。调度方保留算法、模型、候选生成逻辑与私有输入。页面只需知道已执行的分派、允许改选的任务以及改选后的完整排程。只查看已有排程时，可以直接使用[普通时间线导入](../README.md)。

## 先验证车间示例

打开本机构建的离线版，进入「联动分析 → 外部调度器」。已启动默认服务时，可直接打开[外部调度器](http://127.0.0.1:4173/#connect)。点击「载入示例结果」查看预先计算的试排。这个步骤无需启动 Python。

车间有 8 批工单，每批依次下料、铣削、质检。`fifo` 按当前工序就绪时刻排序，`edd` 按交期排序。两套方案各有 24 次分派。试排将 `fifo` 第 1 次分派从 J01 改为 J02，随后恢复原规则。

| 可以核对的量 | 原方案 | 试排 |
| --- | ---: | ---: |
| J02 完工时刻（分钟） | 26 | 16 |
| J01 完工时刻（分钟） | 21 | 25 |
| J03 完工时刻（分钟） | 29 | 21 |
| 逾期工单数 | 6 | 4 |
| 最后一批完工时刻（分钟） | 49 | 48 |

在「上下对照」里看下料锯 SAW，最初 3 分钟的占用者变了。再看 CNC-1 的第 13 至 17 分钟，原计划里 J01 占用的时段在试排中用于 J03。时间重叠能提供资源竞争的证据，无法单独证明某条传导路径是唯一原因。

## 用天文和算力排程验证接口

这两组文件由独立的 [Node.js 示例](../adapters/node/demo.cjs)通过相同协议生成。在外部调度器页面，按表格从左到右依次导入同一行的文件。结果应与内置合成示例的同一次改选一致。

| 场景 | 导入基准 | 恢复请求 | 导入结果 |
| --- | --- | --- | --- |
| 天文观测 | [astro-baseline](../examples/adapter/astro-baseline.json) | [第 38 步，SN-07 → TDE-16](../examples/adapter/astro-request.json) | [9 项有变化](../examples/adapter/astro-result.json) |
| 算力调度 | [compute-baseline](../examples/adapter/compute-baseline.json) | [第 17 步，SEG-04 → SEG-07](../examples/adapter/compute-request.json) | [19 项有变化](../examples/adapter/compute-result.json) |

要尝试其他候选，可另开本机实例，打开 [4174 外部调度器](http://127.0.0.1:4174/#connect) 后导入上面的天文基准，选定备选并点「本机重排」。算力场景把命令里的 `astro` 换成 `compute` 并导入算力基准。使用其他程序前请先停止占用该端口的示例。

```powershell
$env:PORT = '4174'
node scripts/serve.cjs --adapter node adapters/node/demo.cjs astro replay
```

同一程序也能单独交换文件。把新导出的改选请求放进本地私有目录，再运行下面的命令。

```powershell
node adapters/node/demo.cjs astro baseline private-data/astro.json
node adapters/node/demo.cjs astro replay private-data/request.json private-data/result.json
```

## 选一种交换方式

以下命令均在项目根目录运行。示例使用 Python 3.9 及以上版本和标准库，运行本机服务需要 Node.js 22 及以上版本。

### 文件交换

适合离线环境、较慢的求解器和分开运行的两台机器。页面单次导入的 JSON 文件上限为 10 MiB。先用随项目提供的三份文件走通流程。

1. 「导入基准」选择 [baseline.json](../examples/adapter/baseline.json)。
2. 「恢复请求」选择 [request.json](../examples/adapter/request.json)。
3. 「导入结果」选择 [result.json](../examples/adapter/result.json)。

自己发起一次改选时，选择方案、分派和备选任务，展开「接入说明与请求内容」核对将要传递的字段，点击「导出请求」。把下载文件保存为 `private-data/request.json`，交给调度方。调度方处理完后，在同一页面「导入结果」。若页面已刷新，先重新导入相同基准并恢复这份请求。**每次新请求都要与自己的结果配对**，即使两次选择完全相同，`requestId` 也可能不同。

以下 PowerShell 命令生成基准并处理随项目提供的请求。若已导出自己的请求，将最后一行的输入路径换成 `private-data/request.json`。`$py` 可以换成 Python 解释器的完整路径。

```powershell
$py = 'python'
New-Item -ItemType Directory -Force private-data | Out-Null
& $py adapters/python/demo.py baseline private-data/baseline.json
& $py adapters/python/demo.py replay examples/adapter/request.json private-data/result.json
```

省略输出路径时，`baseline` 写入标准输出。`replay` 不带文件参数时，从标准输入读取一份 UTF-8 JSON，读到文件末尾后向标准输出写入一份 JSON 并退出。以下命令适用于 Bash。

```bash
python3 adapters/python/demo.py baseline
python3 adapters/python/demo.py replay < examples/adapter/request.json
```

### 本机重排

默认服务 `node scripts/serve.cjs` 在 4173 端口提供页面，默认关闭程序调用。保留原服务，在另一个 PowerShell 窗口启动带适配器的实例。

```powershell
$env:PORT = '4174'
$py = 'python'
node scripts/serve.cjs --adapter $py adapters/python/demo.py replay
```

打开 [4174 的外部调度器页面](http://127.0.0.1:4174/#connect)，保留示例基准或导入同一调度器生成的基准。选定备选任务后点「本机重排」。更换自己的程序时，把 `--adapter` 之后的命令替换为实际可执行文件及固定参数。用 Ctrl+C 停止服务。

- `GET /api/replay` 返回 `enabled` 和 `protocol`。启用状态只表示配置了命令，第一次试排才会实际启动程序。
- `POST /api/replay` 接收同源页面发来的单份请求。每次请求启动一个新进程，命令行固定，请求只通过标准输入传入。程序在标准输出只写一份响应，正常返回结果或业务错误时都以状态码 0 退出。日志另写，服务丢弃标准错误。
- 服务绑定 `127.0.0.1`。从启用了适配器的同一地址和端口打开页面。默认每次处理一个请求，请求体上限 16 KiB，接收限时 5 秒，程序限时 30 秒，标准输出上限 10 MiB。长时间求解建议采用文件交换。

## 三份 JSON 的约定

协议标识固定为 `schedulescope.replay/v1`。所有 ID 使用字符串，数字字段使用有限的 JSON 数值。各层只使用协议定义的字段。完整结构见[基准 Schema](../schemas/replay-baseline.schema.json)、[请求 Schema](../schemas/replay-request.schema.json)和[响应 Schema](../schemas/replay-response.schema.json)。下列最小示例只有两个任务，三份 JSON 可直接配套使用。

### 1. 基准

`runId` 标识一次可重现的运行。输入、调度器版本、配置或随机种子变化时更新它。每个方案的 `activities` 按实际分派顺序排列。`step` 从 1 开始，指向该数组中的一行。

```json
{
  "protocol": "schedulescope.replay/v1",
  "type": "baseline",
  "runId": "tiny-01",
  "scene": {
    "version": 1, "domain": "generic", "unit": "min", "title": "单机两工单", "horizon": 5,
    "resources": [{"id": "M1"}],
    "types": [{"id": "cut"}],
    "tasks": [{"id": "A"}, {"id": "B"}],
    "plans": [{
      "id": "p1",
      "activities": [
        {"task": "A", "kind": "cut", "start": 0, "end": 3, "resources": ["M1"]},
        {"task": "B", "kind": "cut", "start": 3, "end": 5, "resources": ["M1"]}
      ],
      "choices": [{"step": 1, "alternatives": ["B"], "note": "两项均可立即下料"}]
    }]
  }
}
```

`choices` 只列调度方允许改选的步骤。每步至多一条，`alternatives` 列出当时可以开始的其他任务，每个任务只出现一次。允许只公开一部分可行备选。`note` 可省略，内容应适合公开。`choices: []` 表示整个方案只读。

### 2. 请求

```json
{
  "protocol": "schedulescope.replay/v1", "type": "request",
  "runId": "tiny-01", "planId": "p1", "step": 1, "at": 0,
  "original": "A", "alternative": "B", "requestId": "tiny-q1"
}
```

这九个字段已经包含一次改选需要的全部标识。调度器用 `runId` 和 `planId` 找到本地状态，核对 `step`、`at` 和 `original`，再次判断 `alternative` 此刻能否执行。`at` 是该行的开始时刻，单位取自基准。无需传入评分函数、资源候选表或私有约束。

### 3. 结果

```json
{
  "protocol": "schedulescope.replay/v1", "type": "result",
  "request": {
    "protocol": "schedulescope.replay/v1", "type": "request",
    "runId": "tiny-01", "planId": "p1", "step": 1, "at": 0,
    "original": "A", "alternative": "B", "requestId": "tiny-q1"
  },
  "activities": [
    {"task": "B", "kind": "cut", "start": 0, "end": 2, "resources": ["M1"]},
    {"task": "A", "kind": "cut", "start": 2, "end": 5, "resources": ["M1"]}
  ]
}
```

原样回传整个 `request`。`activities` 必须含完整排程，包括改选前的活动。返回错误时保留相同的 `protocol` 和 `request`，把 `type` 改为 `error`，去掉 `activities`，增加 `code` 和可公开的简短 `message`。根据原因选择 `INVALID_REQUEST`、`INFEASIBLE` 或 `SOLVER_ERROR`，具体含义见下方排错表。本机服务按错误码显示固定提示，文件交换会显示响应里的说明。

## 将示例换成自己的程序

Python 项目可将 [scope_adapter.py](../adapters/python/scope_adapter.py) 放到调度器的导入路径中。参考[车间示例](../adapters/python/demo.py)替换两个回调。下例中的 `my_solver` 代表你的私有模块，方法名仅用于说明。

```python
from scope_adapter import Infeasible, serve
import my_solver

RUN_ID = "plant-a-2026-01"

def make_scene():
    return my_solver.public_scene(RUN_ID)

def reschedule(request):
    state = my_solver.restore_before(
        request["runId"], request["planId"], request["step"]
    )
    if state.is_proven_infeasible(request["alternative"], at=request["at"]):
        raise Infeasible()
    state.force_once(request["alternative"], at=request["at"])
    state.finish_with_original_policy()
    return state.full_dispatch_log()

if __name__ == "__main__":
    raise SystemExit(serve(RUN_ID, make_scene, reschedule))
```

`make_scene()` 返回基准对象内的 `scene`。SDK 在每次调用时都会读取它以核对请求，计算较慢时可以从本地快照读取。`reschedule(request)` 返回活动列表。SDK 负责封装、过滤字段、校验并输出 JSON。也可在 Python 中直接调用 `baseline(run_id, scene)` 和 `replay(public_baseline, request, reschedule)`。其他语言只要读写相同的 JSON 即可。

仅当调度器确认改选不可行时，才在 `reschedule` 中主动抛出 `Infeasible`。求解超时、搜索尚未找到解、读取状态失败等情况都无法支持不可行结论。SDK 对外只返回固定提示，异常文本保留在调度方。若请求格式本身无效，SDK 会拒绝处理并将错误中的 `request` 留为 `{}`，避免回传未识别数据。此类错误用于本地诊断，请重新导出有效请求。

**精确固定分派前缀。** 若没有中间快照，可用固定输入和种子从头重放。先复现前 `step - 1` 次分派，在第 `step` 次强制选择一次，下一次立即恢复原规则。相同开始时间的活动也有先后顺序。车间 `edd` 方案第 2 次和第 3 次都在第 3 分钟开始。改选第 3 次时，必须保留第 2 次 J02 在 CNC-1 上的加工。按完成时刻重新排序或只冻结 `start < at` 的活动都会破坏这一约定。

## 验收边界

- **工作量固定。** 每份排程覆盖所有任务。每个任务的阶段串行，按任务 ID 和阶段序号对齐。改选前后各阶段的类型、顺序和工时相同。可以变更后续阶段的资源组合或起止时刻。允许试排完工晚于基准的 `horizon`。
- **资源独占。** 一行活动在 `[start, end)` 内同时占用 `resources` 中的全部资源。结束时可立即交接。多资源操作写成一行。并行容量可以拆成多个独占槽位。动态增删任务、改变工时或把工序拆成不同数量的片段超出此接口范围。
- **时间与可行性。** `domain` 可取 `generic`（默认）、`astro` 或 `compute`。`unit` 取 `min`、`s` 或 `ms`。仅分钟场景可选填 `origin`，例如 `1080` 表示时钟从 18:00 开始，活动和请求时刻仍从场景起点计时。`release` 缺省为 0，`due` 和 `value` 可选。活动按开始时间非递减排列，基准活动必须落在场景范围内。建议用整数时钟刻度减少小数误差。页面核对时间、引用、任务覆盖、资源占用、前缀和改选位置。调度方负责核对设备适配、工艺、可见窗口等私有约束，并保证后续实际使用原规则。
- **规模。** 每个场景最多 200 个资源、24 类阶段、5,000 项任务和 64 个方案。任务数乘方案数不超过 80,000，全部方案合计最多 128,000 行活动。单方案最多 16,000 行活动、24,000 次资源引用和 80,000 项备选。ID 与名称限 150 个 Unicode 码点，公开说明限 300 个码点。禁止使用控制字符、孤立代理码点和首尾空白。

结构校验通过后，还可直接调用[交换模块](../src/exchange.js)核对三份文件。在项目根目录运行 `node`，粘贴以下代码。JS 的 `request` 方法使用从 0 开始的数组下标，JSON 中的 `step` 仍从 1 开始。

```js
const exchange = require('./src/exchange')
const lab = exchange.open(require('./examples/adapter/baseline.json'))
const req = lab.request('fifo', 0, 'J02', 'example-fifo-001')
const trial = lab.accept(req, require('./examples/adapter/result.json'))
console.log(trial.report.earlier, trial.report.later) // 7 1
```

## 隐私与排错

只导出愿意展示的数据。任务名称、截止时间、备选集合和资源占用即使不含源代码，也可能暴露业务规律。可使用代号，把映射表、原始实例和求解器放在本地私有目录中。私有模块和密钥无需进入 ScheduleScope 仓库。发布前检查导出的文件、说明与图表。

[本机服务](../scripts/bridge.cjs)通过固定命令启动进程，页面无法指定可执行文件。进程沿用启动者的本地权限，同源检查不能隔离本机其他程序。只配置可信命令，在可信设备上使用。调度器应把 ID 当作数据，避免直接拼入命令或文件路径。不要在公开说明和错误消息中写路径、参数、内部异常或日志。

| 现象 | 优先检查 |
| --- | --- |
| 结果属于另一项请求 | 恢复生成结果时的原请求，核对 `runId`、`planId` 和 `requestId` |
| 前缀改变、工时不同或资源冲突 | 按分派序号复现历史，核对同刻先后、阶段顺序和资源集合 |
| `INVALID_REQUEST` | 请求格式有误或与当前基准不匹配。核对版本、方案、步序、时刻、原任务与开放备选 |
| `INFEASIBLE` | 调度器已确认改选不可行。请在调度方核对约束或更换备选任务 |
| `SOLVER_ERROR` | 生成基准或重排时发生异常，或返回的排程无效。请在调度方检查输入、运行状态与输出校验 |
| 本机未启用或 403 | 检查启动参数和页面端口，从 4174 实例打开 `#connect` |
| 400、413 或 415 | 检查单份 UTF-8 JSON、请求尺寸和 `Content-Type: application/json` |
| 429 或 504 | 等待当前请求完成，或改用文件方式处理长时间计算 |
| 502 | 检查解释器路径、退出码、响应尺寸、是否完整回传请求。确认标准输出中没有额外日志 |
