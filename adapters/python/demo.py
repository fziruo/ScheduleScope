"""Synthetic eight-order workshop. Python 3.9+, no external packages.

python demo.py baseline
python demo.py baseline baseline.json
python demo.py replay < request.json
python demo.py replay request.json result.json

Replace make_scene() and reschedule() with calls to your own local scheduler.
Keep runId tied to a fixed input, scheduler version and random seed.
"""
from scope_adapter import serve

RUN_ID = "line-01-v1"
POLICIES = {"fifo": "先就绪先加工", "edd": "交期优先"}
# Job, release, due, durations of cutting, milling and inspection (minutes).
ORDERS = (
    ("J01", 0, 26, (6, 11, 4)),
    ("J02", 0, 16, (3, 8, 5)),
    ("J03", 0, 21, (4, 5, 3)),
    ("J04", 2, 35, (3, 9, 6)),
    ("J05", 4, 27, (5, 7, 2)),
    ("J06", 5, 42, (2, 12, 4)),
    ("J07", 9, 34, (4, 6, 3)),
    ("J08", 12, 46, (3, 8, 5)),
)
ROUTE = (
    ("cut", "下料", ("SAW",)),
    ("mill", "铣削", ("CNC-1", "CNC-2")),
    ("check", "质检", ("QA",)),
)


def _schedule(policy, change=None):
    """Private, deterministic event simulation. One operation per dispatch."""
    due = {job: deadline for job, _, deadline, _ in ORDERS}
    ready = {job: arrival for job, arrival, _, _ in ORDERS}
    duration = {job: times for job, _, _, times in ORDERS}
    stage = {job: 0 for job in ready}
    free = {machine: 0 for _, _, pool in ROUTE for machine in pool}
    now, actions, choices = 0, [], []
    while ready:
        available = {}
        for job in ready:
            if ready[job] <= now:
                for machine in ROUTE[stage[job]][2]:
                    if free[machine] <= now:
                        available[job] = machine
                        break
        if not available:
            now = min(t for t in (*ready.values(), *free.values()) if t > now)
            continue

        rank = due if policy == "edd" else ready
        candidates = sorted(available, key=lambda job: (rank[job], ready[job], job))
        step = len(actions) + 1
        chosen = candidates[0]
        # Publish only contenders for the same machine. Other operations can
        # still start now, after this assignment in the dispatch sequence.
        others = [j for j in candidates[1:] if available[j] == available[chosen]]
        if others:
            choices.append(dict(step=step, alternatives=others,
                                note=f"候选工单均已就绪，可使用 {available[chosen]}。"))
        if change and step == change["step"]:
            if (change["original"] != chosen or change["at"] != now or
                    change["alternative"] not in others):
                raise ValueError("Invalid local override")
            chosen = change["alternative"]  # The next iteration uses the original rule.

        machine, k = available[chosen], stage[chosen]
        end = now + duration[chosen][k]
        actions.append(dict(task=chosen, kind=ROUTE[k][0], start=now, end=end,
                            resources=[machine]))
        free[machine], stage[chosen] = end, k+1
        if k+1 == len(ROUTE):
            del ready[chosen]
        else:
            ready[chosen] = end
    return actions, choices


def make_scene():
    """Return only public labels, timings, resources and approved alternatives."""
    plans = []
    for policy, name in POLICIES.items():
        activities, choices = _schedule(policy)
        plans.append(dict(id=policy, name=name, activities=activities, choices=choices))
    return dict(version=1, domain="generic", unit="min", title="精密加工车间 · 8 批工单",
                horizon=60,
                resources=[dict(id="SAW", name="下料锯"),
                           dict(id="CNC-1", name="铣床一"),
                           dict(id="CNC-2", name="铣床二"),
                           dict(id="QA", name="质检台")],
                types=[dict(id=kind, name=name) for kind, name, _ in ROUTE],
                tasks=[dict(id=job, name=f"工单 {job}", release=arrival, due=due)
                       for job, arrival, due, _ in ORDERS],
                plans=plans)


def reschedule(request):
    """Replace with your private solver call. Return the full dispatch sequence."""
    actions, _ = _schedule(request["planId"], request)
    return actions


if __name__ == "__main__":
    raise SystemExit(serve(RUN_ID, make_scene, reschedule))
