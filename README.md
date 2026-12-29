# ScheduleScope

**English** · [简体中文](README.zh-CN.md)

**[Try the live demo](https://fziruo.github.io/ScheduleScope/)** · [Astronomy](https://fziruo.github.io/ScheduleScope/#lab=astro/edf/38/TDE-16) · [GPU inference](https://fziruo.github.io/ScheduleScope/#lab=compute/edf/17/SEG-07) · [Download offline HTML](https://github.com/fziruo/ScheduleScope/releases/latest/download/ScheduleScope.html)

ScheduleScope is a browser-based scheduling visualization tool for comparing plans, changing one dispatch decision, and tracing its effects across tasks and resources.

**How can a survey produce less and score higher?** In a synthetic coastal survey, change the target at dispatch #2 (**SAND → EGRET**). EGRET needs just one of the two aircraft assigned to SAND, freeing the infrared aircraft to observe TIDE at minute 1. The scheduler keeps its earlier decisions and resumes the same policy.

The survey generates one fewer data product (27 → 26) and delivers one more on time (23 → 24). Only on-time deliveries earn points. The **score rises from 212 to 241**.

![Changing the survey target from SAND to EGRET and comparing the resulting schedules, scores and task outcomes](docs/dynamic-demo.gif)

[Reproduce the example](docs/dynamic.en.md) · [Baseline](examples/dynamic/baseline.json) · [Request](examples/dynamic/request.json) · [Result](examples/dynamic/result.json)

## Try it in your browser

The interface is in Simplified Chinese. Figures support English and Chinese.

1. Open the [live demo](https://fziruo.github.io/ScheduleScope/). For offline use, open the [standalone HTML file](https://github.com/fziruo/ScheduleScope/releases/latest/download/ScheduleScope.html) or the unpacked source directory’s `index.html` and choose **联动分析 → 动态重排**.
2. Keep **窗口先关闭** (earliest closing window) and dispatch #2. Click **运行改选** (run replay). The built-in scheduler runs in your browser.
3. Under **任务差异** (task differences), select EGRET and MARSH. EGRET gains an observation and MARSH loses one. Click a dot on the baseline timeline to try another decision.

For a local server, use Node.js 22 or later and run `npm start` from the project root. Open the [local demo](http://127.0.0.1:4173/#dynamic). Run `npm run build` to create a self-contained offline copy at `dist/ScheduleScope.html`. Both commands work without installing dependencies.

## Explore scheduling decisions

Open [astronomy](https://fziruo.github.io/ScheduleScope/#lab=astro/edf/38/TDE-16) or [GPU inference](https://fziruo.github.io/ScheduleScope/#lab=compute/edf/17/SEG-07). Pick a point in the solution space, inspect the eligible tasks at a dispatch, then click **改选** to compare downstream outcomes. The [walkthrough](docs/linked.md) shows how to check resource overlaps and delivery times.

The [scenario catalog](docs/scenarios.md) covers 35 scheduling problems, including eight runnable synthetic examples. Choose **方法库** to explore seven views. Most detailed guides are in Chinese.

| Question | Views |
| --- | --- |
| Why does a job wait when capacity is idle? | [Resource states and fragmentation heatmaps](docs/capacity.md) |
| Which task was selected? What determines completion time? | [Dispatch decisions and critical paths](docs/reasoning.md) |
| Where does a delay spread along a route? | [Time–distance diagrams](docs/spacetime.md) |
| Which plans offer different trade-offs? Who gains or loses? | [Solution space and task differences](docs/tradeoffs.md) |

<a id="接入自己的结果"></a>

## Bring your own scheduler

| What you have | How to connect |
| --- | --- |
| Completed schedules | Use **导入数据** to import [v1 JSON](examples/compute.json) or a [CSV timeline](examples/legacy.csv). Match tasks across plans by ID. See the [data model](README.zh-CN.md#接入自己的结果). |
| Fixed operation order and duration per task | Use [`schedulescope.replay/v1`](docs/adapter.md) with the [Node.js](adapters/node/demo.cjs) or [Python](adapters/python/demo.py) example. |
| Skipped, repeated or concurrent activities | Use [`schedulescope.dynamic/v1`](docs/dynamic.en.md) with stable task IDs. See the [survey adapter](adapters/dynamic/demo.cjs). |

Exchange JSON files to keep your algorithm, model and constraints in your own environment. Your scheduler accepts the requested change and returns a complete schedule. It checks domain constraints and supplies any domain-specific scores. ScheduleScope checks the exchange and compares the traces.

The browser processes imported files in memory. If you [enable a local adapter](docs/dynamic.en.md), clicking **本机重排** sends the replay request to that service. Run only trusted adapter commands. Review IDs, timestamps and scores before sharing files or figures.

## Export figures

Open **图表分析** for editable SVG, 300 or 600 dpi PNG, or browser printing to PDF. Choose **论文版** for single- or double-column layouts. Custom labels retain their original language.

Generate an English figure from a bundled schedule with Node.js.

```sh
node scripts/figure.cjs examples/gpu.json dist/gpu-column.svg --kind parallel --style paper --width 88.9 --language en --grayscale
```

[Example SVG](docs/gpu-parallel.svg) · [Figure options, JavaScript API and optional PDF tools](README.zh-CN.md#脚本接口)

## Development

Run `npm test` with Node.js 22 or later. Python 3.9+ is optional for the Python adapter and its tests.

[Release notes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Publishing](docs/publishing.md)

## License

[MIT](LICENSE) · Copyright (c) 2026 fziruo
