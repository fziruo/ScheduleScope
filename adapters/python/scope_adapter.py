"""ScheduleScope v1. Run in the scheduler's Python environment, without dependencies.

Pass two local callbacks to serve(): make_scene() returns a baseline scene, and
reschedule(request) returns a complete list of activities in dispatch order.
The callbacks own all policy, state, seeds and eligibility checks.
"""
import json
import math
import sys
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path

PROTOCOL = "schedulescope.replay/v1"
_REQUEST = {"protocol", "type", "runId", "planId", "step", "at", "original",
            "alternative", "requestId"}
_MAX_REQUEST = 65536
_MESSAGES = {
    "INVALID_REQUEST": "请核对请求格式、基准版本、分派步骤和备选任务。",
    "INFEASIBLE": "调度器确认此改选不可行。",
    "SOLVER_ERROR": "调度器执行出错或返回的排程未通过校验，请在调度方检查。",
}


class Infeasible(Exception):
    """Raise in reschedule() only when the scheduler confirms infeasibility."""


def _check(condition):
    if not condition:
        raise ValueError("Invalid replay data")


def _text(value, limit=150):
    _check(type(value) is str and 0 < len(value) <= limit and value.strip() == value)
    _check(value[0] != "\ufeff" and value[-1] != "\ufeff")
    _check(all(ord(c) >= 32 and not 127 <= ord(c) <= 159
               and not 0xd800 <= ord(c) <= 0xdfff for c in value))
    return value


def _number(value):
    _check(type(value) in (int, float) and 0 <= value <= 1e10 and math.isfinite(value))
    return value


def _sequence(values):
    _check(type(values) in (list, tuple))
    return values


def _ids(values):
    ids = [_text(x) for x in _sequence(values)]
    _check(ids and len(ids) == len(set(ids)))
    return ids


def _rows(rows, fields=()):
    result = []
    for row in _sequence(rows):
        item = {"id": _text(row["id"]), "name": _text(row.get("name", row["id"]))}
        for key in fields:
            if row.get(key) is not None:
                item[key] = _text(row[key]) if key == "icon" else _number(row[key])
        result.append(item)
    _ids([item["id"] for item in result])
    return result


def _activities(rows, scene):
    # Project explicitly: a solver may attach scores or other private state.
    ready = {task["id"]: task.get("release", 0) for task in scene["tasks"]}
    free = {res["id"]: 0 for res in scene["resources"]}
    kinds = {kind["id"] for kind in scene["types"]}
    last, result = 0, []
    for row in _sequence(rows):
        task, kind = _text(row["task"]), _text(row["kind"])
        start, end = _number(row["start"]), _number(row["end"])
        resources = _ids(row["resources"])
        _check(last <= start < end and kind in kinds and ready[task] <= start)
        for res in resources:
            _check(free[res] <= start)
            free[res] = end
        ready[task], last = end, start
        result.append(dict(task=task, kind=kind, start=start, end=end, resources=resources))
    _check(result and {a["task"] for a in result} == set(ready))
    return result


def baseline(run_id, scene):
    """Construct a public envelope from a local scene without copying extra keys."""
    data = dict(version=1, domain=_text(scene.get("domain", "generic")), unit=_text(scene["unit"]),
                title=_text(scene["title"]), horizon=_number(scene["horizon"]),
                resources=_rows(scene["resources"], ("icon",)),
                types=_rows(scene["types"]),
                tasks=_rows(scene["tasks"], ("release", "due", "value")), plans=[])
    _check(data["domain"] in ("generic", "astro", "compute"))
    _check(data["unit"] in ("min", "s", "ms"))
    if "origin" in scene:
        _check(data["unit"] == "min")
        data["origin"] = _number(scene["origin"])
    tasks = {t["id"] for t in data["tasks"]}
    for plan in _sequence(scene["plans"]):
        actions = _activities(plan["activities"], data)
        _check(all(a["end"] <= data["horizon"] for a in actions))
        choices, seen = [], set()
        for choice in _sequence(plan["choices"]):
            step = choice["step"]
            _check(type(step) is int and 1 <= step <= len(actions) and step not in seen)
            seen.add(step)
            alternatives = _ids(choice["alternatives"])
            _check(set(alternatives) <= tasks and actions[step-1]["task"] not in alternatives)
            row = dict(step=step, alternatives=alternatives)
            if choice.get("note"):
                row["note"] = _text(choice["note"], 300)
            choices.append(row)
        data["plans"].append(dict(id=_text(plan["id"]), name=_text(plan.get("name", plan["id"])),
                                  activities=actions, choices=choices))
    _ids([p["id"] for p in data["plans"]])
    return dict(protocol=PROTOCOL, type="baseline", runId=_text(run_id), scene=data)


def _request(request):
    _check(type(request) is dict and set(request) == _REQUEST)
    _check(request["protocol"] == PROTOCOL and request["type"] == "request")
    _check(type(request["step"]) is int and request["step"] > 0)
    _number(request["at"])
    for key in ("runId", "planId", "requestId", "original", "alternative"):
        _text(request[key])
    return request.copy()


def _error(request, code):
    return dict(protocol=PROTOCOL, type="error", request=request, code=code,
                message=_MESSAGES[code])


def _work(actions):
    work = {}
    for a in actions:
        work.setdefault(a["task"], []).append((a["kind"], a["end"] - a["start"]))
    return work


def replay(public_baseline, request, reschedule):
    """Call the private scheduler once. Return only a checked result or public error."""
    try:
        safe = _request(request)
    except ValueError:
        return _error({}, "INVALID_REQUEST")
    try:
        scene = public_baseline["scene"]
        plan = next((p for p in scene["plans"] if p["id"] == safe["planId"]), None)
        if safe["runId"] != public_baseline["runId"] or plan is None:
            return _error(safe, "INVALID_REQUEST")
        before, i = plan["activities"], safe["step"] - 1
        if (i >= len(before) or before[i]["start"] != safe["at"]
                or before[i]["task"] != safe["original"]
                or not any(c["step"] == i+1 and safe["alternative"] in c["alternatives"]
                           for c in plan["choices"])):
            return _error(safe, "INVALID_REQUEST")
        with redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            try:
                rows = reschedule(safe.copy())
            except Infeasible:
                return _error(safe, "INFEASIBLE")
            after = _activities(rows, scene)
        # Slice by dispatch ordinal, not time: siblings at the same timestamp count.
        _check(after[:i] == before[:i] and after[i]["start"] == safe["at"])
        _check(after[i]["task"] == safe["alternative"])
        expected, actual = _work(before), _work(after)
        for task, ops in expected.items():
            _check(len(ops) == len(actual[task]))
            for (kind, length), (other, duration) in zip(ops, actual[task]):
                _check(kind == other and math.isclose(length, duration, rel_tol=0, abs_tol=1e-9))
        return dict(protocol=PROTOCOL, type="result", request=safe, activities=after)
    except Exception:
        return _error(safe, "SOLVER_ERROR")


def _unique_fields(pairs):
    obj = dict(pairs)
    _check(len(obj) == len(pairs))
    return obj


def _process(run_id, make_scene, reschedule, args):
    request = {}
    if args[0] == "replay":
        try:
            if len(args) == 1:
                raw = sys.stdin.buffer.read(_MAX_REQUEST + 1)
            else:
                with Path(args[1]).open("rb") as source:
                    raw = source.read(_MAX_REQUEST + 1)
            _check(len(raw) <= _MAX_REQUEST)
            request = _request(json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique_fields))
        except (ValueError, RecursionError):
            return _error({}, "INVALID_REQUEST")
        except Exception:
            return _error({}, "SOLVER_ERROR")
        if request["runId"] != run_id:
            return _error(request, "INVALID_REQUEST")
    try:
        with redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            public = baseline(run_id, make_scene())
        return replay(public, request, reschedule) if request else public
    except Exception:
        return _error(request, "SOLVER_ERROR")


def serve(run_id, make_scene, reschedule, argv=None):
    """One invocation, one JSON envelope. Returns a process exit code."""
    args = sys.argv[1:] if argv is None else argv
    if not args or (args[0], len(args)) not in {
            ("baseline", 1), ("baseline", 2), ("replay", 1), ("replay", 3)}:
        print("Usage: baseline [output.json] | replay [request.json result.json]", file=sys.stderr)
        return 2
    response = _process(run_id, make_scene, reschedule, args)
    try:
        body = (json.dumps(response, ensure_ascii=False, allow_nan=False,
                           separators=(",", ":")) + "\n").encode("utf-8")
        if len(args) == 1:
            sys.stdout.buffer.write(body)
        else:
            Path(args[-1]).write_bytes(body)
    except (OSError, ValueError):
        print("Could not write replay JSON.", file=sys.stderr)
        return 1
    return 0
