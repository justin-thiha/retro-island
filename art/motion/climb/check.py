"""Compares build.py's climb() with poses sampled from climb.js. Run by check.mjs, inside Blender."""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "house-head"))
import build  # noqa: E402
from mathutils import Euler  # noqa: E402

TOLERANCE = 2e-6  # mathutils stores vectors and matrices as 32-bit floats

with open(sys.argv[sys.argv.index("--") + 1]) as f:
    given = json.load(f)
with open(build.SPEC_PATH) as f:
    spec = json.load(f)

worst, count = 0.0, 0
for case in given["samples"]:
    sample, seconds = build.climb(given["values"], spec["base"]["body"], case["move"], tuple(case.get("dir", (0, 1))),
                            case.get("tired", 0), case.get("ladder", False), case.get("from", "walk"))
    assert abs(seconds - case["seconds"]) < 1e-9, f"{case['move']} lasts {seconds} s, climb.js {case['seconds']}"
    for js in case["poses"]:
        P = sample(js["t"])
        pairs = [(getattr(P, k), js[k]) for k in build.CLIMB_BODY]
        for i, a in enumerate(js["arms"]):
            pairs += [(P.armX[i], a["x"]), (P.armZ[i], a["z"]), (P.armSize[i], a["size"]), *zip(P.armAt[i], a["at"])]
        for i, a in enumerate(js["legs"]):
            pairs += [(P.legX[i], a["x"]), (P.legZ[i], a["z"]), *zip(P.legAt[i], a["at"])]
        assert P.travel.keys() == js["root"].keys(), f"{case['move']}: travel keys"
        pairs += [(P.travel[k], js["root"][k]) for k in P.travel]
        gap = max(abs(a - b) for a, b in pairs)
        assert gap < TOLERANCE, f"{case['move']} at {js['t']:.3f} s is {gap} off climb.js"
        worst, count = max(worst, gap), count + 1
        bones = build.pose_to_bones(P, spec)
        want = {"hips": ((js["px"], js["py"], js["pz"]), None, None)}
        for i, side in enumerate("RL"):
            arm, leg = js["arms"][i], js["legs"][i]
            want[f"arm.{side}"] = (arm["at"], (arm["x"], 0, arm["z"]), (arm["size"],) * 3)
            want[f"leg.{side}"] = (leg["at"], (leg["x"], 0, leg["z"]), (1, 1, 1))
        for bone, (at, turn, size) in want.items():
            loc, quat, scale = bones[bone]
            assert max(abs(a - b) for a, b in zip(loc, at)) < TOLERANCE, f"{bone} location"
            assert turn is None or abs(quat.dot(Euler(turn, "ZYX").to_quaternion())) > 1 - 1e-6, f"{bone} rotation"
            assert size is None or max(abs(a - b) for a, b in zip(scale, size)) < TOLERANCE, f"{bone} scale"

joints = {name: at for name, _, at in build.bones(spec)}
for bone, at in (("arm.L", build.CLIMB_SHOULDER), ("leg.L", build.CLIMB_HIP)):
    assert max(abs(a - b) for a, b in zip(joints[bone], at)) < 1e-9, f"{bone} joint is {joints[bone]}, climb() uses {at}"
print(f"climb() matches climb.js on {count} poses, worst gap {worst:.1e}")
