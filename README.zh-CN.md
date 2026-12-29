# ScheduleScope

[English](README.md) · **简体中文**

**[在线演示](https://fziruo.github.io/ScheduleScope/)** · [天文观测](https://fziruo.github.io/ScheduleScope/#lab=astro/edf/38/TDE-16) · [算力调度](https://fziruo.github.io/ScheduleScope/#lab=compute/edf/17/SEG-07) · [下载单文件离线版](https://github.com/fziruo/ScheduleScope/releases/latest/download/ScheduleScope.html)

ScheduleScope 是一个跨领域的调度可视化工具。选择一套方案，查看资源如何分配，再试着改选一个任务，比较哪些任务提前、推迟或不再执行。支持中文和英文图表、矢量图导出及离线使用。

**少生成一份产品，为什么得分反而提高了？** 在潮间带遥感示例中，第 2 次分派从双机采集 SAND 改为单机采集 EGRET。空出的红外航机在第 1 分钟就能采集 TIDE。按原规则重排后，生成的产品从 27 份降至 26 份，按时交付的产品从 23 份增至 24 份。只有按时交付的产品计分，总分从 **212 升至 241**。

![改选 SAND 为 EGRET，查看两套排程、各任务的交付变化和得分差异](docs/dynamic-demo.gif)

[复核基准](examples/dynamic/baseline.json) · [改选请求](examples/dynamic/request.json) · [重排结果](examples/dynamic/result.json) · [示例规则与接入说明](docs/dynamic.md)

## 快速体验

界面使用简体中文，图表可切换为中文或英文。直接打开本地文件时，可在地址末尾加上 `#dynamic` 直达动态重排页。

1. 打开[在线演示](https://fziruo.github.io/ScheduleScope/)，默认进入动态重排。也可以下载[单文件离线版](https://github.com/fziruo/ScheduleScope/releases/latest/download/ScheduleScope.html)，用浏览器打开后选择「联动分析 → 动态重排」。
2. 保留默认的「窗口先关闭」策略，点击「运行改选」。潮间带遥感示例将双机采集 SAND 改为单机采集 EGRET，更早的分派保持不变，后续按同一规则重新计算。
3. 查看得分从 212 到 241、按时数量从 23 到 24、产出从 27 到 26。点「任务差异」中的 MARSH 和 EGRET 分别查看未执行和新增的任务。点基准排程带圆点的活动，可试试其他改选。

内置规则与数据均为合成示例。页面支持本地文件交换和可选的本机程序调用，调度方可以保留源码和模型。自行构建离线版时运行 `npm run build`，然后打开 `dist/ScheduleScope.html`。

| 数据情况 | 入口 | 可以查看的内容 |
| --- | --- | --- |
| 已有一份或多份排程 | [导入数据](#接入自己的结果) | 时间线、资源状态、方案差异、图表导出 |
| 改选后工序顺序与工时固定 | [外部调度器](docs/adapter.md) | 固定分派前缀、对比同一工序、查看资源交集 |
| 改选后可能增删活动、并行执行或反复访问 | [动态重排](docs/dynamic.md) | 按任务编号对齐两份轨迹，比较执行、得分及交付 |

![调度可视化示例，展示 GPU 负载与并行度](docs/gpu-parallel.png)

## 接入外部调度器

进入「联动分析 → 外部调度器」，也可直接[打开接入示例](https://fziruo.github.io/ScheduleScope/#connect)。点「载入示例结果」可查看车间程序预先算出的排程。默认使用文件交换。调度方可在自己的环境里运行算法，也可以在可信设备上主动开启本机适配器。

[接入手册](docs/adapter.md) · [Python 示例](adapters/python/demo.py) · [Node.js 示例](adapters/node/demo.cjs) · [基准](examples/adapter/baseline.json) · [请求](examples/adapter/request.json) · [结果](examples/adapter/result.json)

普通排程可以直接展示。要改变一个选择、计算后续影响，调度器还需要能恢复基准、接受指定步骤的改选并返回完整排程。平台核对公开的活动、时间与资源，算法、模型、私有约束和评分规则由调度方自己保管。固定工序协议 `replay/v1` 要求任务、各自的阶段顺序和工时保持一致。公开的任务和时间记录也可能包含敏感信息，分享前请先脱敏。

## 联动分析

在离线版中点「联动分析」，或在线打开[天文观测](https://fziruo.github.io/ScheduleScope/#lab=astro/edf/38/TDE-16)和[算力调度](https://fziruo.github.io/ScheduleScope/#lab=compute/edf/17/SEG-07)。点选解空间中的方案，选一个排程块，再点候选任务旁的「改选」。可逐阶段核查交付变化及资源占用。原方案始终保留。

内置天文观测和算力调度使用可复现的合成负载。详见[单步改选说明](docs/linked.md)。运行 `node scripts/linked-samples.cjs --svg-only` 可生成两组排程数据和矢量图。

## 调度可视化方法库

打开「方法库」。左边按问题选图，右边先展示合成示例。「打开示例」进入可操作示例，「用当前数据分析」保留当前计划与参照。也可直接点「图表分析」第二排，虚线下划线表示当前数据还缺少记录。切换示例不会覆盖已导入的数据，点击「已导入」可切回。

| 方法 | 怎样读图 | 内置示例 |
| --- | --- | --- |
| [资源状态演化](docs/capacity.md) | 逐事件区分分配、交接、释放、冲突，选择任务看它什么时候再次运行 | [CPU 时间片](https://fziruo.github.io/ScheduleScope/#method=state) |
| [调度决策](docs/reasoning.md) | 从某次分派的候选、排序与选择记录，复核当时采用的规则 | [车间选工序](https://fziruo.github.io/ScheduleScope/#method=decision) |
| [资源碎片热图](docs/capacity.md) | 切换同组请求规模，区分总量不足、组内不足与可放置 | [超算节点组](https://fziruo.github.io/ScheduleScope/#method=fragment) |
| [依赖与关键路径](docs/reasoning.md) | 按给定的加工顺序和依赖追溯工期约束，零松弛工序可能有多条路径 | [作业车间](https://fziruo.github.io/ScheduleScope/#method=critical) |
| [时空演化](docs/spacetime.md) | 比较进出区间和沿途站点时差，选择单列车高亮 | [列车会让](https://fziruo.github.io/ScheduleScope/#method=spacetime) |
| [方案差异](docs/tradeoffs.md) | 切换完成时刻、首次开工与累计等待，按任务 ID 比较改善和损失 | [推理请求](https://fziruo.github.io/ScheduleScope/#method=difference) |
| [调度解空间](docs/tradeoffs.md) | 点击方案点或前沿列表，再点「比较任务差异」追踪得失 | [24 种工件次序](https://fziruo.github.io/ScheduleScope/#method=frontier) |

方法库图上方的场景菜单只列出具备所需数据的示例。调度决策还可查看[天文第 14 次分派](https://fziruo.github.io/ScheduleScope/#method=decision/astro)或[算力第 12 次分派](https://fziruo.github.io/ScheduleScope/#method=decision/compute)。外部调度器可以只提供候选优先级、可用性与选择结果，详见[评分日志](docs/reasoning.md)。

建议在流水车间示例里依次点「调度解空间」「方案差异」「依赖与关键路径」。以 ACBD 为参照，BDCA 平均时延减少 7.75 分钟，总工期增加 8 分钟。B、D 分别提前 31 和 26 分钟，A、C 分别推迟 24 和 2 分钟。最后切换加工顺序，对照决定完工时刻的工序链。

全部方法支持演示、论文版、中英文、灰度与单图导出。单文件版直接双击，无网络依赖。脚本接口使用相同的 kind 和 choice，方法参数见各说明。示例命令如下。

```sh
node scripts/figure.cjs examples/flow.json dist/front.svg --kind frontier --choice mean --style paper --language en
node scripts/figure.cjs examples/hpc.json dist/probe.svg --kind fragment --choice 2
node scripts/method-samples.cjs --svg-only
```

安装下文可选 PDF 依赖后，运行 `node scripts/method-samples.cjs` 同时生成 七页方法样张 `dist/methods/ScheduleScope-methods.pdf` 和英文单图 PDF。样张中的时长和任务数仅描述合成排程。决策、资源拓扑与路线需显式提供，只有活动时间线时不会自动填充。

## 场景库

在离线版点「场景库」，或在线[进入场景库](https://fziruo.github.io/ScheduleScope/#catalog)。可按领域、关键词、观察角度检索 [35 个场景及来源](docs/scenarios.md)。勾选「仅看可演示」可筛选 8 个可运行的合成例子。其余条目提供设计和数据接入建议。没有用公开项目的代码或私有实验数据生成这些例子。

建议先看 [GPU 多流](https://fziruo.github.io/ScheduleScope/#demo=gpu)。同样 9 批任务按相同路径执行，在固定的 90 ms 观察窗内，两个方案的平均资源利用率同为 33.3%。三流方案有 34 ms 同时占用至少两个资源，末次活动在第 42 ms 结束。这个模型假定双向拷贝和计算各有一个独占引擎，流内严格有序，忽略驱动及启动开销。图中没有 SM 或 warp 的实测数据。

[![单流和三流的同时忙碌资源数](docs/gpu-parallel.svg)](docs/gpu-parallel.svg)

也可直接查看 [CPU 时间片](https://fziruo.github.io/ScheduleScope/#demo=cpu)、[超算回填](https://fziruo.github.io/ScheduleScope/#demo=hpc)、[作业车间](https://fziruo.github.io/ScheduleScope/#demo=shop) 和 [列车会让](https://fziruo.github.io/ScheduleScope/#demo=rail)。场景库的「打开示例」默认定位到推荐图，切换到「调度总览」即可回放。

## 打开与体验

直接打开源码目录的 [index.html](index.html)，或在本地构建后双击 `dist/ScheduleScope.html`。

| 天文观测总览 | 算力调度对比 |
| --- | --- |
| [![天文观测的资源时间线与任务追踪](docs/overview.jpg)](docs/overview.jpg) | [![算力调度方案的交付时延与等待时间](docs/compare.jpg)](docs/compare.jpg) |

- **天文观测**　默认选中 GRB-11。打开「方案对比」，先看它如何从 09:17 逾期交付变为 08:58 按时交付。两个方案的观测都在 08:49 结束，处理前和下传前分别少等了 13 和 6 分钟。截止时间为 09:12。
- **算力调度**　切到「算力调度」后，在「方案对比」里点 VQA-16。推理前等待从 10 ms 增至 45 ms，后处理前等待从 3 ms 降至 0 ms，最终交付推迟 32 ms。可点「查看时间线」定位资源。
- **回放**　点击活动块追踪同一任务，点详情的执行阶段跳到起始时刻。通过标尺、进度条或资源利用率曲线定位时间。播放按钮和空格键控制回放。加减号缩放，拖动放大后的空白区域平移，点百分比复位。图例和资源筛选器只改变时间线的显示。
- **文件**　点「导入数据」或在导入窗口拖入文件。重新加载页面后恢复内置示例。右上角可导出完整场景 JSON、当前方案的任务汇总 CSV，或通过浏览器打印当前视图。CSV 汇总没有逐阶段时间，重新导入请用 JSON。

## 图表分析和单图导出

打开「图表分析」即可切换图形、选择任务与参照方案。点击右上角的放大图标进入演示，按 Esc 退出。也可以在总览的时间线、资源利用率曲线或方案对比的任务详情旁点下载图标。交互控件和鼠标提示不会进入导出的图。在线示例可直达 [天文交付余量](https://fziruo.github.io/ScheduleScope/#figures) 或 [算力等待队列](https://fziruo.github.io/ScheduleScope/#compute-figures)。

| 图形 | 适合回答的问题 | 使用范围 |
| --- | --- | --- |
| 交付余量 margin | 哪些任务由逾期转为按时，哪些相反？ | 横轴为参照方案，纵轴为当前方案。交付余量为截止减交付，零计按时。仅计两个方案都已交付且有截止时间的任务。点重叠时点击可轮换。 |
| 等待队列 queues | 等待集中在什么时候、哪个阶段前？ | 同一时刻等待的任务按下一阶段着色。上下两侧均为非负计数，面积对应累计等待时长。双方案取阶段顺序相同的串行任务，最多六类阶段。若两边的所有片段均为同一阶段，允许时间片数不同。 |
| 资源并行度 parallel | 同样的总工作量有多少在同时进行？ | 横轴为时间，纵轴为正在忙碌的不同资源数。同一资源重叠计一次，联合占用按资源个数计。时间占比以共同的观察窗为分母。它反映资源使用时序，不等同于任务数或硬件吞吐率。 |
| 余量轨迹 trajectory | 什么时候耗尽了剩余时间？ | 按实际记录回看，裕量等于截止时刻减当前时刻再减剩余执行时长。仅用于有截止时间的串行活动。未来耗时是事后已知量，不能直接当作在线预测。 |
| 资源利用率 load | 平均利用率相同时，各时段是否一样忙？ | 可指定一条资源或汇总全部资源。分段均值按占用并集计算。 |
| 调度时间线 timeline | 哪些资源有冲突，任务跨越了哪些资源？ | 保留总览缩放区间、资源与阶段筛选。橙色外框表示有重叠活动。 |
| 任务对比 task | 同一任务在哪个环节提前或延后？ | 用同一时间轴排列各方案，显示执行区间和已知的截止时刻。 |

等待按任务到达至第一阶段、前一阶段结束至下一阶段开始的空档计算。空档可能包含可见窗口、数据依赖等影响。仅凭当前执行日志无法认定资源拥塞或某条调度规则是唯一原因。图中的 n 是任务数，存在筛选时为纳入数 / 总数。所有内置示例均为合成轨迹，单次排程的数值不涉及重复采样或显著性检验。

**图形输出**　展示版可选 88 mm 单栏、180 mm 双栏和 240 mm 演示宽度。论文版使用 88.9 mm 或 182 mm。单栏会重新排版。坐标轴、内置阶段与策略支持中英文，导入的自定义名称沿用原值。论文版默认隐藏图内标题，便于单独配图注。勾选「灰度出图」后，导出的图也会转为灰度。

- **SVG**　矢量图含可编辑文本，指定物理宽高，字体按阅读端环境选择。导出文件可能含任务 ID 和提示文字，对外分享前请核对标识符。
- **PNG**　按所选图宽以 300 或 600 dpi 渲染，文件包含物理像素间距。超大时间线可改用 SVG。
- **PDF**　「打印 / 保存为 PDF」使用浏览器的单图打印功能。在支持的浏览器中选择保存为 PDF，检查缩放、边距和页眉页脚后保存。

### 论文图

在「图表分析」里选择「论文版」。在线示例可直达 [GPU 并行度](https://fziruo.github.io/ScheduleScope/#paper=gpu)、[天文交付余量](https://fziruo.github.io/ScheduleScope/#paper=astro) 和 [算力等待](https://fziruo.github.io/ScheduleScope/#paper=compute)。生成的离线样张 `dist/paper/index.html` 附两种语言的图注、排程和源数据，单独生成方式见下文。

- **并行度**　左图按执行区间精确计算同时忙碌的资源数。在两套方案都完整交付时，右图将完成时刻排序，给出逐任务完成时的累计数，末次完成后停止绘线。横向双箭头表示两个末次完成时刻的绝对差。只有轨迹或有任务未排程时仅展示占用。
- **交付余量**　虚线为两方案余量相等。三角方向表示按时状态转变，圆形和方形区分始终按时和始终逾期。第二图给出余量变化，等于当前方案减参照方案。状态改变的任务超过 10 个或没有时展示完整分类计数。
- **等待队列**　每行对应一个阶段，零线上下均按非负数读取。双栏右图给出各阶段等待总和。单栏将数值移到每行标题。时间线和任务图在色彩之外增加纹理，资源利用率、裕量轨迹用实线和虚线区别方案。

栏宽参考 [IEEE 期刊图形尺寸指南](https://journals.ieeeauthorcenter.ieee.org/create-your-ieee-journal-article/create-graphics-for-your-article/resolution-and-size/)。论文模式以成品宽度计算，正文与刻度最小字号 8 pt，数据线与参考线、标记和分组使用冗余编码，参考 [IEEE 会议图形指南](https://conferences.ieeeauthorcenter.ieee.org/write-your-paper/improve-your-graphics/)。这是本项目的排版预设。不同出版物规则有差异，例如 [Nature 的图形排版说明](https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/) 对主图文字有不同的建议。请按目标模板放置，排版软件再次缩放会改变最终字号。自行导入长名称、精细时间戳或高密度轨迹时，仍应检查最终版面中的裁切和重叠。

图中每条轨迹表示一次确定的合成排程。任务数不代表独立重复实验次数。报告随机实验时应另给运行次数、汇总方式和不确定性定义。当前导出器不会从两套方案自动构造误差线或显著性检验。

### 脚本接口

可以在实验结束后直接传入结果文件生成 SVG。命令行支持同一套图形，输出路径存在时会停止以保留原图。

```sh
node scripts/figure.cjs examples/astro.json dist/obs.svg --kind margin --plan edf --reference fifo --focus GRB-11 --width 180 --language en --no-title
node scripts/figure.cjs examples/compute.json dist/queue.svg --kind queues --width 88 --language zh
node scripts/figure.cjs examples/gpu.json dist/engines.svg --kind parallel --width 180 --language zh
node scripts/figure.cjs examples/gpu.json dist/gpu-column.svg --kind parallel --style paper --width 88.9 --language en --grayscale
```

Node.js 接口接收完整场景对象。浏览器中同一函数名为 Scope.makeFigure。返回 svg 字符串、视图宽高 width 和 height、物理宽高 widthMm 和 heightMm 及绘图用数据 info。

```js
const {makeFigure} = require('./src/figures.js')
const data = require('./examples/compute.json')
const fig = makeFigure(data, {
  kind: 'trajectory', focus: 'VQA-16', plan: 'edf', reference: 'fifo',
  widthMm: 180, language: 'en', showTitle: false
})
require('node:fs').writeFileSync('request.svg', fig.svg, {flag: 'wx'})
```

图形参数还包括 load 的 resource，以及 timeline 的 range、hiddenResources、hiddenTypes。range 采用场景的相对时间，传入起止时刻数组。默认取最后一套方案和第一套不同的参照方案。reference 为 null 时只画当前方案。

论文样式的 API 参数为 style 取 paper、widthMm 取 88.9 或 182、grayscale 取 true 或 false。返回的 info.minFontPt 按物理宽度换算。可用以下命令在 dist/paper 生成中英文对照、SVG 及示例数据。运行会更新生成文件，编辑过的版本请另存。

```sh
node scripts/paper-samples.cjs --svg-only
```

**嵌字 PDF 可选工具**　网页保留浏览器打印流程。若需可复现的嵌入字体的 PDF，可在本机安装以下可选依赖，再执行导出。安装位置与网页分离。脚本读取本地字体，Windows 默认使用 Arial 和微软雅黑。其他环境可用 SCOPE_FONT 和 SCOPE_BOLD 指定有权嵌入且覆盖图中字符的常规、粗体 TTF 文件。输出前请确认所用字体的许可，生成后核对字形和页面尺寸。

```sh
npm install --prefix ./dist/pdf-tools --ignore-scripts pdfkit@0.17.2 svg-to-pdfkit@0.1.8
node scripts/figure.cjs examples/gpu.json dist/gpu-paper.pdf --kind parallel --style paper --language en
node scripts/paper-samples.cjs
```

## 天文观测与算力调度示例

天文和算力各有两套策略，每个场景中的策略使用完全相同的合成任务、资源约束和阶段时长。每个整数时间点检查已就绪的活动，能一次获得所需资源的活动可开始执行，运行期间不抢占。先到先服务按当前阶段就绪时刻排序，最早截止优先先按任务截止时间排序。无法分配时继续检查其他候选。其他场景的规则见[场景清单](docs/scenarios.md)。

| 场景 | 先到先服务 | 最早截止优先 |
| --- | --- | --- |
| 天文观测，22 个任务 | 按时 16 项，科学价值 1,013 分 | 按时 18 项，科学价值 1,230 分 |
| 算力调度，24 个请求 | 按时 21 项，均值 112.1 ms，P95 为 131 ms | 按时 23 项，均值 105.9 ms，P95 为 149 ms |

天文示例用 6 颗卫星和 2 个地面站展示单星或双星同步观测、星上处理和下传，下传同时占用一颗卫星和一个站。没有引入真实轨道、可见窗口、姿态动力学或天体目录。算力示例用两条上行链路、4 个 GPU 和两条回传链路，后处理允许换 GPU，迁移成本按零处理。示例数值仅用于检查可视化行为，不能外推策略优劣。

## 接入自己的结果

可直接导入 [场景清单](docs/scenarios.md) 中的示例 JSON 和 [legacy.csv](examples/legacy.csv)。每次导入一个 UTF-8 文件，最大 10 MB。比较两套结果时，把它们放到同一个 JSON 的 plans 数组，用相同的任务 ID 对齐。

```json
{
  "version": 1,
  "domain": "generic",
  "title": "流水线演示",
  "unit": "s",
  "horizon": 12,
  "resources": [{"id": "A"}, {"id": "B"}],
  "types": [{"id": "run", "name": "计算"}, {"id": "out", "name": "交付"}],
  "tasks": [{"id": "T1", "name": "样例", "release": 1, "due": 9}],
  "plans": [
    {"id": "base", "name": "方案 A", "activities": [
      {"task": "T1", "kind": "run", "start": 1, "end": 6, "resources": ["A"]},
      {"task": "T1", "kind": "out", "start": 8, "end": 10, "resources": ["A", "B"]}
    ]},
    {"id": "new", "name": "方案 B", "activities": [
      {"task": "T1", "kind": "run", "start": 1, "end": 6, "resources": ["A"]},
      {"task": "T1", "kind": "out", "start": 6, "end": 8, "resources": ["A", "B"]}
    ]}
  ]
}
```

- **时间**　unit 支持 min、s、ms。所有时间都是相对起点的非负数，支持小数。仅 min 可设置 origin，例如 480 表示从 08:00 开始显示。horizon 是总时长。release 默认为 0，due 可省略。
- **身份与容量**　资源、阶段类型、任务和方案的 ID 分别唯一。每条活动须引用已定义的任务、阶段类型及至少一个资源。多个资源同时占用时，在同一条活动列出所有资源。每个资源按独占容量计算，可并行的通道请拆成不同资源。
- **方案**　默认查看最后一套方案，第一套为参照。上限为 200 个资源、24 类活动、5,000 个任务、64 套方案。任务数与方案数之积不超过 80,000，活动合计不超过 128,000。每套方案 1 至 16,000 条活动，资源引用最多 24,000 次。上述是输入校验上限，较大数据集的交互速度取决于浏览器和设备。
- **完成约定**　每个任务最后一条活动结束即交付。完全没有排程的任务计为未排程。若输出只有部分阶段，不能据此判定交付，请改为导入执行记录或设置 traceOnly 为 true。该模式适合只查看轨迹和利用率。
- **旧时间线**　支持 satellite、task、kind、start_min、end_min 等 CSV 列，也支持用 resource 代替 satellite，用 duration_min 代替 end_min。兼容按 satellites 分组、含 sat_id、activities 和 cpu_activities 的旧式 JSON，CPU 独立成行。时间单位按分钟读取，IDLE 和 WAIT 仅保留时间和资源范围。旧轨迹缺少完整到达和截止信息，仅展示记录。
- **数据去向**　文件在页面内存中解析。浏览器仅保存配色偏好。通过本机服务访问接入页面时，页面会检查服务支持的协议。点击「本机重排」才会向同源服务提交改选请求。请在分享时核对导出的数据和图表。

## 指标口径

- 按时交付率的分母为有截止时间的所有任务，包括未排程任务。结束时刻等于截止时刻也算按时。天文域全部任务都提供 value 和 due 时显示按时交付的价值之和。
- 时延为交付时刻减到达时刻。平均值和 P95 只使用已交付任务，P95 取升序第 ⌈0.95 n⌉ 项。等待为到达到交付间没有任何阶段运行的时间。并行区间取并集，只有两边阶段顺序相同且都为串行时才逐阶段比较等待。
- 时间区间左闭右开。利用率为每个资源占用时长之和除以资源数与总时长的乘积。活动重叠会分行标记冲突，同一资源同一时刻只计一次。指标按输入排程计算，有冲突时不代表方案可执行。
- 回放占用数随红线更新，顶部卡片、任务状态与详情始终表示全程。资源曲线用等长时间段内的平均占用率，虚线表示参照方案。

## 本地开发

使用 Node.js 22 或以上版本。网页构建和 SVG 导出无需安装依赖。

```sh
npm run build
npm test
npm start
```

构建生成单文件版、8 个普通示例 JSON、一套动态交换样例、场景清单和 GPU 对比 SVG。启动命令仅监听本机 [127.0.0.1:4173](http://127.0.0.1:4173/)，可通过 PORT 覆盖端口。也可直接运行 node scripts/build.cjs 和 node --test。

| 文件 | 职责 |
| --- | --- |
| [src/engine.js](src/engine.js) | 数据校验、任务阶段、冲突、指标和负载 |
| [src/examples.js](src/examples.js) | 生成 8 组可复现的合成示例，流水车间 24 套排程，其他示例各 2 套 |
| [src/catalog.js](src/catalog.js) 和 [src/library.js](src/library.js) | 场景与来源、分类检索及图形预览 |
| [src/legacy.js](src/legacy.js) | 原时间线格式转换和 CSV 汇总 |
| [src/board.js](src/board.js) | 时间轴、回放、任务详情和资源曲线 |
| [src/panels.js](src/panels.js) | 指标、交付对比和任务列表 |
| [src/app.js](src/app.js) | 场景切换、文件读写与交互状态 |
| [src/figures.js](src/figures.js) | 7 种基础图和 7 种分析方法的共同绘图入口 |
| [src/gallery.js](src/gallery.js) | 图表选择、演示、交互和单图打印 |
| [src/paper.js](src/paper.js) | 论文组合图、物理尺寸下的排版和灰度渲染 |
| [scripts/pdf.cjs](scripts/pdf.cjs) 和 [scripts/paper-samples.cjs](scripts/paper-samples.cjs) | 可选 PDF 输出及图注样张 |
| [src/raster.js](src/raster.js) | PNG 输出及物理分辨率元数据 |
| [scripts/figure.cjs](scripts/figure.cjs) | 命令行出图 |

## 来源与范围

项目自行实现绘图、排程比较和交互逻辑。示例为独立构造的合成数据。场景背景和参考资料列在[场景清单](docs/scenarios.md)中。可选 PDF 工具和本机字体需另行安装。

[版本说明](CHANGELOG.md) · [参与开发](CONTRIBUTING.md) · [部署与发布](docs/publishing.md) · [动态重排英文指南](docs/dynamic.en.md)

## 许可证

[MIT](LICENSE) · Copyright (c) 2026 fziruo
