"""tools/sculpt/greyhound.py: a racing greyhound in training (1 = its height at the withers, 70 cm)."""
import numpy as np
from solid import *
from horse import ss, seg, mix, mixw, dist

A = np.radians(24); HX, HU = np.array([np.cos(A), -np.sin(A)]), np.array([np.sin(A), np.cos(A)])
POLL, HL = np.array([.565, 1.268]), .335
def hp(t, u, z=None):
    """a point of the head: t along it from the poll, u above its line, in head lengths"""
    p = POLL + (HX * t + HU * u) * HL; return [p[0], p[1]] if z is None else [p[0], p[1], z * HL]
def head_tv(P): d = P[:, :2] - POLL; return (d @ HX) / HL, (d @ HU) / HL
def onhead(x, y, a=-.10, b=.08):
    t, v = ((x - POLL[0]) * HX[0] + (y - POLL[1]) * HX[1]) / HL, ((x - POLL[0]) * HU[0] + (y - POLL[1]) * HU[1]) / HL
    return ss(a, b, t - 2.2 * np.maximum(0, -v - .36)) * (y > .95) * (x > .45)

TRUNK = [  # xt yt  xb yb  w f nt nb: a deep keel of a chest, a waist, an arched loin
 [-.456, .862, -.452, .770, .036, .5, 2, 2],
 [-.440, .896, -.432, .715, .064, .52, 2, 2],
 [-.390, .940, -.380, .660, .088, .60, 1.9, 2],
 [-.305, .982, -.295, .652, .097, .66, 1.8, 2.1],
 [-.215, 1.003, -.200, .690, .086, .60, 1.75, 2.1],
 [-.125, 1.006, -.108, .688, .083, .55, 1.75, 2.0],
 [-.035, .996, -.015, .632, .096, .54, 1.7, 1.8],
 [.055, .984, .075, .568, .110, .55, 1.65, 1.65],
 [.135, .982, .155, .530, .113, .56, 1.55, 1.6],
 [.205, .990, .232, .515, .103, .55, 1.45, 1.6],
 [.262, .998, .305, .530, .088, .52, 1.42, 1.75],
 [.318, 1.008, .372, .592, .075, .50, 1.55, 2.0],
 [.372, 1.040, .428, .690, .063, .50, 1.75, 2.1],
 [.420, 1.098, .468, .796, .053, .50, 1.9, 2],
 [.460, 1.156, .496, .884, .0465, .50, 1.95, 2],
 [.496, 1.208, .518, .960, .0430, .50, 2, 2],
 [.528, 1.246, .536, 1.026, .0405, .52, 2, 2],
 [.556, 1.264, .556, 1.082, .0385, .53, 2, 2],
]
HEAD = [  # t, top, bottom, half width, f, nt, nb  (in head lengths)
 [-.05, -.040, -.250, .095, .55, 2.0, 2.0],
 [.03, .012, -.330, .160, .60, 2.0, 2.0],
 [.13, .034, -.372, .198, .63, 2.2, 2.0],
 [.25, .034, -.368, .204, .66, 2.4, 1.9],
 [.36, .018, -.340, .178, .66, 2.4, 1.9],
 [.46, -.012, -.306, .138, .62, 2.3, 2.0],
 [.57, -.040, -.280, .110, .58, 2.2, 2.0],
 [.70, -.062, -.258, .094, .55, 2.2, 2.1],
 [.82, -.080, -.242, .084, .53, 2.2, 2.2],
 [.92, -.092, -.228, .073, .52, 2.1, 2.2],
 [.985, -.112, -.200, .050, .50, 2.0, 2.0],
]
FORE = [  # y front back w zc n
 [.72, .360, .170, .036, .066, 2],
 [.64, .366, .152, .043, .070, 2],
 [.575, .340, .166, .040, .073, 2],
 [.515, .312, .192, .0325, .074, 2],
 [.455, .299, .211, .0262, .074, 2.1],
 [.39, .292, .222, .0222, .074, 2.1],
 [.31, .287, .2315, .0186, .073, 2.2],
 [.245, .2865, .2345, .0186, .073, 2.3],
 [.205, .2900, .2345, .0212, .073, 2.4],
 [.175, .2895, .2385, .0196, .073, 2.3],
 [.125, .2925, .2480, .0175, .073, 2.2],
 [.085, .3000, .2550, .0190, .073, 2.2],
 [.058, .3100, .2620, .0205, .073, 2.2],
 [.036, .3180, .2740, .0195, .073, 2.2],
]
HIND = [
 [.82, -.195, -.425, .042, .070, 2],
 [.74, -.160, -.456, .054, .076, 2],
 [.665, -.140, -.462, .057, .079, 2],
 [.60, -.136, -.452, .052, .082, 2],
 [.535, -.158, -.436, .0445, .087, 2],
 [.475, -.206, -.426, .0335, .087, 2.1],
 [.415, -.262, -.424, .0255, .086, 2.1],
 [.355, -.316, -.430, .0200, .085, 2.1],
 [.305, -.354, -.444, .0180, .084, 2.2],
 [.268, -.374, -.462, .0188, .084, 2.3],
 [.235, -.384, -.452, .0202, .084, 2.4],
 [.200, -.388, -.443, .0182, .084, 2.3],
 [.140, -.386, -.4355, .0162, .084, 2.2],
 [.090, -.380, -.4310, .0175, .084, 2.2],
 [.058, -.370, -.4240, .0195, .084, 2.2],
 [.036, -.362, -.4100, .0195, .084, 2.2],
]
TAIL = [(-.440, .872, .024), (-.478, .820, .0205), (-.503, .720, .0165), (-.520, .600, .0135), (-.537, .480, .0112), (-.562, .375, .0092), (-.604, .300, .0072), (-.650, .272, .0050)]
EYE, EYER = np.array(hp(.405, -.062)), .0152
HEADBOX, HEADAT = ((.42, .98, 0), (.94, 1.36, .11)), [.72, 1.17, 0]


def paw(add, x0, zc, k=1.):
    """a hare's foot: four arched toes held together, the two in the middle longest, pads under them, a nail on each"""
    add(rope([[x0 - .012, .060, zc], [x0 + .004, .036, zc], [x0 + .016, .024, zc]], [.0205, .0205, .0185]), .010)
    for dz, l, r in ((-.0215, .040, .0112), (-.0074, .054, .0122), (.0074, .054, .0122), (.0215, .040, .0112)):
        z = zc + dz * k; Z = zc + dz * 1.10 * k
        add(rope([[x0 - .002, .050, zc + dz * .7 * k], [x0 + l * .42, .0405, z], [x0 + l * .78, .0285, Z], [x0 + l, .0150, Z]], [r * .85, r, r, r * .95]), .0045)
        add(rope([[x0 + l + .004, .0190, Z], [x0 + l + .013, .0125, Z], [x0 + l + .018, .0050, Z]], [.0046, .0036, .0018]), .0018)
        add(lump([x0 + l * .86, .0072, Z], [.0125, .0070, .0098]), .006)
    add(lump([x0 + .008, .0120, zc], [.0200, .0118, .0190]), .010)


def body(h=.004, lo=(-.675, -.004, 0), hi=(.93, 1.34, .176)):
    G = Grid(lo, hi, h)
    add = lambda f, k=.02, op="add": G.put(f[0], f[1], f[2], k, op) if isinstance(f, tuple) else G.put(f, *f.bounds(), k, op)
    add(Sweep(TRUNK, 5, cap=.55), .001)
    add(Column(HIND), .036); add(Column(FORE), .026)
    S, C = G.swell, G.cord
    # ---- the quarters: most of the dog
    S(-.325, .905, [.120, .060, .04], .008, 14, .024)                                          # gluteus
    S(-.350, .735, [.165, .066, .045], .010, 100, .026)                                        # biceps femoris
    S(-.430, .735, [.120, .030, .03], .006, 84, .018)                                          # semitendinosus
    C([(-.395, .90), (-.407, .80), (-.405, .69), (-.390, .60)], .012, .0026, .014, True)       # between the two
    S(-.215, .735, [.150, .048, .04], .009, 104, .026)                                         # quadriceps
    C([(-.268, .885), (-.285, .78), (-.275, .67), (-.245, .58)], .013, .0026, .016, True)
    S(-.170, .800, [.110, .024, .02], .003, 112, .02)                                         # sartorius, down the front
    S(-.230, .935, [.030, .018, .015], .005, 20, .022)                                         # point of the hip
    S(-.180, .555, [.030, .026, .020], .008, 80, .014)                                         # stifle
    S(-.262, .490, [.100, .030, .022], .008, 58, .012)                                         # gaskin
    S(-.330, .500, [.095, .024, .020], .008, 74, .012)
    C([(-.295, .560), (-.315, .480), (-.350, .410)], .006, .0022, .008, True)
    add(rope([[-.410, .470, .087], [-.430, .385, .0855], [-.449, .300, .084]], [.0100, .0066, .0090]), .009)   # Achilles tendon, standing free
    C([(-.375, .420), (-.402, .360), (-.424, .305)], .009, .0050, .010, True)
    add(rope([[-.4555, .275, .084], [-.4480, .235, .084], [-.4380, .17, .084], [-.4320, .10, .084]], [.0110, .0092, .0068, .0070]), .006)
    add(rope([[-.392, .20, .084], [-.390, .14, .084], [-.383, .08, .084]], [.0100, .0092, .0098]), .006)
    # ---- the back: two rolls of muscle and the spine sunk between them
    C([(-.300, .958), (-.200, .976), (-.080, .972), (.050, .955), (.150, .950)], [.032, .034, .032, .028, .022], .004, .024)
    add(rope([[-.26, 1.012, 0], [-.12, 1.022, 0], [.02, 1.006, 0], [.14, .996, 0]], .010), .010, "cut")
    # ---- the ribs, and the waist behind them
    S(.055, .740, [.150, .130, .05], .004, -10, .05)
    for i, x in enumerate((.100, .058, .016, -.026, -.064)):
        C([(x + .012, .905 - .004 * i), (x - .012, .83 - .002 * i), (x - .014, .75 + .004 * i), (x + .010, .668 + .012 * i)], .0085, [.0010, .0020, .0023, .0012], .012)
    C([(-.095, .90), (-.118, .82), (-.098, .73), (-.040, .655)], .024, .0036, .034, True)       # behind the last of them
    S(-.150, .770, [.070, .080, .04], .004, 80, .05, True)                                    # the flank
    
    # ---- shoulder and arm
    S(.268, .800, [.140, .034, .03], .0045, -62, .024)                                          # before the blade's spine
    S(.212, .775, [.130, .038, .03], .0045, -62, .024)                                          # behind it
    C([(.205, .935), (.250, .83), (.318, .710)], .009, .0020, .013, True)
    S(.362, .660, [.048, .042, .030], .005, 55, .03)                                           # point of the shoulder
    S(.235, .660, [.100, .058, .035], .009, -40, .022)                                         # triceps
    S(.288, .620, [.060, .026, .022], .006, -35, .010)
    C([(.170, .745), (.215, .700), (.290, .655), (.340, .622)], .009, .0020, .014, True)
    C([(.120, .660), (.150, .590), (.180, .545)], .016, .0030, .024, True)                     # behind the elbow
    add(lump([.188, .562, .078], [.017, .022, .016], 0), .010)                                 # the elbow
    add(lump([.360, .640, .0], [.026, .066, .032], 20), .040)                                # the breastbone
    S(.292, .470, [.085, .016, .014], .005, 96, .008); S(.222, .470, [.085, .016, .014], .005, 84, .008)
    C([(.262, .52), (.256, .42), (.257, .30)], .005, .0018, .006, True)
    add(rope([[.2440, .228, .073], [.2365, .213, .073], [.2400, .195, .073]], [.0080, .0090, .0070]), .005)      # the pad behind the wrist
    add(rope([[.279, .18, .073], [.283, .12, .073], [.293, .075, .073]], [.0105, .0098, .0105]), .005)
    paw(add, .296, .0735); paw(add, -.388, .0845)
    # ---- neck
    C([(.330, .920), (.400, 1.000), (.460, 1.090), (.515, 1.170)], [.030, .028, .024, .018], .005, .018)
    C([(.390, .760), (.440, .865), (.482, .960), (.520, 1.060)], [.024, .023, .020, .015], .006, .012)
    C([(.418, .745), (.458, .840), (.492, .925), (.522, 1.010)], [.009, .0085, .008, .007], .0045, .010, True)
    add(rope([[.440, .765, .006], [.482, .880, .006], [.518, .985, .004], [.548, 1.070, .0]], [.017, .016, .014, .010]), .018)
    S(.312, .880, [.090, .020, .02], .006, -60, .018, True)
    G.soften(.0078, lambda x, y: ss(.56, .66, y) * (1 - onhead(x, y)) * (1 - ss(-.44, -.47, x)))
    # ---- the tail, a whip
    add(rope([[x, y, 0] for x, y, r in TAIL], [q[2] for q in TAIL]), .012)
    # ---- the head
    rows = [[*hp(q[0], q[1]), *hp(q[0], q[2]), q[3] * HL, q[4], q[5], q[6]] for q in HEAD]
    add(Sweep(rows, 5, cap=.5), .020)
    H = lambda t, u, r, rise, rot=0., k=.012, cut=False: S(*hp(t, u), np.array(r) * HL, rise * HL, -24 + rot, k, cut)
    R = lambda P, r, rise, k=.008, cut=False: C([hp(*p) for p in P], np.array(r) * HL, np.array(rise) * HL, k, cut)
    H(.190, -.200, [.140, .125, .07], .022, -10, .014)                         # the cheek's muscle
    R([(.20, -.110), (.32, -.150), (.44, -.165)], [.030, .030, .020], [.010, .012, .004], .012)      # the arch under the eye
    H(.400, .000, [.070, .035, .04], .010, -6, .014)                           # brow
    H(.560, -.110, [.110, .045, .04], .007, 0, .018, True)                     # below the eye the muzzle falls in
    add(lump(hp(.995, -.128, 0), np.array([.040, .042, .056]) * HL, -24), .006)            # the nose
    add(lump(hp(1.004, -.122, .044), np.array([.012, .011, .015]) * HL, -24), .003, "cut")  # nostrils
    add(rope([hp(1.03, -.10, 0), hp(1.03, -.16, 0), hp(1.0, -.20, 0)], .0016), .003, "cut")
    R([(.985, -.176), (.90, -.190), (.75, -.205), (.60, -.226), (.52, -.250), (.475, -.262)], [.0075] * 6, [.0065, .0065, .006, .006, .005, .003], .004, True)       # the mouth
    R([(.93, -.176), (.80, -.186), (.66, -.202), (.56, -.226)], [.018, .022, .022, .016], [.004, .006, .006, .003], .008)          # the upper lip over it
    # the eye: a globe, a lid over it, an almond cut in the lid
    z = G.skin(*EYE)[0]; c = np.array([*EYE, z - .0088]); G.eye = c
    add(lump(c, [EYER + .0034] * 3), .009)
    R([(.340, -.066), (.368, -.028), (.408, -.016), (.446, -.034), (.468, -.078)], .012, [.002, .005, .006, .004, .002], .006)
    R([(.352, -.004), (.405, .018), (.455, -.002)], .010, .0030, .009, True)
    ax = HX * np.cos(-.10) + HU * np.sin(-.10); ay = np.array([-ax[1], ax[0]]); L, up, dn = .0168, .0098, .0086
    def slit(X, Y, Z):
        u, v = (X - c[0]) * ax[0] + (Y - c[1]) * ax[1], (X - c[0]) * ay[0] + (Y - c[1]) * ay[1]; r1, r2 = (L * L + up * up) / (2 * up), (L * L + dn * dn) / (2 * dn)
        return smax(np.maximum(np.hypot(u, v + r1 - up) - r1, np.hypot(u, v - r2 + dn) - r2), c[2] + .001 - Z, .001)
    G.put(slit, c - .03, c + .03, .0014, "cut")
    return G


def fine():
    V = []; vein = lambda P, r, up=1.: V.append((P, r, up))
    vein([(-.300, .60), (-.315, .52), (-.345, .43), (-.385, .34), (-.392, .27)], .0030, .8)   # down the gaskin
    vein([(-.235, .64), (-.255, .57), (-.300, .52)], .0024, .6)
    vein([(-.300, .60), (-.330, .66), (-.352, .74)], .0022, .5)
    vein([(.290, .59), (.296, .50), (.282, .40), (.276, .30), (.280, .22)], .0028, .8)        # the arm's
    vein([(.255, .60), (.275, .54), (.293, .50)], .0022, .5)
    vein([(.14, .590), (.05, .600), (-.03, .650)], .0026, .5)
    vein([hp(.60, -.10), hp(.68, -.12), hp(.78, -.115)], .0016, .5)
    for d in (-.0078, .0): vein([(.268, .19), (.276, .13), (.290, .075)], .0022, .4)
    return V


# ================================================================ bones (beast_kit.js BONE), right side
PELVIS, LOIN, CHEST, N0, N1, N2, HEAD_, JAW, EARR, T0 = 0, 1, 2, 3, 4, 5, 6, 7, 9, 10
FR, HR = (19, 20, 21, 22, 23), (28, 29, 30, 31); NB = 33
HIP, STIFLE, HOCK, FETH = (-.310, .790), (-.190, .550), (-.428, .245), (-.402, .050)
BLADE, SHO, ELB, KNEE, FETF = (.200, .945), (.350, .665), (.222, .560), (.262, .205), (.284, .052)
NECK = [(.355, .800), (.436, .950), (.500, 1.072), (.545, 1.178)]
TJ = [(-.452, .858), (-.503, .715), (-.522, .565), (-.545, .425)]
TRIS = (12600, 2400)
_tr, _hi, _fo = Sweep(TRUNK, 4), Column(HIND), Column(FORE)


def ontail(P):
    """how far along the tail, and whether it is tail at all"""
    Q = cr(np.array(TAIL), 8); D = np.linalg.norm(P[:, None, :] - np.column_stack([Q[:, :2], np.zeros(len(Q))])[None], axis=2); i = D.argmin(1)
    return i / (len(Q) - 1), (D[np.arange(len(P)), i] - Q[i, 2] < .006) * ss(-.448, -.466, P[:, 0] - .25 * np.clip(P[:, 1] - .86, -.05, .05))


def weights(P):
    x, y, z = P.T; W = np.zeros((len(P), NB)); W[:, PELVIS] = 1
    mix(W, LOIN, ss(-.32, -.09, x)); mix(W, CHEST, ss(-.05, .16, x))
    A_ = np.array(NECK); d = np.diff(A_, axis=0); L = np.hypot(*d.T); acc = np.r_[0, np.cumsum(L)]; best = np.full(len(P), 1e9); u = np.zeros(len(P))
    for i in range(3):
        t = ((P[:, :2] - A_[i]) @ d[i]) / L[i] ** 2; t = np.clip(t, -9 if i == 0 else 0, 9 if i == 2 else 1); q = np.hypot(*(P[:, :2] - A_[i] - t[:, None] * d[i]).T); m = q < best; best[m] = q[m]; u[m] = acc[i] + t[m] * L[i]
    on = ss(.14, .30, x)
    mix(W, N0, on * ss(-.075, .07, u)); mix(W, N1, ss(acc[1] - .06, acc[1] + .05, u) * on); mix(W, N2, ss(acc[2] - .05, acc[2] + .045, u) * on)
    t, v = head_tv(P); hd = onhead(x, y, -.20, .12); mix(W, HEAD_, hd)
    line = np.interp(t, [.40, .475, .52, .60, .75, .90, 1.0], [-.262, -.262, -.250, -.226, -.205, -.190, -.176]); low = ss(.010, -.010, v - line) * ss(.36, .52, t); back = ss(-.27, -.35, v) * ss(.20, .36, t) * (1 - ss(.36, .52, t)); mix(W, JAW, np.maximum(low, back) * (hd > .5))
    dt, dh, df = dist(_tr, P), dist(_hi, P), dist(_fo, P)
    cut = lambda j, n, r: ss(-r, r, (P[:, :2] - np.array(j)) @ (np.array(n) / np.hypot(*n)))
    th = np.maximum(ss(-.04, .04, dt - dh) * ss(.92, .74, y), np.maximum(ss(.58, .54, y), ss(.66, .60, y) * ss(.018, .045, z) * ss(.05, .01, dh))) * (x < -.08); th *= 1 - .6 * ss(-.40, -.45, x) * ss(.66, .78, y)
    th = np.maximum(th, seg(P, (-.34, .77), (-.23, .61), .13) * .9 * (x < -.08) * ss(.02, .05, z))
    V = np.zeros_like(W); V[:, HR[0]] = 1; mix(V, HR[1], cut(STIFLE, (-.45, -1), .045)); mix(V, HR[2], cut(HOCK, (.45, -1), .020)); mix(V, HR[3], cut(FETH, (.45, -1), .012)); mixw(W, V, th)
    bl = seg(P, BLADE, SHO, .12) * .85 * ss(.025, .055, z) * (x > .08); mix(W, FR[0], bl)
    ar = np.maximum(ss(-.035, .035, dt - df) * ss(.76, .62, y), np.maximum(ss(.505, .485, y), ss(.58, .53, y) * ss(.018, .042, z) * ss(.05, .01, df))) * (x > .10) * (y < .80); ar = np.maximum(ar, seg(P, SHO, ELB, .085) * ss(.045, .078, z) * .95 * (x > .08))
    V = np.zeros_like(W); V[:, FR[1]] = 1; mix(V, FR[2], cut(ELB, (.2, -1), .040)); mix(V, FR[3], cut(KNEE, (0, -1), .018)); mix(V, FR[4], cut(FETF, (.45, -1), .012)); mixw(W, V, ar)
    s, tl = ontail(P); T = np.zeros_like(W); q = np.clip(s * 4.4 - .4, 0, 3)
    for j in range(4): T[:, T0 + j] = np.clip(1 - np.abs(q - j), 0, 1)
    mixw(W, T, tl); return W


def density(p):
    x, y = p[:, 0], p[:, 1]; hd = onhead(x, y); e = np.hypot(x - EYE[0], y - EYE[1]); return .35 + 3. * ss(.045, .018, e) + 1.7 * hd + .5 * ss(.42, .30, y) + 1.6 * ss(.075, .05, y) + .5 * (x < -.47)
def magnify(p):
    q = p.copy(); t = ((p[:, 0] - POLL[0]) * HX[0] + (p[:, 1] - POLL[1]) * HX[1]) / HL; hd = ss(-.35, .15, t) * ss(.88, 1.02, p[:, 1]); q = q + (q - np.array([.54, 1.13, 0])) * (hd * .9)[:, None]
    f = ss(.13, .05, p[:, 1])[:, None]; c = np.where(p[:, :1] > 0, [[.27, .13, .073]], [[-.40, .13, .084]]); return q + (q - c) * f * .6
def points(P):
    """the dark mask some have: muzzle, round the eyes, ear tips"""
    x, y, z = P.T; t, v = head_tv(P); hd = onhead(x, y) > .5; e = np.hypot((t - .405) / .10, (v + .062) / .075); return np.where(hd, np.maximum(ss(.55, .95, t) * .9, ss(1.2, .6, e) * .6), 0)
def bare(P):
    """black skin: the nose, the lips' edge, the rim of the eye; pads and nails"""
    x, y, z = P.T; t, v = head_tv(P); hd = onhead(x, y) > .5; e = np.hypot((t - .405) / .062, (v + .064) / .042)
    line = np.interp(t, [.475, .52, .60, .75, .90, 1.0], [-.262, -.250, -.226, -.205, -.190, -.176]); lip = ss(.011, .004, np.abs(v - line)) * ss(.50, .56, t)
    nose = ss(.945, .965, t - .10 * np.clip(-.15 - v, 0, .2) * 8 * (v < -.165)) * (v > -.172); foot = np.where(x > 0, x - .296, x + .388)
    return np.where(hd, np.maximum(np.maximum(nose, lip * .9), ss(1.0, .86, e) * .9), np.maximum(ss(.0045, .002, y), ss(.054, .060, foot) * (y < .03)))


# ================================================================ ears, eyes, and what it races in
def turnout(V, NN, F_):
    V, NN, F_ = np.array(V), np.array(NN), np.array(F_); fn = np.cross(V[F_[:, 1]] - V[F_[:, 0]], V[F_[:, 2]] - V[F_[:, 0]]); fl = np.einsum("ij,ij->i", fn, NN[F_].mean(1)) < 0; F_[fl] = F_[fl][:, ::-1]; return V, NN, F_


def extras(S):
    out = []
    # ---- the ear: a thin leaf, up and back from the skull, folded over on itself (a rose)
    path = cr(np.array([hp(.130, -.050, .165), hp(.075, .025, .210), hp(-.005, -.010, .236), hp(-.075, -.125, .230), hp(-.135, -.255, .200)]), 3); n = len(path); T_ = np.gradient(path, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); L = np.linspace(0, 1, n); nA = 9
    V, N, uv, F_ = [], [], [], []
    face = cr(np.array([[.62, .10, .75], [.60, -.35, .66], [.35, -.85, .30], [.25, -.90, -.10], [.25, -.90, -.25]]), 3)
    for side in (0, 1):
        o = len(V)
        for i in range(n):
            f = face[i] - T_[i] * (face[i] @ T_[i]); f /= np.linalg.norm(f); sd = np.cross(f, T_[i]); w = np.interp(L[i], [0, .2, .5, .78, .93, 1], [.020, .030, .034, .026, .014, .003]); curl = np.interp(L[i], [0, .3, .7, 1], [2.3, 1.75, 1.35, 1.0])
            for j in range(nA):
                a = (-1 + 2 * j / (nA - 1)) * curl; r = w * (1 if side == 0 else .90); q = (sd * np.sin(a) - f * np.cos(a) * .55) * r + f * w * .22; V.append(path[i] + q); m = sd * np.sin(a) * .8 - f * np.cos(a); m /= np.linalg.norm(m); N.append(m if side == 0 else -m); uv.append([j / (nA - 1), L[i] * .5 + .5 * side])
        for i in range(n - 1):
            for j in range(nA - 1): a, c_, d, e = o + i * nA + j, o + i * nA + j + 1, o + (i + 1) * nA + j, o + (i + 1) * nA + j + 1; F_ += [[a, c_, d], [c_, e, d]]
    V, N, F_ = turnout(V, N, F_); W = np.zeros((len(V), NB)); s = np.array(uv)[:, 1] % .5 * 2; s = np.tile(np.repeat(L, nA), 2); W[:, EARR] = ss(0, .3, s); W[:, HEAD_] = 1 - W[:, EARR]; out.append(dict(nm="ear", P=V, N=N, uv=np.array(uv), I=F_, W=W))
    # ---- the eyeball
    c3, r = S.eye, EYER; print("eye at", c3.round(4)); V, T, F_ = [], [], []; ax = np.array([.42, .06, 1]); ax /= np.linalg.norm(ax); h1 = np.cross([0, 1, 0], ax); h1 /= np.linalg.norm(h1); h2 = np.cross(ax, h1); nR, nA = 7, 16
    for i in range(nR + 1):
        a = i / nR * 1.75
        for j in range(nA): q = 2 * np.pi * j / nA; V.append(ax * np.cos(a) + (h1 * np.cos(q) + h2 * np.sin(q)) * np.sin(a)); T.append([.5 + .5 * np.cos(q) * i / nR, .5 + .5 * np.sin(q) * i / nR])
    for i in range(nR):
        for j in range(nA): a, b_, d, e = i * nA + j, i * nA + (j + 1) % nA, (i + 1) * nA + j, (i + 1) * nA + (j + 1) % nA; F_ += [[a, d, b_], [b_, d, e]]
    NN = np.array(V); V, NN, F_ = turnout(c3 + NN * r, NN, F_); W = np.zeros((len(V), NB)); W[:, HEAD_] = 1; out.append(dict(nm="eye", P=V, N=NN, uv=np.array(T), I=F_, W=W, centre=c3.round(5).tolist(), r=r))
    return out + [jacket(S), muzzle(S)]


def hit(S, o, d, far=.4):
    """from inside out along d: where the skin is (the last way out)"""
    t = np.linspace(0, far, 200); P = o + d * t[:, None]; v = S(P); k = np.nonzero(v < 0)[0]; k = k[-1] if len(k) else 0
    if k + 1 < len(t): return P[k] + (P[k + 1] - P[k]) * (v[k] / (v[k] - v[k + 1]))
    return P[k]


def jacket(S):
    """the racing coat: from the root of the neck to the last ribs, cut away at the arm, closed under the chest"""
    from scipy.ndimage import gaussian_filter
    nx, na = 24, 21; V, N, uv, s, I = [], [], [], [], []; O, D, X, AN, EN, R0 = [np.zeros((nx, na) + q) for q in ((3,), (3,), (), (), (), ())]
    for i in range(nx):
        for j in range(na):
            f, a = i / (nx - 1), j / (na - 1); xf = .318 + .11 * a * (1 - a); x = -.115 + .035 * a + (xf + .115 - .035 * a) * f
            end = np.interp(x, [-.12, .04, .095, .140, .19, .30, .40], [np.pi, np.pi, 2.7, 1.90, 1.68, 1.68, 1.80]); an = a * end
            o = np.array([x, np.interp(x, [-.2, -.03, .15, .30, .40], [.85, .80, .76, .80, .86]), 0.]); d = np.array([0, np.cos(an), np.sin(an)])
            O[i, j], D[i, j], X[i, j], AN[i, j], EN[i, j] = o, d, x, an, end; R0[i, j] = np.linalg.norm(hit(S, o, d, .32) - o)
    r = np.maximum(gaussian_filter(R0, 1.6, mode="nearest") + .004, R0 + .0055) + .0016 * np.sin(X * 70 + AN * 3) * np.sin(AN) ** 2 * (1 - np.abs(AN / np.pi - .3))
    r = np.maximum(gaussian_filter(r, .6, mode="nearest"), R0 + .0045); Q = O + D * r[..., None]; Q[:, 0, 2] = 0; Q[..., 2] = np.maximum(Q[..., 2], 0)
    n_ = np.cross(np.gradient(Q, axis=0), np.gradient(Q, axis=1)); n_ /= np.linalg.norm(n_, axis=2, keepdims=True); n_ *= np.sign((n_ * D).sum(2, keepdims=True)); n_[:, 0, 2] = 0
    for i in range(nx):
        for j in range(na):
            ed = min(na - 1 - j, i, nx - 1 - i); shut = j == na - 1 and EN[i, j] > 3.1; V.append(Q[i, j]); N.append(n_[i, j] / np.linalg.norm(n_[i, j])); uv.append([(X[i, j] + .20) / .60, AN[i, j] / np.pi]); s.append([1. if min(i, nx - 1 - i) == 0 or (j == na - 1 and not shut) else 0., j / (na - 1)])
            if i and j: q = (i - 1) * na + j - 1; I += [[q, q + 1, q + na], [q + 1, q + na + 1, q + na]]
    V, N, I = turnout(V, N, I); W = weights(V); W[:, FR[1]:FR[4] + 1] *= .35; W[:, HR[0]:] = 0; W /= W.sum(1, keepdims=True)
    return dict(nm="jacket", P=V, N=N, uv=np.array(uv), I=I, W=W, extra={"s": np.array(s)})


def tube(path, r, n=5):
    path = np.asarray(path); T_ = np.gradient(path, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); V, N, I = [], [], []
    for i, (p, t) in enumerate(zip(path, T_)):
        a = np.cross(t, [.3, 1, .2]); a /= np.linalg.norm(a); b = np.cross(t, a)
        for j in range(n):
            q = 2 * np.pi * j / n; m = a * np.cos(q) + b * np.sin(q); V.append(p + m * r); N.append(m)
            if i: o = (i - 1) * n; I += [[o + j, o + (j + 1) % n, o + n + j], [o + (j + 1) % n, o + n + (j + 1) % n, o + n + j]]
    return np.array(V), np.array(N), np.array(I)


def muzzle(S):
    """a light basket of wire over the nose, a strap behind the ears"""
    parts = []
    def ring(t, k, lift, up=None):
        c = np.array(hp(t, k, 0)); Q = []
        for a in np.linspace(0, np.pi, 13):
            d = np.array([HU[0] * np.cos(a), HU[1] * np.cos(a), np.sin(a)]); p = hit(S, c, d, .12); Q.append(p + d * lift)
        Q = np.array(Q); Q[[0, -1], 2] = 0; return Q
    R_ = [ring(.52, -.15, .010), ring(.66, -.155, .013), ring(.80, -.16, .015), ring(.93, -.155, .015)]
    front = np.array(hp(1.055, -.155, 0)); parts += [tube(q, .0027) for q in R_]
    small = np.array([front + np.array([HU[0] * np.cos(a), HU[1] * np.cos(a), np.sin(a)]) * .017 for a in np.linspace(0, np.pi, 9)]); small[[0, -1], 2] = 0; parts.append(tube(small, .0027))
    for j in (0, 3, 6, 9, 12): parts.append(tube(cr(np.array([q[j] for q in R_] + [small[int(round(j / 12 * 8))]]), 4), .0024))
    strap = []                                                                 # from the basket's top ring past the cheek to the nape
    for t, u, z in ((.52, -.17, .16), (.34, -.20, .22), (.16, -.20, .24), (.02, -.14, .20), (-.05, -.05, .13), (-.075, .0, 0.)):
        c = np.array(hp(t, -.16, 0)); d = np.array([*(np.array(hp(t, u)) - c[:2]), z * HL]); d /= np.linalg.norm(d); p = hit(S, c, d, .13); strap.append(p + d * .003)
    strap = cr(np.array(strap), 5); strap[-1, 2] = 0; V, N, I = [], [], []; T_ = np.gradient(strap, axis=0); G_ = S.grad(strap)
    for i in range(len(strap)):
        w = np.cross(G_[i], T_[i]); w /= np.linalg.norm(w)
        for a in (-1, 1): V.append(strap[i] + w * a * .0085); N.append(G_[i])
        if i: o = 2 * i - 2; I += [[o, o + 1, o + 2], [o + 1, o + 3, o + 2]]
    parts.append((np.array(V), np.array(N), np.array(I))); V, N, I, o = [], [], [], 0
    for a, b, c in parts: V.append(a); N.append(b); I.append(c + o); o += len(a)
    V, N, I = turnout(np.vstack(V), np.vstack(N), np.vstack(I)); V[:, 2] = np.maximum(V[:, 2], 0); W = np.zeros((len(V), NB)); W[:, HEAD_] = 1
    return dict(nm="muzzle", P=V, N=N, uv=np.zeros((len(V), 2)), I=I, W=W)


if __name__ == "__main__":
    import sys; views(body(float(sys.argv[2]) if len(sys.argv) > 2 else .004), sys.argv[1])
