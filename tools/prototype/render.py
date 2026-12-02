"""Megaminx renderer prototype: builds sticker geometry and renders an SVG.

Usage: python3 render.py <view> <out.svg>
view: top | persp
"""
import math, sys
import numpy as np

PHI = (1 + 5 ** 0.5) / 2
A = 0.40          # cut position along edge (fraction of edge length from vertex)
GRAY = '#6e6e6e'   # unpainted
THICK = 10
THIN = 5


def normalize(v):
    return v / np.linalg.norm(v)


def dodeca():
    verts = []
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                verts.append((x, y, z))
    for a in (-1, 1):
        for b in (-1, 1):
            verts.append((0, a / PHI, b * PHI))
            verts.append((a / PHI, b * PHI, 0))
            verts.append((a * PHI, 0, b / PHI))
    verts = np.array(verts, float)
    normals = []
    for a in (-1, 1):
        for b in (-1, 1):
            normals.append((0, a * PHI, b))
            normals.append((a, 0, b * PHI))
            normals.append((a * PHI, b, 0))
    normals = [normalize(np.array(n, float)) for n in normals]
    faces = []
    for n in normals:
        d = verts @ n
        idx = np.where(d > d.max() - 1e-6)[0]
        assert len(idx) == 5, len(idx)
        pts = verts[idx]
        c = pts.mean(axis=0)
        u = normalize(pts[0] - c)
        w = np.cross(n, u)
        ang = [math.atan2((p - c) @ w, (p - c) @ u) for p in pts]
        order = np.argsort(ang)
        faces.append({'n': n, 'v': pts[order], 'c': c})
    return faces


def rot_to(a, b):
    """rotation matrix taking unit vector a to unit vector b"""
    v = np.cross(a, b)
    c = a @ b
    if np.linalg.norm(v) < 1e-9:
        return np.eye(3) if c > 0 else -np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx * (1 / (1 + c))


def rotz(t):
    c, s = math.cos(t), math.sin(t)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def orient(faces, up_face=0):
    """Put faces[up_face] on +z with one of its vertices pointing to +y (back)."""
    R = rot_to(faces[up_face]['n'], np.array([0, 0, 1.0]))
    v0 = R @ faces[up_face]['v'][0]
    c0 = R @ faces[up_face]['c']
    d = v0 - c0
    R = rotz(math.pi / 2 - math.atan2(d[1], d[0])) @ R
    out = []
    for f in faces:
        out.append({'n': R @ f['n'], 'v': (R @ f['v'].T).T, 'c': R @ f['c']})
    return out


def line_intersect(p1, d1, p2, d2):
    # in-plane intersection of p1+t d1 and p2+s d2 (3D, coplanar)
    M = np.array([d1, -d2]).T
    ts, *_ = np.linalg.lstsq(M, p2 - p1, rcond=None)
    return p1 + ts[0] * d1


def face_stickers(f):
    V = f['v']
    n = len(V)
    chords = []  # (P, Q) for line i parallel to edge i (V[i]->V[i+1])
    for i in range(n):
        P = V[i] + A * (V[i - 1] - V[i])
        Q = V[(i + 1) % n] + A * (V[(i + 2) % n] - V[(i + 1) % n])
        chords.append((P, Q))
    inner = []  # inner[i] = line(i-1) ∩ line(i), near V[i]
    for i in range(n):
        p1, q1 = chords[i - 1]
        p2, q2 = chords[i]
        inner.append(line_intersect(p1, q1 - p1, p2, q2 - p2))
    st = {'center': inner}
    for i in range(n):
        j = (i + 1) % n
        # corner at V[i]
        st[f'c{i}'] = [V[i], V[i] + A * (V[j] - V[i]), inner[i], V[i] + A * (V[i - 1] - V[i])]
        # edge on edge i
        st[f'e{i}'] = [V[i] + A * (V[j] - V[i]), V[j] + A * (V[i] - V[j]), inner[j], inner[i]]
    return st, chords


class Camera:
    def __init__(self, tilt_deg, yaw_deg=0, dist=9.0, size=1200, scale=1.0, roll_deg=0):
        t = math.radians(tilt_deg)
        y = math.radians(yaw_deg)
        # camera direction from origin: start straight above, tilt toward front (-y), then yaw around z
        d = np.array([0, -math.sin(t), math.cos(t)])
        d = rotz(y) @ d
        self.pos = d * dist
        self.fwd = -d
        up = rotz(y) @ np.array([0, math.cos(t), math.sin(t)])
        self.right = normalize(np.cross(self.fwd, up))
        self.up = np.cross(self.right, self.fwd)
        r = math.radians(roll_deg)
        self.right, self.up = (math.cos(r) * self.right + math.sin(r) * self.up,
                               -math.sin(r) * self.right + math.cos(r) * self.up)
        self.size = size
        self.f = dist * scale * size / 2 / 2.3

    def proj(self, p):
        r = p - self.pos
        z = r @ self.fwd
        x = r @ self.right
        y = r @ self.up
        return (self.size / 2 + self.f * x / z, self.size / 2 - self.f * y / z)

    def visible(self, f):
        return (self.pos - f['c']) @ f['n'] > 1e-6


def pts(cam, poly):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in (cam.proj(p) for p in poly))


def render(faces, cam, colors):
    """colors: dict (face_index, sticker_key) -> hex"""
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {cam.size} {cam.size}" width="{cam.size}" height="{cam.size}">',
           f'<rect width="{cam.size}" height="{cam.size}" fill="#fff"/>']
    vis = [i for i, f in enumerate(faces) if cam.visible(f)]
    geo = {i: face_stickers(faces[i]) for i in vis}
    # fills
    for i in vis:
        st, _ = geo[i]
        for k, poly in st.items():
            col = colors.get((i, k), GRAY)
            out.append(f'<polygon points="{pts(cam, poly)}" fill="{col}"/>')
    # thick cut lines (piece boundaries)
    for i in vis:
        _, chords = geo[i]
        for P, Q in chords:
            (x1, y1), (x2, y2) = cam.proj(P), cam.proj(Q)
            out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#000" stroke-width="{THICK}" stroke-linecap="butt"/>')
    # thin face edges
    for i in vis:
        out.append(f'<polygon points="{pts(cam, faces[i]["v"])}" fill="none" stroke="#000" stroke-width="{THIN}" stroke-linejoin="round"/>')
    out.append('</svg>')
    return '\n'.join(out), vis


if __name__ == '__main__':
    view = sys.argv[1]
    faces = orient(dodeca())
    if view == 'top':
        cam = Camera(tilt_deg=float(sys.argv[3]) if len(sys.argv) > 3 else 12, dist=9)
    else:
        cam = Camera(tilt_deg=float(sys.argv[3]) if len(sys.argv) > 3 else 55, yaw_deg=0, dist=9)
    colors = {(0, 'center'): '#b3b3b3'}
    svg, vis = render(faces, cam, colors)
    open(sys.argv[2], 'w').write(svg)
    for i in vis:
        print(i, np.round(faces[i]['n'], 2))
