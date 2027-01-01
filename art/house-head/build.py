"""Build the house-head character GLB from spec.json.

    blender -b -P art/house-head/build.py                 build, export, re-import and assert
    blender -b -P art/house-head/build.py -- --preview    also render art/house-head/preview/

Geometry ports three.js r169 (the version lab.html loads) so triangle counts match the lab.
Lab coordinates are three.js: +Y up, the character faces +Z, its left is +X.
"""

import hashlib
import json
import math
import os
import struct
import sys
import traceback
from dataclasses import dataclass, field, replace

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SPEC_PATH = os.path.join(HERE, "spec.json")
GLB_PATH = os.path.join(ROOT, "public", "models", "house-head.glb")
PREVIEW_DIR = os.path.join(HERE, "preview")
FPS = 30
EPS = 2.220446049250313e-16

# Lab (three.js, Y up, +Z face) to Blender (Z up, -Y face): a proper rotation, so winding is kept.
LAB_TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def to_blender(p):
    return (p[0], -p[2], p[1])


def srgb_to_linear(hex_colour):
    h = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)



def lathe(points, segments, phi_start=math.pi, phi_length=2 * math.pi):
    np_ = len(points)
    inverse = 1 / segments
    verts = []
    for i in range(segments):
        phi = phi_start + i * inverse * phi_length
        s, c = math.sin(phi), math.cos(phi)
        for r, y in points:
            verts.append((r * s, y, r * c))
    faces = []
    for i in range(segments):
        nxt = (i + 1) % segments
        for j in range(np_ - 1):
            a, b = j + i * np_, j + nxt * np_
            faces.append((a, b, b + 1, a + 1))
    return verts, faces


def sphere(radius, width_segments, height_segments):
    verts, grid = [], []
    for iy in range(height_segments + 1):
        v = iy / height_segments
        cols = 1 if iy in (0, height_segments) else width_segments
        row = []
        for ix in range(cols):
            u = ix / width_segments
            verts.append((-radius * math.cos(u * 2 * math.pi) * math.sin(v * math.pi),
                          radius * math.cos(v * math.pi),
                          radius * math.sin(u * 2 * math.pi) * math.sin(v * math.pi)))
            row.append(len(verts) - 1)
        grid.append(row)
    faces = []
    for iy in range(height_segments):
        for ix in range(width_segments):
            nx = (ix + 1) % width_segments
            at = lambda r, c: grid[r][0] if len(grid[r]) == 1 else grid[r][c]
            a, b, c, d = at(iy, nx), at(iy, ix), at(iy + 1, ix), at(iy + 1, nx)
            if iy == 0:
                faces.append((b, c, d))
            elif iy == height_segments - 1:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    return verts, faces


def box(w, h, d):
    x, y, z = w / 2, h / 2, d / 2
    verts = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    idx = lambda sx, sy, sz: (sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)
    faces = [
        (idx(1, -1, -1), idx(1, 1, -1), idx(1, 1, 1), idx(1, -1, 1)),
        (idx(-1, -1, 1), idx(-1, 1, 1), idx(-1, 1, -1), idx(-1, -1, -1)),
        (idx(-1, 1, -1), idx(-1, 1, 1), idx(1, 1, 1), idx(1, 1, -1)),
        (idx(-1, -1, 1), idx(-1, -1, -1), idx(1, -1, -1), idx(1, -1, 1)),
        (idx(-1, -1, 1), idx(1, -1, 1), idx(1, 1, 1), idx(-1, 1, 1)),
        (idx(1, -1, -1), idx(-1, -1, -1), idx(-1, 1, -1), idx(1, 1, -1)),
    ]
    return verts, faces


def curve_point(c, t):
    kind = c[0]
    if kind == "line":
        (x0, y0), (x1, y1) = c[1], c[2]
        if t == 1:
            return (x1, y1)
        return ((x1 - x0) * t + x0, (y1 - y0) * t + y0)
    if kind == "quad":
        p0, p1, p2 = c[1], c[2], c[3]
        k = 1 - t
        return tuple(k * k * p0[i] + 2 * (1 - t) * t * p1[i] + t * t * p2[i] for i in (0, 1))
    _, ax, ay, xr, yr, a0, a1, clockwise = c
    two_pi = math.pi * 2
    delta = a1 - a0
    same = abs(delta) < EPS
    while delta < 0:
        delta += two_pi
    while delta > two_pi:
        delta -= two_pi
    if delta < EPS:
        delta = 0 if same else two_pi
    if clockwise and not same:
        delta = -two_pi if delta == two_pi else delta - two_pi
    angle = a0 + t * delta
    return (ax + xr * math.cos(angle), ay + yr * math.sin(angle))


class Shape:
    def __init__(self):
        self.curves = []
        self.cur = (0.0, 0.0)

    def move_to(self, x, y):
        self.cur = (x, y)
        return self

    def line_to(self, x, y):
        self.curves.append(("line", self.cur, (x, y)))
        self.cur = (x, y)
        return self

    def quadratic_curve_to(self, cx, cy, x, y):
        self.curves.append(("quad", self.cur, (cx, cy), (x, y)))
        self.cur = (x, y)
        return self

    def absellipse(self, ax, ay, xr, yr, a0, a1, clockwise=False):
        c = ("ellipse", ax, ay, xr, yr, a0, a1, clockwise)
        if self.curves:
            first = curve_point(c, 0)
            if first != self.cur:
                self.line_to(*first)
        self.curves.append(c)
        self.cur = curve_point(c, 1)
        return self

    def absarc(self, ax, ay, r, a0, a1, clockwise=False):
        return self.absellipse(ax, ay, r, r, a0, a1, clockwise)

    def get_points(self, divisions):
        points, last = [], None
        for c in self.curves:
            res = divisions * 2 if c[0] == "ellipse" else 1 if c[0] == "line" else divisions
            for d in range(res + 1):
                p = curve_point(c, d / res)
                if last is not None and last == p:
                    continue
                points.append(p)
                last = p
        return points


def shape_area(pts):
    a = 0.0
    n = len(pts)
    p = n - 1
    for q in range(n):
        a += pts[p][0] * pts[q][1] - pts[q][0] * pts[p][1]
        p = q
    return a * 0.5


def bevel_vec(pt, prev, nxt):
    vpx, vpy = pt[0] - prev[0], pt[1] - prev[1]
    vnx, vny = nxt[0] - pt[0], nxt[1] - pt[1]
    vp_lensq = vpx * vpx + vpy * vpy
    collinear = vpx * vny - vpy * vnx
    if abs(collinear) > EPS:
        vp_len = math.sqrt(vp_lensq)
        vn_len = math.sqrt(vnx * vnx + vny * vny)
        psx, psy = prev[0] - vpy / vp_len, prev[1] + vpx / vp_len
        nsx, nsy = nxt[0] - vny / vn_len, nxt[1] + vnx / vn_len
        sf = ((nsx - psx) * vny - (nsy - psy) * vnx) / (vpx * vny - vpy * vnx)
        tx, ty = psx + vpx * sf - pt[0], psy + vpy * sf - pt[1]
        tl = tx * tx + ty * ty
        if tl <= 2:
            return (tx, ty)
        shrink = math.sqrt(tl / 2)
    else:
        if vpx > EPS:
            same_dir = vnx > EPS
        elif vpx < -EPS:
            same_dir = vnx < -EPS
        else:
            sign = lambda v: (v > 0) - (v < 0)
            same_dir = sign(vpy) == sign(vny)
        if same_dir:
            tx, ty, shrink = -vpy, vpx, math.sqrt(vp_lensq)
        else:
            tx, ty, shrink = vpx, vpy, math.sqrt(vp_lensq / 2)
    return (tx / shrink, ty / shrink)


def extrude(shape, depth, curve_segments=12, bevel=None):
    """ExtrudeGeometry.addShape of r169 for one hole-free shape, steps 1.

    bevel is (thickness, size, segments) or None. Caps are n-gons, sides quads, both in three's winding.
    """
    contour = shape.get_points(curve_segments)
    if not shape_area(contour) < 0:
        contour.reverse()
    if len(contour) > 2 and contour[-1] == contour[0]:
        contour.pop()
    thickness, size, segs = bevel if bevel else (0.0, 0.0, 0)
    steps = 1
    n = len(contour)
    moves = [bevel_vec(contour[i], contour[i - 1], contour[(i + 1) % n]) for i in range(n)]
    layers = []
    for b in range(segs):
        t = b / segs
        z = thickness * math.cos(t * math.pi / 2)
        bs = size * math.sin(t * math.pi / 2)
        layers.append((bs, -z))
    for s in range(steps + 1):
        layers.append((size, depth / steps * s))
    for b in range(segs - 1, -1, -1):
        t = b / segs
        z = thickness * math.cos(t * math.pi / 2)
        bs = size * math.sin(t * math.pi / 2)
        layers.append((bs, depth + z))
    verts = [(p[0] + m[0] * bs, p[1] + m[1] * bs, z) for bs, z in layers for p, m in zip(contour, moves)]
    top = n * (steps + 2 * segs)
    faces = [tuple(range(n)), tuple(top + i for i in reversed(range(n)))]
    for i in range(n - 1, -1, -1):
        k = i - 1 if i > 0 else n - 1
        for s in range(steps + 2 * segs):
            faces.append((i + n * s, k + n * s, k + n * (s + 1), i + n * (s + 1)))
    return verts, faces


def translated(geom, dx, dy, dz):
    verts, faces = geom
    return [(x + dx, y + dy, z + dz) for x, y, z in verts], faces



def rounded_box(w, h, d, r):
    r = min(r, w / 2 - 0.001, h / 2 - 0.001)
    x, y = -w / 2, -h / 2
    s = Shape().move_to(x + r, y).line_to(x + w - r, y).quadratic_curve_to(x + w, y, x + w, y + r)
    s.line_to(x + w, y + h - r).quadratic_curve_to(x + w, y + h, x + w - r, y + h)
    s.line_to(x + r, y + h).quadratic_curve_to(x, y + h, x, y + h - r)
    s.line_to(x, y + r).quadratic_curve_to(x, y, x + r, y)
    bev = min(r, d / 4)
    geom = extrude(s, d - 2 * bev, curve_segments=4, bevel=(bev, bev * 0.6, 2) if bev > 0 else None)
    return translated(geom, 0, 0, -(d - 2 * bev) / 2)


def opening_shape(style, w, h):
    s = Shape()
    if style == "round":
        return s.absellipse(0, 0, w / 2, h / 2, 0, math.pi * 2)
    if style == "arched":
        r = w / 2
        body = h - r
        s.move_to(-r, -h / 2).line_to(r, -h / 2).line_to(r, -h / 2 + body)
        return s.absarc(0, -h / 2 + body, r, 0, math.pi, False).line_to(-r, -h / 2)
    return s.move_to(-w / 2, -h / 2).line_to(w / 2, -h / 2).line_to(w / 2, h / 2).line_to(-w / 2, h / 2).line_to(-w / 2, -h / 2)


LEG_PROFILE = [(0, 0), (1.0, 0.02), (1.22, 0.14), (1.24, 0.32), (1.12, 0.66), (1.0, 1.0), (0, 1.0)]
TORSO_PROFILE = [(0, 0), (0.26, 0.0), (0.4, 0.04), (0.48, 0.13), (0.5, 0.27), (0.47, 0.44), (0.4, 0.6),
                 (0.33, 0.74), (0.3, 0.86), (0.24, 0.95), (0, 1.0)]
ARM_PROFILE = [(0, 0), (0.95, 0.03), (1.0, 0.18), (0.86, 0.55), (0.74, 0.88), (0.5, 0.98), (0, 1.0)]


def lab_lathe(points, r_scale, y_scale, segments):
    return lathe([(max(0.0005, r * r_scale), y * y_scale) for r, y in points], segments)


def torso_geometry(B):
    verts, faces = lab_lathe(TORSO_PROFILE, B["width"], B["height"], 24)
    out = []
    for x, y, z in verts:
        if z > 0:
            front = (z / (math.hypot(x, z) or 1)) ** 2
            k = math.exp(-((((y / B["height"]) - 0.3) / 0.2) ** 2))
            z = z + B["belly"] * B["width"] * k * front
        out.append((x, y, z))
    return out, faces



def three_euler(x, y, z):
    """three.js Euler order XYZ is the matrix Rx @ Ry @ Rz, which mathutils calls 'ZYX'."""
    return Euler((x, y, z), "ZYX")


def trs(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return Matrix.LocRotScale(Vector(loc), three_euler(*rot), Vector(scale))


@dataclass(frozen=True)
class Dims:
    hip_y: float
    torso_base: float
    torso_top: float
    shoulder_y: float
    head_y: float
    rh: float
    ow: float


def dims(spec):
    B, H = spec["base"]["body"], spec["base"]["house"]
    hip_y = B["legLength"]
    torso_base = hip_y - B["height"] * 0.12
    torso_top = torso_base + B["height"]
    return Dims(hip_y, torso_base, torso_top, torso_base + B["height"] * 0.8, torso_top - 0.035,
                H["width"] / 2 * H["roofPitch"] * 2, H["width"] / 2 + H["roofOverhang"])


SIDES = ((-1, "R"), (1, "L"))
EYE_STYLES = ("square", "round", "arched")
DOOR_STYLES = ("square", "round", "arched")


def eye_box(F, style):
    return F["eyeSize"], F["eyeSize"] * 1.25 if style == "arched" else F["eyeSize"]


def eye_position(spec, s):
    H, F = spec["base"]["house"], spec["base"]["face"]
    return (s * F["eyeSpacing"] * H["width"] / 2, H["height"] * F["eyeHeight"], H["depth"] / 2)


def lid_pivot(spec, s, style):
    eye_h = eye_box(spec["base"]["face"], style)[1]
    ex, ey, ez = eye_position(spec, s)
    return (ex, ey + (eye_h + 0.05) / 2, ez + 0.038)


def chimney_offset(spec, chimney_x):
    H, d = spec["base"]["house"], dims(spec)
    cx = chimney_x * H["width"]
    return (cx, H["height"] + d.rh * (1 - abs(cx) / d.ow) + H["chimneyHeight"] / 2 - 0.04, -H["depth"] * 0.12)


def bones(spec):
    """(name, parent, rest pivot in lab coordinates). Every bone points up, so its axes are the lab axes."""
    B, d = spec["base"]["body"], dims(spec)
    out = [("root", None, (0, 0, 0)), ("hips", "root", (0, 0, 0)),
           ("spine", "hips", (0, d.torso_base, 0)), ("head", "hips", (0, d.head_y, 0))]
    for s, side in SIDES:
        out.append((f"arm.{side}", "hips", (s * B["width"] * 0.3, d.shoulder_y, 0)))
        out.append((f"leg.{side}", "hips", (s * B["width"] * B["stance"], d.hip_y, 0)))
    for s, side in SIDES:
        for prefix, style in (("lid", "square"), ("lid_arched", "arched")):
            px, py, pz = lid_pivot(spec, s, style)
            out.append((f"{prefix}.{side}", "head", (px, d.head_y + py, pz)))
    return out


def lid_bone(style, side):
    return f"{'lid_arched' if style == 'arched' else 'lid'}.{side}"


@dataclass(frozen=True)
class Part:
    obj: str
    bone: str
    material: str
    geometry: object
    transform: Matrix
    smooth: bool


def body_parts(spec):
    B = spec["base"]["body"]
    T = B["limbThickness"]
    parts = [Part("Body", "spine", "Tint", lambda: torso_geometry(B), trs(scale=(1, 1, 0.86)), True)]
    for s, side in SIDES:
        leg = trs(rot=(0, s * 0.14, 0))
        span = B["legLength"] + B["height"] * 0.1
        parts += [
            Part("Body", f"leg.{side}", "Tint", lambda span=span: lab_lathe(LEG_PROFILE, T, span, 12),
                 leg @ trs((0, -B["legLength"], 0)), True),
            Part("Body", f"leg.{side}", "Tint", lambda: sphere(T * 1.2, 12, 8),
                 leg @ trs((0, -B["legLength"] + T * 0.6, T * 0.38), scale=(1, 0.5, 1.3)), True),
        ]
        arm = trs(rot=(0, 0, s * B["armSpread"]))
        span = max(0.05, B["armLength"] - T * 1.1)
        parts += [
            Part("Body", f"arm.{side}", "Tint", lambda span=span: lab_lathe(ARM_PROFILE, T, span, 12),
                 arm @ trs((0, -span, 0)), True),
            Part("Body", f"arm.{side}", "Tint", lambda: sphere(T * 1.12, 12, 8),
                 arm @ trs((0, -span - T * 0.35, T * 0.05), scale=(0.95, 1.0, 0.9)), True),
            Part("Body", f"arm.{side}", "Tint", lambda: sphere(T * 0.42, 8, 6),
                 arm @ trs((-s * T * 0.15, -span - T * 0.05, T * 0.85)), True),
        ]
    return parts


def house_parts(spec):
    H, d = spec["base"]["house"], dims(spec)
    rh, ow, rt = d.rh, d.ow, H["roofThickness"]
    roof = Shape().move_to(-ow, 0).line_to(0, rh).line_to(ow, 0).line_to(ow - rt, 0).line_to(0, rh - rt * 1.4)
    roof.line_to(-ow + rt, 0).line_to(-ow, 0)
    roof_depth = H["depth"] + H["roofOverhang"] * 2
    gable = Shape().move_to(-H["width"] / 2, 0).line_to(0, rh - rt * 1.2).line_to(H["width"] / 2, 0).line_to(-H["width"] / 2, 0)
    return [
        Part("House", "head", "Tint", lambda: rounded_box(H["width"], H["height"], H["depth"], H["bevel"]),
             trs((0, H["height"] / 2, 0)), False),
        Part("House", "head", "Tint", lambda: translated(extrude(gable, H["depth"] * 0.98), 0, 0, -H["depth"] * 0.49),
             trs((0, H["height"] - 0.001, 0)), False),
        Part("House", "head", "Roof", lambda: translated(extrude(roof, roof_depth), 0, 0, -roof_depth / 2),
             trs((0, H["height"] - 0.01, 0)), False),
    ]


def chimney_parts(spec):
    """Relative to the chimney origin, the stack centre."""
    ch = spec["base"]["house"]["chimneyHeight"]
    return [
        Part("Chimney", "head", "Roof", lambda: box(0.11, ch + 0.1, 0.11), trs(), False),
        Part("Chimney", "head", "Trim", lambda: box(0.14, 0.035, 0.14), trs((0, ch / 2 + 0.05, 0)), False),
    ]


def face_parts(spec, eye_style, door_style):
    F = spec["base"]["face"]
    eye_w, eye_h = eye_box(F, eye_style)
    parts = []
    for s, side in SIDES:
        eye = trs(eye_position(spec, s))
        name = f"Eyes_{eye_style}"
        parts += [
            Part(name, "head", "Trim", lambda: extrude(opening_shape(eye_style, eye_w + 0.05, eye_h + 0.05), 0.02),
                 eye @ trs((0, 0, -0.005)), False),
            Part(name, "head", "Glass", lambda: extrude(opening_shape(eye_style, eye_w, eye_h), 0.012),
                 eye @ trs((0, 0, 0.012)), False),
        ]
        if F["mullions"]:
            parts += [
                Part(name, "head", "Trim", lambda: box(0.014, eye_h, 0.01), eye @ trs((0, 0, 0.026)), False),
                Part(name, "head", "Trim", lambda: box(eye_w, 0.014, 0.01), eye @ trs((0, 0, 0.026)), False),
            ]
        parts.append(Part(f"Lids_{eye_style}", lid_bone(eye_style, side), "Roof",
                          lambda: box(eye_w + 0.06, eye_h + 0.06, 0.012), trs((0, -(eye_h + 0.06) / 2, 0)), False))
    H = spec["base"]["house"]
    dy = F["doorHeight"] / 2 + 0.02
    front = H["depth"] / 2
    name = f"Door_{door_style}"
    parts.append(Part(name, "head", "Door", lambda: extrude(opening_shape(door_style, F["doorWidth"], F["doorHeight"]), 0.02),
                      trs((0, dy, front - 0.004)), False))
    if F["knob"]:
        parts.append(Part(name, "head", "Trim", lambda: sphere(0.014, 8, 6), trs((F["doorWidth"] * 0.3, dy, front + 0.025)), False))
    return parts


def parts(spec):
    out = body_parts(spec) + house_parts(spec) + chimney_parts(spec)
    for eye_style, door_style in zip(EYE_STYLES, DOOR_STYLES):
        out += [p for p in face_parts(spec, eye_style, door_style)]
    return out


def materials(spec):
    look, mats = spec["base"]["look"], spec["materials"]
    glass_base, glass_emissive = [h for h in mats["Glass"].split() if h.startswith("#")][:2]
    return {
        "Tint": dict(base="#FFFFFF"),
        "Roof": dict(base="#FFFFFF"),
        "Door": dict(base="#FFFFFF"),
        "Trim": dict(base=look["trim"]),
        "Glass": dict(base=glass_base.rstrip(","), emission=glass_emissive.rstrip(","), strength=look["glow"]),
    }


def door_shade(spec):
    words = spec["materials"]["Door"].split()
    return float(words[words.index("x") + 1])



def clamp01(x):
    return min(1.0, max(0.0, x))


def smooth(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)


def back_out(x):
    x = clamp01(x)
    c = 1.70158
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


def env(p, a, b, spring=False):
    if p < a:
        return back_out(p / a) if spring else smooth(p / a)
    if p > b:
        return 1 - smooth((p - b) / (1 - b))
    return 1


def keys(p, ks):
    for i in range(1, len(ks)):
        if p <= ks[i][0]:
            (p0, v0), (p1, v1) = ks[i - 1], ks[i]
            return v0 + (v1 - v0) * smooth((p - p0) / (p1 - p0))
    return 0


@dataclass
class Pose:
    px: float = 0.0
    py: float = 0.0
    rx: float = 0.0
    ry: float = 0.0
    rz: float = 0.0
    sq: float = 1.0
    hx: float = 0.0
    hy: float = 0.0
    hz: float = 0.0
    hLift: float = 0.0
    breath: float = 0.0
    armX: list = field(default_factory=lambda: [0.0, 0.0])
    armZ: list = field(default_factory=lambda: [0.0, 0.0])
    legX: list = field(default_factory=lambda: [0.0, 0.0])
    spreadMul: float = 1.0
    lid: float = 0.0
    # Climbing only: depth into the rock, leg roll, and per limb how far its joint slides and how much the arm grows.
    pz: float = 0.0
    legZ: list = field(default_factory=lambda: [0.0, 0.0])
    armAt: list = field(default_factory=lambda: [(0.0, 0.0, 0.0), (0.0, 0.0, 0.0)])
    armSize: list = field(default_factory=lambda: [1.0, 1.0])
    legAt: list = field(default_factory=lambda: [(0.0, 0.0, 0.0), (0.0, 0.0, 0.0)])
    travel: dict = field(default_factory=dict)


IDLE_PERIOD = 10 * math.pi / 2.1


def idle(M):
    w = 4 * math.pi / IDLE_PERIOD

    def sample(t):
        breath = math.sin(t * 2.1)
        ws = math.sin(t * w)
        return Pose(px=ws * 0.012, rz=ws * 0.025, hz=-ws * 0.035, hLift=breath * M["bob"] * 0.12, breath=breath,
                    armZ=[-breath * 0.03, breath * 0.03])
    return sample


def gait(M, run):
    f0 = 12 if run else 7

    def sample(t):
        swing = math.sin(t * f0) * M["stride"] * (1.2 if run else 0.8)
        rz = math.sin(t * f0) * (0.05 if run else 0.08)
        return Pose(py=abs(math.cos(t * f0)) * M["bob"] * (2.2 if run else 1.4), rx=0.2 if run else 0.05, rz=rz,
                    hz=-rz * 0.6, legX=[swing, -swing], armX=[-swing * 0.9, swing * 0.9])
    return sample, 2 * math.pi / f0


JUMP_PERIOD = 1.4


def jump(M):
    def sample(t):
        c = (t % JUMP_PERIOD) / JUMP_PERIOD
        lift = 0.0
        if c < 0.15:
            sq = 1 - M["squash"] * math.sin(c / 0.15 * math.pi)
        elif c < 0.75:
            k = (c - 0.15) / 0.6
            lift = math.sin(k * math.pi) * 0.8
            sq = 1 + M["squash"] * 0.5 * math.sin(k * math.pi)
        else:
            sq = 1 - M["squash"] * 0.7 * math.sin((c - 0.75) / 0.25 * math.pi)
        air = 1 if lift > 0.05 else 0
        return Pose(py=lift, sq=sq, legX=[0.6 * air, 0.6 * air], armZ=[-0.6 * air, 0.6 * air], hx=-0.12 * air)
    return sample


def lerp(a, b, k):
    return a + (b - a) * k


def span(p, a, b):
    return smooth((p - a) / (b - a))


def bump(p, a, b):
    return 0.0 if p <= a or p >= b else math.sin((p - a) / (b - a) * math.pi)


# The climb (T105), ported from art/motion/climb/climb.js; art/motion/climb/check.mjs compares the two.
# Poses are in the surface's frame: x the character's left, y up the slope, z into the rock, which is
# the plane z = offset. A limb reaches for a point on the rock, or swings free where its weight is 0.
CLIMB_ARM, CLIMB_LEG, CLIMB_MITTEN, CLIMB_FOOT = 0.26, 0.122, 0.07, 0.075
CLIMB_SHOULDER, CLIMB_HIP = (0.12, 0.4488, 0.0), (0.076, 0.17, 0.0)
CLIMB_SIDE = (-1, 1)


@dataclass
class Limb:
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0
    w: float = 1.0
    fx: float = 0.0
    fz: float = 0.0


@dataclass
class ClimbFrame:
    """A climbing pose before its limbs are solved. `body` holds the Pose fields it moves."""
    body: dict
    hands: list
    feet: list


CLIMB_BODY = {"px": 0.0, "py": 0.0, "pz": 0.0, "rx": 0.0, "ry": 0.0, "rz": 0.0, "sq": 1.0,
              "hx": 0.0, "hy": 0.0, "hz": 0.0, "lid": 0.0}


def climb_frame(hands, feet, **body):
    return ClimbFrame({**CLIMB_BODY, **body}, hands, feet)


def climb_mix(a, b, k):
    def limbs(p, q):
        return [Limb(**{n: lerp(v, getattr(y, n), k) for n, v in vars(x).items()}) for x, y in zip(p, q)]
    return ClimbFrame({n: lerp(v, b.body[n], k) for n, v in a.body.items()}, limbs(a.hands, b.hands), limbs(a.feet, b.feet))


def climb_freed(free, held):
    """The free pose, with each limb still aimed at the hold it lets go of."""
    def limbs(f, h):
        return [replace(y, w=0.0, fx=x.fx, fz=x.fz) for x, y in zip(f, h)]
    return ClimbFrame(dict(free.body), limbs(free.hands, held.hands), limbs(free.feet, held.feet))


def climb_free(arms=(0.0, 0.0), rolls=(0.0, 0.0), legs=(0.0, 0.0), **body):
    return climb_frame([Limb(w=0.0, fx=arms[i], fz=rolls[i]) for i in (0, 1)],
                       [Limb(w=0.0, fx=legs[i]) for i in (0, 1)], **body)


def climb_walking():
    return climb_free(arms=(-0.45, 0.45), legs=(0.5, -0.5), py=0.04, rx=0.08, rz=0.05, hz=-0.03)


def climb_air():
    return climb_free(rolls=(-0.6, 0.6), legs=(0.6, 0.6), hx=-0.12, sq=1.08)


def climb_hold(C, t):
    b = math.sin(t * 2.1)
    alternate = C["beats"] - 1
    return climb_frame(
        [Limb(s * C["handX"], C["handY"] + (-0.05 if i else 0.07) * alternate, C["offset"] - CLIMB_MITTEN)
         for i, s in enumerate(CLIMB_SIDE)],
        [Limb(s * C["footX"], C["footY"] + (0.05 if i else -0.02) * alternate, C["offset"] - CLIMB_FOOT)
         for i, s in enumerate(CLIMB_SIDE)],
        py=b * 0.006, rx=-C["lean"], rz=b * 0.012, hx=-C["look"], hz=-b * 0.02)


def climb_rate(C, tired=0.0, ladder=False):
    """(beats per cycle, seconds per beat, metres per beat)."""
    k = lerp(1, C["tired"]["speedFactor"], tired)
    if ladder:
        stride = C["ladder"]["rung"] * C["ladder"]["rungsPerBeat"]
        return 2, stride / (C["ladder"]["speed"] * k), stride
    beat = C["periodS"] * lerp(1, C["tired"]["periodFactor"], tired) / C["beats"]
    return C["beats"], beat, C["speed"] * k * beat


def climb_cycle(C, t, direction, tired, ladder):
    beats, beat, stride = climb_rate(C, tired, ladder)
    dx, dy = direction
    hold, surge = (0.5, 1) if ladder else (C["hold"], C["surge"])
    reach = C["reach"] * (0.6 if dx else 0.75 if dy < 0 else 1) * lerp(1, 0.7, tired)
    q = t / beat
    p = q - math.floor(q)
    pull = min(1, 2 * reach / stride)
    went = pull * smooth(p / hold) if p < hold else pull + (1 - pull) * smooth((p - hold) / (1 - hold))
    lag = (went - p) * stride * surge
    fly = bump(p, hold, 1) if hold < 1 else 0.0
    caught = bump(p, 0, min(hold, 0.6))

    def place(i, amp, x, y, z, lift, delay):
        u = (q - delay - (i if beats == 2 else 0)) % beats
        if u < hold:
            off, up = amp - 2 * amp * smooth(u / hold), 0.0
        else:
            k = (u - hold) / (beats - hold)
            off, up = -amp + 2 * amp * smooth(k), math.sin(k * math.pi) * lift
        return Limb(x + dx * (off + lag), y + dy * (off + lag), z - up)

    L = C["ladder"]
    hand_x, hand_y = (L["handX"], L["handCatch"] - reach) if ladder else (C["handX"], C["handY"])
    foot_x, foot_y = (L["footX"], L["footCatch"] - C["step"]) if ladder else (C["footX"], C["footY"])
    hands = [place(i, reach, s * hand_x, hand_y, C["offset"] - CLIMB_MITTEN, 0.06, 0) for i, s in enumerate(CLIMB_SIDE)]
    feet = [place(1 - i, C["step"], s * foot_x, foot_y, C["offset"] - CLIMB_FOOT, 0.05, 0 if beats == 2 else 0.12)
            for i, s in enumerate(CLIMB_SIDE)]

    w = math.cos(q * math.pi) if beats == 2 else 0.0
    sq = C["squash"] * (0.5 if dx else 1)
    shake = C["tired"]["tremble"] * tired
    return climb_frame(
        hands, feet,
        px=dx * lag + w * 0.02 + math.sin(t * 47) * shake,
        py=dy * lag - tired * C["tired"]["sag"] + math.sin(t * 39) * shake * 0.6,
        pz=-C["hopOff"] * fly,
        rx=-C["lean"] - 0.05 * fly - 0.06 * tired - 0.08 * abs(dx) - (0.1 if dy < 0 else 0),
        rz=-w * C["roll"] - dx * 0.12,
        sq=1 + sq * fly - sq * 0.7 * caught,
        hx=-C["look"] - (0.08 if dy > 0 else 0) + (0.06 if dy < 0 else 0) + 0.05 * tired,
        hy=dx * 0.22 - (0.2 if dy < 0 else 0),
        hz=w * C["roll"] * 0.55 + dx * 0.05 + math.sin(t * 2.4) * 0.09 * tired,
        lid=C["tired"]["lid"] * tired)


def climb_grab(C, t, start):
    p = clamp01(t / C["grabS"])
    end = climb_hold(C, t - C["grabS"])
    f = climb_mix(climb_freed(climb_air() if start == "jump" else climb_walking(), end), end, span(p, 0.05, 0.6))
    for h in f.hands:
        h.w = span(p, 0, 0.35)
    for h in f.feet:
        h.w = span(p, 0.3, 0.65)
    f.body["sq"] *= 1 + C["squash"] * 0.6 * bump(p, 0.1, 0.45) - (0.1 + C["squash"] * 0.6) * bump(p, 0.45, 0.95)
    f.body["rz"] += 0.06 * math.sin((p - 0.5) * 12) * bump(p, 0.5, 1)
    return f, {"onto": span(p, 0.05, 0.55)}


def climb_mantle(C, t):
    p = clamp01(t / C["mantleS"])
    start = climb_hold(C, 0)
    rise = C["mantleRise"]
    up = -0.05 * bump(p, 0, 0.22) + (rise + 0.06) * span(p, 0.12, 0.6) - 0.06 * span(p, 0.68, 0.86)
    inward = C["mantleIn"] * span(p, 0.46, 0.86)
    f = climb_mix(start, climb_freed(climb_free(), start), span(p, 0.5, 0.85))
    for i, h in enumerate(f.hands):
        h.x = CLIMB_SIDE[i] * lerp(C["handX"], 0.27, span(p, 0.1, 0.5))
        h.y, h.z = rise - up + 0.03, C["offset"] + 0.03 - inward
        h.w = 1 - span(p, 0.5, 0.66)
        h.fx, h.fz = 0.7 * bump(p, 0.5, 1), CLIMB_SIDE[i] * 0.5 * bump(p, 0.5, 1)
    for i, h in enumerate(f.feet):
        h.y, h.w = C["footY"] - max(0, up) * 0.4, 1 - span(p, 0.15, 0.4)
        h.fx = -(0.6 if i else 1.3) * bump(p, 0.25, 0.92)
    f.body["rx"] = -C["lean"] * (1 - span(p, 0.15, 0.45)) + 0.32 * bump(p, 0.3, 0.88)
    f.body["rz"] = 0.1 * bump(p, 0.35, 0.85)
    f.body["sq"] = 1 - 0.12 * bump(p, 0, 0.22) + 0.12 * bump(p, 0.2, 0.6) - (0.1 + C["squash"] * 0.5) * bump(p, 0.8, 1)
    return f, {"up": up, "in": inward, "upright": span(p, 0.4, 0.8)}


def climb_let_go(C, t):
    c = C["letGoCrouchS"]
    a = clamp01((t - c) / (C["letGoS"] - c))
    start = climb_hold(C, 0)
    f = climb_mix(start, climb_freed(climb_air(), start), smooth(a / 0.6))
    crouch = bump(t, 0, c * 1.6)
    for h in f.hands:
        h.w = 1 - smooth(a / 0.25)
    for h in f.feet:
        h.w = 1 - smooth(a / 0.4)
    f.body["sq"] *= 1 - 0.22 * crouch + 0.14 * bump(a, 0, 0.7)
    f.body["pz"] += 0.03 * crouch
    f.body["rx"] -= 0.25 * bump(a, 0, 0.9)
    return f, {"launched": t >= c, "upright": smooth(a)}


def climb_slip(C, t):
    p = clamp01(t / C["slipS"])
    start = climb_hold(C, 0)
    off = span(p, 0.62, 0.8)
    f = climb_mix(start, climb_freed(climb_air(), start), off)
    scrabble, wave = bump(p, 0.02, 0.72), t * 34
    for i, h in enumerate(f.hands):
        turn = i * math.pi
        h.y += (0.1 * math.sin(wave + turn) + 0.08) * scrabble
        h.z -= 0.03 * max(0, math.cos(wave + turn)) * scrabble
        h.w, h.fx, h.fz = 1 - off, -2.2 + math.sin(wave * 0.6 + turn) * 0.9, CLIMB_SIDE[i] * 0.5
    for i, h in enumerate(f.feet):
        h.y += 0.06 * math.sin(wave + (1 - i) * math.pi) * scrabble
        h.w, h.fx = 1 - off, math.sin(wave * 0.6 + i * math.pi) * 0.7
    f.body["rz"] += math.sin(wave * 0.5) * 0.07 * scrabble
    f.body["hx"] -= 0.1 * off
    f.body["rx"] -= 0.3 * off
    f.body["sq"] *= 1 + 0.08 * off
    return f, {"slid": C["slipSlide"] * min(1, p / 0.7) ** 2, "released": p >= 0.7, "upright": 0.6 * off}


def climb_aim(body, h, pivot, length, slide, grow, rest):
    """Points a rigid limb at its hold: the joint slides up to `slide`, then the limb grows up to `grow`."""
    turned = three_euler(body["rx"], body["ry"], body["rz"]).to_matrix().transposed() @ Vector(
        (h.x - body["px"], h.y - body["py"], h.z - body["pz"]))
    wide = 1 / math.sqrt(body["sq"])
    d = (turned.x / wide - pivot[0], turned.y / body["sq"] - pivot[1], turned.z / wide - pivot[2])
    n = math.hypot(*d) or 1e-6
    u = [x / n for x in d]
    slid = min(slide, max(-slide, n - length))
    size = min(grow, max(1, (n - slid) / length))
    return (lerp(h.fx, math.atan2(-u[2], -u[1]), h.w), lerp(h.fz, math.asin(min(1, max(-1, u[0]))) - rest, h.w),
            tuple(x * slid * h.w for x in u), lerp(1, size, h.w))


def climb(C, B, move="climb", direction=(0, 1), tired=0.0, ladder=False, start="walk"):
    """Sampler and seconds for one climbing move. C is `climb.values` in motion.json, B the spec's body.

    move: climb, hold, grab, mantle, letgo or slip. `travel` on each Pose says how the root moves.
    """
    beats, beat, _ = climb_rate(C, tired, ladder)
    seconds = {"climb": beats * beat, "hold": 2 * math.pi / 2.1, "grab": C["grabS"], "mantle": C["mantleS"],
               "letgo": C["letGoS"], "slip": C["slipS"]}[move]
    frames = {
        "climb": lambda t: (climb_cycle(C, t, direction, tired, ladder), {}),
        "hold": lambda t: (climb_hold(C, t), {}),
        "grab": lambda t: climb_grab(C, t, start),
        "mantle": lambda t: climb_mantle(C, t),
        "letgo": lambda t: climb_let_go(C, t),
        "slip": lambda t: climb_slip(C, t),
    }

    def sample(t):
        f, travel = frames[move](t)

        def solve(limbs, pivot, length, slide, grow, rest):
            return list(zip(*(climb_aim(f.body, h, (s * pivot[0], pivot[1], pivot[2]), length, slide, grow, s * rest)
                              for s, h in zip(CLIMB_SIDE, limbs))))
        arm_x, arm_z, arm_at, arm_size = solve(f.hands, CLIMB_SHOULDER, CLIMB_ARM, C["slide"], C["grow"], B["armSpread"])
        leg_x, leg_z, leg_at, _ = solve(f.feet, CLIMB_HIP, CLIMB_LEG, 0.04, 1, 0)
        return Pose(**f.body, armX=list(arm_x), armZ=list(arm_z), armAt=list(arm_at), armSize=list(arm_size),
                    legX=list(leg_x), legZ=list(leg_z), legAt=list(leg_at), travel=travel)
    return sample, seconds


def act(M, name, seconds, s):
    def sample(t):
        p = t / seconds
        P = Pose()
        if name == "tilt":
            k = env(p, 0.14, 0.78, True)
            k2 = math.sin(clamp01((p - 0.42) / 0.14) * math.pi) * 0.3
            P.hz = s * M["tilt"] * (k + k2)
            P.hx = 0.07 * k
            P.rz = -s * 0.035 * k
            P.px = -s * 0.01 * k
            P.armZ[0 if s < 0 else 1] = s * 0.14 * k
        elif name == "daydream":
            k = env(p, 0.2, 0.86, False)
            sway = math.sin(t * 1.4)
            P.hx = -0.3 * k
            P.hy = s * 0.12 * k
            P.hz = s * 0.16 * k + sway * 0.05 * k
            P.rx = (-0.03 + math.sin(t * 1.8) * 0.03) * k
            P.armX = [0.45 * k, 0.45 * k]
            P.spreadMul = 1 - 0.55 * k
            P.lid = 0.45 * k
        elif name == "look":
            v = keys(p, [(0, 0), (0.14, 1), (0.38, 1), (0.52, -1), (0.78, -1), (1, 0)])
            P.hy = s * 0.55 * v
            P.ry = s * 0.12 * v
            P.hz = s * 0.05 * v
        elif name == "wiggle":
            e = math.sin(p * math.pi)
            w = math.sin(p * math.pi * 7)
            P.rz = w * 0.09 * e
            P.hz = -w * 0.12 * e
            P.py = abs(w) * 0.025 * e
            P.armZ = [-(0.35 + w * 0.2) * e, (0.35 - w * 0.2) * e]
            P.lid = 0.3 * e
        elif name == "rock":
            e = math.sin(p * math.pi)
            w = math.sin(p * math.pi * 4)
            P.rx = w * 0.07 * e
            P.hx = -w * 0.06 * e
            P.armX = [-w * 0.25 * e, -w * 0.25 * e]
        elif name == "blink":
            P.lid = math.sin(math.pi * p)
        return P
    return sample


def actions(spec):
    """name -> (seconds, loop, sampler)."""
    M = spec["base"]["motion"]
    walk, walk_period = gait(M, False)
    run, run_period = gait(M, True)
    out = {
        "idle": (IDLE_PERIOD, True, idle(M)),
        "walk": (walk_period, True, walk),
        "run": (run_period, True, run),
        "jump": (JUMP_PERIOD, True, jump(M)),
    }
    for name, a in spec["idle"]["acts"].items():
        out[name] = (a["seconds"], False, act(M, name, a["seconds"], 1))
    for name, a in spec["idle"]["acts"].items():
        if a["sided"]:
            out[f"{name}_mirror"] = (a["seconds"], False, act(M, name, a["seconds"], -1))
    blink = spec["idle"]["blink"]["seconds"]
    out["blink"] = (blink, False, act(M, "blink", blink, 1))
    return out


def pose_to_bones(P, spec):
    """lab.html animate() lines 507 to 512, minus the static rotations and scale baked into the meshes."""
    M, B = spec["base"]["motion"], spec["base"]["body"]
    b = P.breath * M["bob"]
    inv = 1 / math.sqrt(P.sq)
    lid = (1, max(0.001, P.lid), 1)
    rest = ((0, 0, 0), (0, 0, 0), (1, 1, 1))
    out = {
        "root": rest,
        "hips": ((P.px, P.py, P.pz), (P.rx, P.ry, P.rz), (inv, P.sq, inv)),
        "spine": ((0, 0, 0), (0, 0, 0), (1 + b * 0.5, 1 + b * 0.25, 1 + b * 0.9)),
        "head": ((0, P.hLift, 0), (P.hx, P.hy, P.hz), (1, 1, 1)),
    }
    for i, (s, side) in enumerate(SIDES):
        out[f"arm.{side}"] = (P.armAt[i], (P.armX[i], 0, s * B["armSpread"] * (P.spreadMul - 1) + P.armZ[i]), (P.armSize[i],) * 3)
        out[f"leg.{side}"] = (P.legAt[i], (P.legX[i], 0, P.legZ[i]), (1, 1, 1))
        out[f"lid.{side}"] = ((0, 0, 0), (0, 0, 0), lid)
        out[f"lid_arched.{side}"] = ((0, 0, 0), (0, 0, 0), lid)
    return {k: (Vector(l), three_euler(*r).to_quaternion(), Vector(s)) for k, (l, r, s) in out.items()}


def sample_times(seconds):
    n = round(seconds * FPS)
    return [k * seconds / n for k in range(n + 1)]



def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 0
    return scene


def make_material(name, desc):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*srgb_to_linear(desc["base"]), 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    if "emission" in desc:
        bsdf.inputs["Emission Color"].default_value = (*srgb_to_linear(desc["emission"]), 1)
        bsdf.inputs["Emission Strength"].default_value = desc["strength"]
    return m


def signed_volume(verts, faces):
    vol = 0.0
    for f in faces:
        a = Vector(verts[f[0]])
        for i in range(1, len(f) - 1):
            vol += a.dot(Vector(verts[f[i]]).cross(Vector(verts[f[i + 1]]))) / 6
    return vol


def object_geometry(rows, pivots, mats):
    verts, faces, groups, mat_index, smooth = [], [], [], [], []
    slots = []
    for row in rows:
        pv, pf = row.geometry()
        pivot = Vector(pivots[row.bone])
        lab = [tuple(pivot + row.transform @ Vector(v)) for v in pv]
        assert signed_volume(lab, pf) > 0, f"{row.obj}: a {row.material} piece on {row.bone} winds inward"
        base = len(verts)
        verts += [to_blender(v) for v in lab]
        faces += [tuple(base + i for i in f) for f in pf]
        groups += [row.bone] * len(pv)
        if row.material not in slots:
            slots.append(row.material)
        mat_index += [slots.index(row.material)] * len(pf)
        smooth += [row.smooth] * len(pf)
    me = bpy.data.meshes.new(rows[0].obj)
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set("material_index", mat_index)
    me.polygons.foreach_set("use_smooth", smooth)
    for name in slots:
        me.materials.append(mats[name])
    me.update()
    return me, groups


def build_armature(spec, scene):
    data = bpy.data.armatures.new("Armature")
    ob = bpy.data.objects.new("Armature", data)
    scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent, pivot in bones(spec):
        eb = data.edit_bones.new(name)
        eb.head = to_blender(pivot)
        eb.tail = eb.head + Vector((0, 0, 0.05))
        eb.roll = 0
        if parent:
            eb.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in ob.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return ob


def build_character(spec, scene):
    arm = build_armature(spec, scene)
    pivots = {name: pivot for name, _, pivot in bones(spec)}
    mats = {name: make_material(name, d) for name, d in materials(spec).items()}
    chimney_origin = Vector(pivots["head"]) + Vector(chimney_offset(spec, spec["base"]["house"]["chimneyX"]))
    by_object = {}
    for row in parts(spec):
        by_object.setdefault(row.obj, []).append(row)
    tris = {}
    for name, rows in by_object.items():
        rigid = name == "Chimney"
        me, groups = object_geometry(rows, {b: (0, 0, 0) for b in pivots} if rigid else pivots, mats)
        tris[name] = sum(len(p.vertices) - 2 for p in me.polygons)
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        ob.parent = arm
        if rigid:
            ob.parent_type = "BONE"
            ob.parent_bone = rows[0].bone
            bpy.context.view_layer.update()
            ob.matrix_world = Matrix.Translation(to_blender(chimney_origin))
            top = bpy.data.objects.new("ChimneyTop", None)
            scene.collection.objects.link(top)
            top.parent = ob
            top.location = to_blender((0, spec["base"]["house"]["chimneyHeight"] / 2 + 0.09, 0))
        else:
            for bone in dict.fromkeys(groups):
                ob.vertex_groups.new(name=bone).add([i for i, g in enumerate(groups) if g == bone], 1.0, "REPLACE")
            ob.modifiers.new("Armature", "ARMATURE").object = arm
    bpy.context.view_layer.update()
    return arm, tris


BASE_OBJECTS = ("Body", "House", "Chimney")


def preset_objects(preset):
    return BASE_OBJECTS + (f"Eyes_{preset['eyeStyle']}", f"Lids_{preset['eyeStyle']}", f"Door_{preset['doorStyle']}")


def check_counts(spec, tris, label):
    budget = spec["budget"]["trianglesPerCharacter"]
    print(f"{label} triangle counts (preset, name, eyes, door, built, spec):")
    for p in spec["presets"]:
        n = sum(tris[o] for o in preset_objects(p))
        print(f"  {p['id']:2d} {p['name']:10s} {p['eyeStyle']:6s} {p['doorStyle']:6s} {n:5d} {p['triangles']:5d}")
        assert n == p["triangles"], f"preset {p['id']} has {n} triangles, spec.json says {p['triangles']}"
        assert n < budget, f"preset {p['id']} has {n} triangles, over the budget of {budget}"


def matrices_close(a, b, tol):
    return all(abs(x - y) <= tol for ra, rb in zip(a, b) for x, y in zip(ra, rb))


def check_bone_frames(arm, spec):
    """A posed bone's channels are its lab node's local offset, rotation and scale, with no conversion."""
    a, b, c = 0.3, -0.2, 0.5
    xyz = Matrix.Rotation(a, 3, "X") @ Matrix.Rotation(b, 3, "Y") @ Matrix.Rotation(c, 3, "Z")
    assert matrices_close(three_euler(a, b, c).to_matrix(), xyz, 1e-6), "three.js XYZ euler is mathutils ZYX"
    pivots = {name: pivot for name, _, pivot in bones(spec)}
    pb = arm.pose.bones["arm.L"]
    loc, scale = Vector((0.01, 0.02, -0.03)), Vector((1.1, 0.9, 1.2))
    pb.location, pb.rotation_quaternion, pb.scale = loc, three_euler(a, b, c).to_quaternion(), scale
    bpy.context.view_layer.update()
    lab = Matrix.Translation(Vector(pivots["arm.L"]) + loc) @ trs(rot=(a, b, c), scale=scale)
    got = pb.matrix @ LAB_TO_BLENDER.inverted()
    assert matrices_close(got, LAB_TO_BLENDER @ lab @ LAB_TO_BLENDER.inverted(), 1e-6), \
        "a pose bone's channels are the lab node's local transform in lab axes"
    pb.location, pb.rotation_quaternion, pb.scale = (0, 0, 0), (1, 0, 0, 0), (1, 1, 1)


CHANNELS = ("location", "rotation_quaternion", "scale")
REST = ((0, 0, 0), (1, 0, 0, 0), (1, 1, 1))
LID_BONES = tuple(f"{p}.{side}" for p in ("lid", "lid_arched") for _, side in SIDES)


def bake_action(name, seconds, loop, sampler, spec, bone_names):
    times = sample_times(seconds)
    poses = [pose_to_bones(sampler(t), spec) for t in times]
    if loop:
        poses[-1] = poses[0]
    tracks = {}
    for bone in bone_names:
        series = [[tuple(ch) for ch in p[bone]] for p in poses]
        for k in range(1, len(series)):
            if Quaternion(series[k][1]).dot(Quaternion(series[k - 1][1])) < 0:
                series[k][1] = tuple(-x for x in series[k][1])
        if loop:
            assert series[-1][1] == series[0][1], f"{name}: {bone} loop closes on the same quaternion"
        for ci, path in enumerate(CHANNELS):
            values = [s[ci] for s in series]
            if any(not close(v, REST[ci], 1e-12) for v in values):
                tracks[(bone, path)] = values
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    slot = act.slots.new(id_type="OBJECT", name="Armature")
    bag = act.layers.new("Layer").strips.new(type="KEYFRAME").channelbag(slot, ensure=True)
    frames = [t * FPS for t in times]
    for (bone, path), values in tracks.items():
        for i in range(len(values[0])):
            fc = bag.fcurves.new(f'pose.bones["{bone}"].{path}', index=i)
            fc.keyframe_points.add(len(frames))
            fc.keyframe_points.foreach_set("co", [c for f, v in zip(frames, values) for c in (f, v[i])])
            fc.keyframe_points.foreach_set("interpolation", [1] * len(frames))
            fc.update()
            assert fc.keyframe_points[-1].interpolation == "LINEAR", "keys are linear"
    return act


def bake_actions(arm, spec):
    bone_names = [b[0] for b in bones(spec)]
    registry = actions(spec)
    for name, (seconds, loop, sampler) in registry.items():
        bake_action(name, seconds, loop, sampler, spec, bone_names)
    arm.animation_data_create()
    return registry


def pose_export_rest(arm):
    """The GLB's node transforms come from this pose, so a GLB loaded with no animation shows open windows."""
    for pb in arm.pose.bones:
        pb.location, pb.rotation_quaternion, pb.scale = REST
    for name in LID_BONES:
        arm.pose.bones[name].scale = (1, 0.001, 1)
    bpy.context.view_layer.update()


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_yup=True, export_apply=False,
        export_texcoords=False, export_normals=True, export_tangents=False, export_materials="EXPORT",
        export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=False, export_optimize_animation_size=False,
        export_rest_position_armature=False, export_def_bones=False, export_extras=False,
        export_cameras=False, export_lights=False)



def read_glb(path):
    data = open(path, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack("<I", data[off:off + 4])[0]
    return doc, data[off + 8:off + 8 + blen]


def accessor(doc, binary, index):
    a = doc["accessors"][index]
    assert a["componentType"] == 5126, "animation accessors are float32"
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    view = doc["bufferViews"][a["bufferView"]]
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = view.get("byteStride", 4 * width)
    return [struct.unpack_from(f"<{width}f", binary, start + i * stride) for i in range(a["count"])]


def close(a, b, tol):
    return all(abs(x - y) <= tol for x, y in zip(a, b))


NODE_REST = {"translation": (0, 0, 0), "rotation": (0, 0, 0, 1), "scale": (1, 1, 1)}


def check_glb(spec, registry, path):
    doc, binary = read_glb(path)
    nodes = doc["nodes"]
    by_name = {n["name"]: i for i, n in enumerate(nodes)}
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    for name, _, _ in bones(spec):
        assert name in by_name, f"GLB has joint {name}"
        assert close(nodes[by_name[name]].get("rotation", NODE_REST["rotation"]), NODE_REST["rotation"], 1e-6), \
            f"joint {name} rests unrotated"
    chimney = by_name["Chimney"]
    assert nodes[parent[chimney]]["name"] == "head", "Chimney hangs off the head joint"
    want = chimney_offset(spec, spec["base"]["house"]["chimneyX"])
    assert close(nodes[chimney]["translation"], want, 1e-5), \
        f"Chimney sits at the README formula relative to the head, got {nodes[chimney]['translation']} want {want}"
    assert parent[by_name["ChimneyTop"]] == chimney, "ChimneyTop is a child of Chimney"
    for name in LID_BONES:
        assert close(nodes[by_name[name]].get("scale", (1, 1, 1)), (1, 0.001, 1), 1e-6), f"{name} rests rolled up"
    anims = {a["name"]: a for a in doc["animations"]}
    assert set(anims) == set(registry), f"GLB animations {sorted(anims)} match {sorted(registry)}"
    for name, (seconds, loop, _) in registry.items():
        a = anims[name]
        for ch in a["channels"]:
            sampler = a["samplers"][ch["sampler"]]
            assert sampler["interpolation"] == "LINEAR", f"{name} samplers are linear"
            times = [t[0] for t in accessor(doc, binary, sampler["input"])]
            assert times[0] == 0 and abs(times[-1] - seconds) < 1e-5, \
                f"{name}: keys run 0 to {seconds}, got {times[0]} to {times[-1]}"
            assert len(times) == round(seconds * FPS) + 1, f"{name}: every baked key kept, none resampled"
            values = accessor(doc, binary, sampler["output"])
            node, path = nodes[ch["target"]["node"]], ch["target"]["path"]
            if loop:
                assert close(values[0], values[-1], 1e-6), f"{name}: {node['name']} {path} loop closes"
            else:
                rest = node.get(path, NODE_REST[path])
                assert close(values[0], rest, 1e-6), \
                    f"{name}: {node['name']} {path} starts at rest, got {values[0]} want {rest}"
    print(f"GLB contract holds: {len(anims)} animations, Chimney at {[round(v, 6) for v in nodes[chimney]['translation']]}")


REQUIRED_MESHES = BASE_OBJECTS + tuple(f"{k}_{s}" for k in ("Eyes", "Lids", "Door") for s in EYE_STYLES)


def imported_action(name):
    """The glTF importer may suffix action names with the armature's name."""
    for a in bpy.data.actions:
        if a.name == name or a.name.rsplit("_", 1)[0] == name and a.name.rsplit("_", 1)[1] == "Armature":
            return a
    return None


def check_reimport(spec, registry, path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    objects = {o.name: o for o in bpy.data.objects}
    for name in REQUIRED_MESHES:
        assert name in objects and objects[name].type == "MESH", f"re-import has mesh {name}"
    assert "ChimneyTop" in objects and objects["ChimneyTop"].type == "EMPTY", "re-import has the ChimneyTop empty"
    arm = next(o for o in objects.values() if o.type == "ARMATURE")
    for name, _, _ in bones(spec):
        assert name in arm.data.bones, f"re-import has bone {name}"
    for name in materials(spec):
        assert name in bpy.data.materials, f"re-import has material {name}"
    for name in registry:
        assert imported_action(name), f"re-import has action {name}, have {sorted(a.name for a in bpy.data.actions)}"
    tris = {}
    for name in REQUIRED_MESHES:
        me = objects[name].data
        me.calc_loop_triangles()
        tris[name] = len(me.loop_triangles)
    check_counts(spec, tris, "re-imported")



SUN_DIR = Vector(to_blender((3, 6, 4))).normalized()
SUN, HEMI = 1.8, 1.4
HEMI_SKY, HEMI_GROUND = "#FFF6E8", "#9FC2B8"
TOON_STEPS = (0.353, 0.678, 1.0)
OUTLINE = (0.11, 0.16, 0.17)
SKY = (("#F8E9D2", 0.0), ("#DDEFF5", 0.4), ("#9ED3F0", 1.0))
GROUND = "#BFE3C9"
SOLO_TARGET, LINEUP_TARGET = (0, 0.72, 0), (0, 0.6, -0.8)
CAMERAS = {
    "close": ((0.576, 1.1, 3.2), SOLO_TARGET),
    "game": ((1.44, 3.2, 8), SOLO_TARGET),
    "far": ((3.24, 8, 18), SOLO_TARGET),
    "lineup-game": ((3.456, 7.68, 18.4), LINEUP_TARGET),
    "lineup-far": ((7.776, 19.2, 42.4), LINEUP_TARGET),
}
ACT_PEAKS = {"tilt": 0.7, "daydream": 3.8, "look": 0.9, "wiggle": 0.42, "rock": 0.55}
DAYDREAM_GLOW = 0.65


def link(tree, a, b):
    tree.links.new(a, b)


def node(tree, kind, **inputs):
    n = tree.nodes.new(kind)
    for key, value in inputs.items():
        if key.startswith("op_"):
            setattr(n, key[3:], value)
        else:
            n.inputs[key].default_value = value
    return n


def math_node(tree, op, a, b=None, c=None):
    n = node(tree, "ShaderNodeMath", op_operation=op)
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            link(tree, v, n.inputs[i])
    return n.outputs[0]


def vec_node(tree, op, a, b, scale=None):
    n = node(tree, "ShaderNodeVectorMath", op_operation=op)
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, tuple):
            n.inputs[i].default_value = v
        else:
            link(tree, v, n.inputs[i])
    if scale is not None:
        n.inputs["Scale"].default_value = scale
    return n.outputs["Value" if op == "DOT_PRODUCT" else "Vector"]


def lab_toon_light(tree):
    """three.js MeshToonMaterial under the lab's lights, without the albedo: 1.8 * gradient(N.L) + 1.4 * hemisphere."""
    normal = node(tree, "ShaderNodeNewGeometry").outputs["Normal"]
    coord = math_node(tree, "MULTIPLY_ADD", vec_node(tree, "DOT_PRODUCT", normal, tuple(SUN_DIR)), 0.5, 0.5)
    ramp = node(tree, "ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    els[1].position = 2 / 3
    els.new(1 / 3)
    for el, v in zip(els, TOON_STEPS):
        el.color = (v, v, v, 1)
    link(tree, coord, ramp.inputs["Fac"])
    up = math_node(tree, "MULTIPLY_ADD", node_out(tree, "ShaderNodeSeparateXYZ", normal, "Z"), 0.5, 0.5)
    hemi = node(tree, "ShaderNodeMix", op_data_type="RGBA", A=(*srgb_to_linear(HEMI_GROUND), 1), B=(*srgb_to_linear(HEMI_SKY), 1))
    link(tree, up, hemi.inputs["Factor"])
    return vec_node(tree, "ADD", vec_node(tree, "SCALE", ramp.outputs["Color"], None, SUN),
                    vec_node(tree, "SCALE", hemi.outputs["Result"], None, HEMI))


def node_out(tree, kind, src, out):
    n = tree.nodes.new(kind)
    link(tree, src, n.inputs[0])
    return n.outputs[out]


def emit(tree, colour):
    em = node(tree, "ShaderNodeEmission", Strength=1.0)
    link(tree, colour, em.inputs["Color"])
    link(tree, em.outputs[0], node(tree, "ShaderNodeOutputMaterial").inputs["Surface"])


def toonify(mat):
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    base = tuple(bsdf.inputs["Base Color"].default_value)[:3]
    emission = tuple(bsdf.inputs["Emission Color"].default_value)[:3]
    strength = bsdf.inputs["Emission Strength"].default_value
    tree = mat.node_tree
    tree.nodes.clear()
    lit = vec_node(tree, "MULTIPLY", lab_toon_light(tree), tuple(c / math.pi for c in base))
    emit(tree, vec_node(tree, "ADD", lit, tuple(c * strength for c in emission)))


def ground_material():
    """The lab ground is a gradient-free toon material: always fully lit by the sun except in shadow."""
    mat = bpy.data.materials.new("Ground")
    if mat.node_tree is None:
        mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    probe = node(tree, "ShaderNodeBsdfDiffuse", Color=(1, 1, 1, 1))
    to_rgb = node(tree, "ShaderNodeShaderToRGB")
    link(tree, probe.outputs[0], to_rgb.inputs[0])
    unshadowed = SUN_DIR.z
    shadow = math_node(tree, "MINIMUM", math_node(tree, "DIVIDE", node_out(tree, "ShaderNodeSeparateColor", to_rgb.outputs["Color"], "Red"), unshadowed), 1.0)
    sun_term = node(tree, "ShaderNodeVectorMath", op_operation="SCALE")
    sun_term.inputs[0].default_value = (1, 1, 1)
    link(tree, math_node(tree, "MULTIPLY", shadow, SUN), sun_term.inputs["Scale"])
    total = vec_node(tree, "ADD", sun_term.outputs["Vector"], tuple(HEMI * c for c in srgb_to_linear(HEMI_SKY)))
    emit(tree, vec_node(tree, "MULTIPLY", total, tuple(c / math.pi for c in srgb_to_linear(GROUND))))
    return mat


def setup_stage(scene):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1340, 900
    scene.render.resolution_percentage = 100
    scene.render.dither_intensity = 0
    image = scene.render.image_settings
    image.file_format, image.color_mode, image.color_depth, image.compression = "PNG", "RGB", "8", 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.eevee.taa_render_samples = 32
    world = bpy.data.worlds.new("Sky")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    y = node_out(tree, "ShaderNodeSeparateXYZ", node(tree, "ShaderNodeTexCoord").outputs["Window"], "Y")
    ramp = node(tree, "ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    els[1].position = SKY[2][1]
    els.new(SKY[1][1])
    for el, (hex_colour, _) in zip(els, SKY):
        el.color = (*srgb_to_linear(hex_colour), 1)
    link(tree, y, ramp.inputs["Fac"])
    only_camera = node(tree, "ShaderNodeMix", op_data_type="RGBA", A=(0, 0, 0, 1))
    link(tree, node(tree, "ShaderNodeLightPath").outputs["Is Camera Ray"], only_camera.inputs["Factor"])
    link(tree, ramp.outputs["Color"], only_camera.inputs["B"])
    bg = node(tree, "ShaderNodeBackground", Strength=1.0)
    link(tree, only_camera.outputs["Result"], bg.inputs["Color"])
    link(tree, bg.outputs[0], node(tree, "ShaderNodeOutputWorld").inputs["Surface"])

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = math.pi
    sun.angle = math.radians(1.5)
    sun_ob = bpy.data.objects.new("Sun", sun)
    sun_ob.rotation_euler = (-SUN_DIR).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun_ob)

    me = bpy.data.meshes.new("Ground")
    me.from_pydata([(90 * math.cos(2 * math.pi * i / 64), 90 * math.sin(2 * math.pi * i / 64), 0) for i in range(64)], [], [tuple(range(64))])
    me.materials.append(ground_material())
    scene.collection.objects.link(bpy.data.objects.new("Ground", me))

    cam = bpy.data.cameras.new("Camera")
    cam.sensor_fit = "VERTICAL"
    cam.angle_y = math.radians(35)
    cam.clip_start, cam.clip_end = 0.05, 200
    scene.camera = bpy.data.objects.new("Camera", cam)
    scene.collection.objects.link(scene.camera)

    chars = bpy.data.collections.new("Characters")
    scene.collection.children.link(chars)
    scene.render.use_freestyle = True
    scene.render.line_thickness_mode = "ABSOLUTE"
    settings = scene.view_layers[0].freestyle_settings
    settings.crease_angle = math.radians(120)
    lineset = settings.linesets[0] if settings.linesets else settings.linesets.new("Outline")
    lineset.select_by_collection = True
    lineset.collection = chars
    lineset.select_silhouette = lineset.select_border = lineset.select_external_contour = True
    lineset.select_crease = False
    lineset.linestyle = lineset.linestyle or bpy.data.linestyles.new("Outline")
    lineset.linestyle.color = OUTLINE
    lineset.linestyle.thickness = 2.7
    return chars


def place_camera(scene, name):
    pos, target = CAMERAS[name]
    cam = scene.camera
    cam.location = to_blender(pos)
    cam.rotation_euler = (Vector(to_blender(target)) - cam.location).to_track_quat("-Z", "Y").to_euler()


def import_instance(chars):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)
    objs = [o for o in bpy.data.objects if o not in before and o.users_collection]
    for o in objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        chars.objects.link(o)
    inst = {o.name.split(".")[0]: o for o in objs}
    arm = inst["Armature"]
    if arm.animation_data:
        arm.animation_data.action = None
    return inst


def instance_materials(inst):
    return {m.name.split(".")[0]: m for o in inst.values() if o.type == "MESH" for m in o.data.materials}


def apply_preset(inst, preset, spec):
    """What T31 does at runtime: tint, show one variant of each, slide the chimney along the roof."""
    look = spec["base"]["look"]
    colour = srgb_to_linear(preset["colour"])
    mats = instance_materials(inst)
    principled = {k: m.node_tree.nodes["Principled BSDF"] for k, m in mats.items()}
    principled["Tint"].inputs["Base Color"].default_value = (*colour, 1)
    principled["Roof"].inputs["Base Color"].default_value = (*(c * look["roofShade"] for c in colour), 1)
    principled["Door"].inputs["Base Color"].default_value = (*(c * door_shade(spec) for c in colour), 1)
    principled["Trim"].inputs["Base Color"].default_value = (*srgb_to_linear(preset["trim"]), 1)
    glass = materials(spec)["Glass"]
    principled["Glass"].inputs["Emission Color"].default_value = (*srgb_to_linear(glass["emission"]), 1)
    principled["Glass"].inputs["Emission Strength"].default_value = preset["glow"]
    shown = set(preset_objects(preset))
    for name, ob in inst.items():
        if ob.type == "MESH":
            ob.hide_render = name not in shown
    chimney = inst["Chimney"]
    delta = Vector(chimney_offset(spec, preset["chimneyX"])) - Vector(chimney_offset(spec, spec["base"]["house"]["chimneyX"]))
    bpy.context.view_layer.update()
    chimney.matrix_world = Matrix.Translation(to_blender(delta)) @ chimney.matrix_world


def action_tracks(name):
    action = imported_action(name)
    bag = action.layers[0].strips[0].channelbag(action.slots[0])
    tracks = {}
    for fc in bag.fcurves:
        bone = fc.data_path.split('"')[1]
        path = fc.data_path.rsplit(".", 1)[1]
        tracks.setdefault((bone, path), {})[fc.array_index] = fc
    return {k: [v[i] for i in range(len(v))] for k, v in tracks.items()}


def evaluate(tracks, t):
    return {k: tuple(fc.evaluate(t * FPS) for fc in fcs) for k, fcs in tracks.items()}


def layered(idle, act, act0):
    """Three's additive blend of a one-shot made additive against its frame 0, over idle."""
    out = dict(idle)
    for key in set(act) | set(act0):
        bone, path = key
        rest = REST[CHANNELS.index(path)]
        base, a, a0 = idle.get(key, rest), act.get(key, rest), act0.get(key, rest)
        if path == "rotation_quaternion":
            out[key] = tuple(Quaternion(base) @ (Quaternion(a0).inverted() @ Quaternion(a)))
        else:
            out[key] = tuple(b + x - y for b, x, y in zip(base, a, a0))
    return out


def pose_instance(inst, channels):
    arm = inst["Armature"]
    for pb in arm.pose.bones:
        pb.location, pb.rotation_quaternion, pb.scale = REST
    for (bone, path), value in channels.items():
        setattr(arm.pose.bones[bone], path, value)
    lid = arm.pose.bones["lid.L"].scale[1]
    for name, ob in inst.items():
        if name.startswith("Lids_") and lid <= 0.02:
            ob.hide_render = True


def boost_glow(inst, extra):
    for m in instance_materials(inst).values():
        if m.name.split(".")[0] == "Glass":
            bsdf = m.node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Emission Strength"].default_value += extra


def clear_instances(chars):
    for o in list(chars.objects):
        bpy.data.objects.remove(o)


def render(scene, path):
    for m in {m for o in bpy.data.objects if o.type == "MESH" and o.name != "Ground" for m in o.data.materials}:
        if "Principled BSDF" in m.node_tree.nodes:
            toonify(m)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"rendered {os.path.relpath(path, ROOT)}")


def render_previews(spec, registry):
    scene = reset_scene()
    chars = setup_stage(scene)
    import_instance(chars)
    tracks = {name: action_tracks(name) for name in registry}
    clear_instances(chars)
    idle0 = evaluate(tracks["idle"], 0)

    def solo(preset, channels, camera, path, glow=0.0):
        inst = import_instance(chars)
        apply_preset(inst, preset, spec)
        pose_instance(inst, channels)
        boost_glow(inst, glow)
        place_camera(scene, camera)
        render(scene, os.path.join(PREVIEW_DIR, path))
        clear_instances(chars)

    p1 = spec["presets"][0]
    for preset in spec["presets"]:
        solo(preset, idle0, "close", f"presets/{preset['id']:02d}.png")
    for camera in ("close", "game", "far"):
        solo(p1, idle0, camera, f"{camera}.png")
    for name in ("idle", "walk", "run", "jump"):
        seconds = registry[name][0]
        solo(p1, evaluate(tracks[name], seconds / 2), "close", f"loop-{name}.png")
    for name, t in ACT_PEAKS.items():
        channels = layered(idle0, evaluate(tracks[name], t), evaluate(tracks[name], 0))
        glow = DAYDREAM_GLOW * env(t / registry[name][0], 0.2, 0.86) if name == "daydream" else 0.0
        solo(p1, channels, "close", f"act-{name}.png", glow)
    for camera in ("lineup-game", "lineup-far"):
        for i, preset in enumerate(spec["presets"]):
            inst = import_instance(chars)
            apply_preset(inst, preset, spec)
            pose_instance(inst, idle0)
            inst["Armature"].location = to_blender(((i % 8 - 3.5) * 1.3, 0, (i // 8) * -1.6))
        place_camera(scene, camera)
        render(scene, os.path.join(PREVIEW_DIR, f"{camera}.png"))
        clear_instances(chars)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    with open(SPEC_PATH) as f:
        spec = json.load(f)
    scene = reset_scene()
    arm, tris = build_character(spec, scene)
    check_counts(spec, tris, "built")
    check_bone_frames(arm, spec)
    registry = bake_actions(arm, spec)
    pose_export_rest(arm)
    export_glb(GLB_PATH)
    digest = hashlib.sha256(open(GLB_PATH, "rb").read()).hexdigest()
    print(f"wrote {os.path.relpath(GLB_PATH, ROOT)}: {os.path.getsize(GLB_PATH)} bytes, sha256 {digest}")
    check_glb(spec, registry, GLB_PATH)
    check_reimport(spec, registry, GLB_PATH)
    if "--preview" in args:
        render_previews(spec, registry)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        traceback.print_exc()
        sys.exit(1)
