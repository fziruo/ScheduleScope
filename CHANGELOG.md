# Release notes

## 0.8.0 · 2026-12-29

Open the [live demo](https://fziruo.github.io/ScheduleScope/) or [download the offline app](https://github.com/fziruo/ScheduleScope/releases/download/v0.8.0/ScheduleScope.html). The [walkthrough](docs/dynamic.en.md) reproduces the example from the [README](README.md).

### Explore

- Pick a plan, inspect a dispatch and compare downstream schedules in the astronomy and GPU inference labs.
- Explore resource states, fragmentation, dispatch choices, critical paths, time–distance diagrams, task differences and multi-objective trade-offs. The [catalog](docs/scenarios.md) describes 35 scenarios with eight runnable examples.
- Change one decision in the synthetic coastal survey. Reassigning SAND to EGRET increases the score from 212 to 241. The task view shows that EGRET gains 22 points and MARSH loses 18. The other tasks account for the rest of the change.

### Integrate and share

- Import schedules from JSON or CSV. Exchange requests and results through files or an explicitly enabled local command. The [fixed-operation](docs/adapter.md) and [dynamic](docs/dynamic.en.md) adapters have separate versioned contracts.
- Export editable SVG, print to PDF or generate PNG. Single- and double-column presets support English, Chinese and grayscale.
- Build one offline HTML file with the [MIT notice](LICENSE) included. The [Pages workflow](docs/publishing.md) stages a copy that opens directly in dynamic replay.

### Replay compatibility

The survey example now numbers every commitment, including processing and receipt. A replay that changes an earlier assignment in the same minute fails validation. The sample run ID is now `wetlands-v2`. Use its [baseline, request and result](examples/dynamic/) together. Saved `wetlands-v1` comparisons can still be opened with their original three files. The `schedulescope.dynamic/v1` protocol is unchanged.

### Scope

The interface is in Simplified Chinese. The included schedules and policies are synthetic. Scores and feasible alternatives come from the scheduler. A difference between traces identifies what changed. Attributing a delay to one decision may require additional scheduler records.
