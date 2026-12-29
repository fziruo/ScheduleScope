# Dynamic replay

[中文指南](dynamic.md)

Change one dispatch and compare the two schedules by task ID. A task can run several times, run in parallel with another task, or disappear from the timeline entirely. Your scheduler decides which alternatives are feasible and computes what happens next. ScheduleScope needs only the traces, available choices and task summaries you choose to share.

## Try one change offline

1. Open [index.html](../index.html#dynamic) from a local copy of the project, or open the built `dist/ScheduleScope.html`. Go to **联动分析** (Linked analysis) → **动态重排** (Dynamic replay).
2. Keep **窗口先关闭** (Earliest closing window), decision **#2** at minute 0. Under **改选目标** (Alternative), keep **EGRET** in place of **SAND**.
3. Click **运行改选** (Run replay). The built-in [survey scheduler](../adapters/dynamic/demo.cjs) runs in your browser.
4. Find **TIDE** on the infrared aircraft's row. Then use **任务差异** (Task differences) to switch between **得分** (Score), **按时数量** (On-time products) and **产出数量** (Products). Select a task to compare its activity records.

In this synthetic 88-minute survey, three aircraft observe 20 targets. Each aircraft has its own processor. All three share one receiving station. Each participating aircraft produces one product per visit. Only products delivered on time earn points.

The radar aircraft keeps its assignment to **CLIFF**. Switching from a joint visible and infrared observation of **SAND** to a visible-only observation of **EGRET** frees the infrared aircraft to start **TIDE** at minute 1. The same dispatch policy handles the remaining decisions.

| Metric | Baseline | After replay |
| --- | ---: | ---: |
| Score | 212 | 241 |
| On-time products | 23 | 24 |
| Products generated | 27 | 26 |
| Visits | 22 | 23 |
| Resource-minutes | 328 | 316 |

The replay generates one fewer product and delivers one more on time. The scheduler supplies scores and counts. ScheduleScope sums each activity's duration multiplied by the number of occupied resources. A four-minute observation using two aircraft costs eight resource-minutes.

Click a dot on the timeline to try another decision, or select **单次价值优先** (Highest value per visit) to explore a different policy. The differences describe these two runs. Establishing why a particular downstream task moved may require evidence from your scheduler.

## Reopen a saved comparison

Use the three files in [examples/dynamic](../examples/dynamic/) in this order.

| Step | Control | File |
| --- | --- | --- |
| 1 | **导入动态基准** (Import dynamic baseline) | [baseline.json](../examples/dynamic/baseline.json) |
| 2 | Expand **接入自己的调度器** (Connect your scheduler) and click **恢复请求** (Restore request) | [request.json](../examples/dynamic/request.json) |
| 3 | **导入结果** (Import result) | [result.json](../examples/dynamic/result.json) |

Keep each result with its original request. Selecting the same alternative again can generate a new `requestId`. Restore the saved request if the result belongs to a previous session. Click **恢复示例** (Restore demo) to return to the built-in scheduler.

The built-in survey uses `runId: wetlands-v2`. Every reservation has an event number. At minute 0, CLIFF is already committed at event 1. Only event 2 offers a choice at that minute. Keep the original three files together for older runs, or start from the current baseline to try another dispatch.

## Run an external scheduler

The demo commands use Node.js 22 or later, with no package installation. Run them from the project root. Your own adapter can use any language.

### Exchange JSON files

Generate a baseline in Bash or Windows Command Prompt.

```sh
node adapters/dynamic/demo.cjs baseline > survey.json
```

Import `survey.json` with **导入动态基准**, choose an alternative, then click **导出请求** (Export request). Save the download as `my-request.json` in the project root. Run the scheduler and import `my-result.json` with **导入结果**.

```sh
node adapters/dynamic/demo.cjs replay < my-request.json > my-result.json
```

### Run a local command on demand

```sh
node scripts/serve.cjs --dynamic node adapters/dynamic/demo.cjs replay
```

Open [the local replay page](http://127.0.0.1:4173/#dynamic) and click **本机重排** (Run local scheduler). This button appears when the page detects a compatible local service. **运行改选** still runs the built-in demo. Stop the service with Ctrl+C.

To connect your own program, replace everything after `--dynamic` with a trusted executable and its arguments. Import the matching baseline from that program. Each click sends the current request to the same-origin `/api/replay` endpoint. The service runs the configured command under your account. Read one UTF-8 JSON request from standard input through EOF, write one JSON result to standard output and exit with code 0. Keep logs separate. On failure, exit with a nonzero code.

The service listens on `127.0.0.1` and accepts one replay at a time. The default adapter timeout is 30 seconds. Requests are limited to 16 KiB and output to 10 MiB. Browser file imports allow 10 MiB per file. For longer runs, use the file workflow.

## Implement the adapter

The [validator](../src/dynamic.js) uses `schedulescope.dynamic/v1` for all three documents. A private scheduler can keep its input data, policy code, checkpoints and logs on its own machine. Review the exported identifiers, labels, actions and metrics before sharing files.

1. **Export a baseline.** Assign a new `runId` when the inputs or scheduling logic change. Include each task in every plan's `alerts`, even if it has no activity. Expose feasible alternatives in `choices`. A read-only plan has `choices: []`.
2. **Resolve the request.** Look up the original run, plan and option. Verify all request fields against that baseline. Recover the resource team and action from the stored choice. The request carries only the identifiers and decision details shown in [request.json](../examples/dynamic/request.json).
3. **Replay one decision.** Restore the state immediately before the selected event, including earlier reservations. Apply the specified alternative once. Resume scheduling, enforce domain constraints and recompute all task summaries. For stochastic policies, keep the state needed to reproduce the original decisions.
4. **Return the full plan.** Echo the complete request unchanged. Keep the original plan ID and task IDs, give the replacement activity the selected `event`, and return `choices: []`. The viewer checks the result against the pending request before showing the comparison.

### Field reference

Use exactly the fields below. Only the activity's `event` is optional. Times and scores are finite numbers between 0 and 10¹⁰ inclusive. Counts are integers in the same range. IDs, names and titles are 1–150 Unicode characters with no surrounding whitespace, control characters or unpaired surrogates.

| Object | Fields and rules |
| --- | --- |
| Baseline | `protocol`, `type: "baseline"`, `runId`, `title`, `unit` (`min`, `s` or `ms`), positive `horizon`, `resources`, `types`, `plans`. Each list has unique IDs. |
| Resource and activity type | A resource has `id`, `name`, `group` (`device`, `cpu` or `ground`). A type has `id`, `name`. |
| Plan | `id`, `name`, `activities`, `alerts`, `choices`. |
| Task summary in `alerts` | Task `id`, `score`, `onTime`, `products`, `visits`, `first`, `last`. Require `onTime ≤ products`. First and last delivery times include late deliveries and satisfy `first ≤ last` within the horizon. Set both to `null` if nothing was delivered. |
| Activity | `task` references a task ID, `kind` a type ID. List distinct resource IDs in nonempty `resources`. Sort by `start`. Intervals `[start, end)` have positive duration, fit inside the horizon and cannot overlap on the same resource. An optional `event` is a unique positive integer within the plan. |
| Choice | `option` is a positive integer unique within the plan. `event` references a baseline activity. All choices for that event share decision time `at`. `original` and `alternative` are distinct task IDs. `sat` is a resource ID shared by `old` and `new`. |
| Actions in `old` and `new` | Each has `start` at or after `at`, `kind` and `team` (resource IDs). Match `old` to the original activity and `new` to the replacement at the same event. |
| Request | `protocol`, `type: "request"`, `runId`, `planId`, unique `requestId`, plus `event`, `at`, `original`, `alternative`, `option` copied from the choice. |
| Result | `protocol`, `type: "result"`, `request`, `plan`. |

**Order matters at equal timestamps.** The validator freezes activities with `start < at` or a smaller `event` number. It compares task, type, start, end, event and resource set. Tag earlier commitments with ordered event numbers even if they start at the same instant as the change or later. Your scheduler remains responsible for preserving all earlier commitments and checking feasibility, deadlines and scores.

One baseline supports 1–200 resources, 1–24 activity types, 1–64 plans and 1–5,000 tasks, with at most 80,000 task–plan pairs. Each plan supports 1–16,000 activities, up to 24,000 resource references across activities and up to 80,000 choices.

### Check a round trip in Node.js

Start `node` in the project root and paste the following example. Replace `demo.baseline()` and `demo.replay(...)` with your own exports when testing an adapter.

```js
const demo = require('./adapters/dynamic/demo.cjs')
const model = require('./src/dynamic').open(demo.baseline())
const request = model.request('window', 1, 'tidal-example-01')
const result = demo.replay(model.verify(request))
const plan = model.accept(request, result)
console.log(plan.alerts.reduce((sum, task) => sum + task.score, 0)) // 241
```
