"""tools/sculpt/horse.py: the horse's body (a fit riding horse, 1 = its height at the withers)."""
import sys, numpy as np
from solid import *

def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


A50 = np.radians(51); HX, HU = np.array([np.cos(A50), -np.sin(A50)]), np.array([np.sin(A50), np.cos(A50)])
POLL, HL = np.array([.668, 1.275]), .405
def nk(x, y):
    """the neck was drawn longer than it is: slide a point of it back towards the withers"""
    f = np.clip(((x - .42) * .673 + (y - .90) * .740) / .446, 0, 1); return (x - .060 * f, y - .063 * f)
def onhead(x, y, a=-.09, b=.08):
    """0 on the neck, 1 on the head"""
    t, v = ((x - POLL[0]) * HX[0] + (y - POLL[1]) * HX[1]) / HL, ((x - POLL[0]) * HU[0] + (y - POLL[1]) * HU[1]) / HL; return ss(a, b, t - 1.9 * np.maximum(0, -v - .30)) * (y > .85) * (x > .50)
def hp(t, u, z=None):
    """a point of the head: t along it from the poll, u above its line, in head lengths"""
    p = POLL + (HX * t + HU * u) * HL
    return [p[0], p[1]] if z is None else [p[0], p[1], z * HL]

TRUNK = [  # xt yt  xb yb  w f nt nb
 [-.462, .910, -.456, .760, .070, .5, 2, 2],
 [-.448, .948, -.440, .670, .108, .55, 1.9, 2],
 [-.425, .976, -.415, .600, .138, .62, 1.85, 2],
 [-.345, 1.006, -.34, .572, .153, .70, 1.85, 2.2],
 [-.25, 1.006, -.24, .560, .150, .70, 1.8, 2.2],
 [-.16, .986, -.15, .545, .145, .50, 1.9, 2.1],
 [-.05, .966, -.05, .518, .160, .47, 2.0, 2.1],
 [.05, .956, .05, .497, .164, .46, 1.95, 2.1],
 [.14, .962, .14, .488, .154, .46, 1.7, 2.1],
 [.215, .985, .225, .492, .139, .45, 1.5, 2.1],
 [.275, 1.000, .305, .514, .124, .44, 1.42, 2.2],
 [.335, 1.003, .385, .560, .112, .44, 1.5, 2.3],
 [.400, 1.032, .452, .632, .101, .45, 1.65, 2.3],
 [.458, 1.088, .500, .718, .087, .47, 1.85, 2.1],
 [.512, 1.150, .538, .800, .074, .48, 1.9, 2],
 [.562, 1.207, .568, .880, .064, .50, 1.9, 2],
 [.610, 1.250, .588, .950, .056, .52, 1.9, 2],
 [.658, 1.278, .592, 1.026, .051, .53, 2, 2],
 [.690, 1.272, .604, 1.092, .044, .53, 2, 2],
]
HEAD = [  # t, top, bottom, half width, f, nt, nb  (in head lengths)
 [-.03, -.01, -.33, .085, .60, 2.0, 2.0],
 [.06, .040, -.40, .125, .66, 2.0, 2.0],
 [.17, .055, -.440, .158, .74, 2.2, 1.9],
 [.28, .046, -.425, .165, .80, 2.6, 1.8],
 [.40, .022, -.360, .140, .78, 2.6, 1.9],
 [.52, .004, -.295, .112, .72, 2.4, 2.0],
 [.64, -.006, -.250, .092, .64, 2.2, 2.0],
 [.76, -.014, -.238, .082, .56, 2.2, 2.1],
 [.86, -.022, -.245, .084, .50, 2.2, 2.2],
 [.94, -.046, -.242, .080, .50, 2.1, 2.2],
 [1.0, -.100, -.205, .056, .50, 2.0, 2.0],
]
FORE = [  # y front back w zc n
 [.70, .400, .215, .050, .088, 2],
 [.64, .402, .200, .058, .090, 2],
 [.585, .386, .204, .054, .091, 2],
 [.53, .366, .222, .0475, .092, 2.1],
 [.47, .3515, .2425, .0405, .091, 2.1],
 [.41, .340, .259, .0330, .090, 2.1],
 [.36, .3310, .2660, .0275, .089, 2.2],
 [.33, .3305, .2650, .0280, .088, 2.5],
 [.305, .3325, .2630, .0300, .088, 2.7],
 [.28, .3300, .2670, .0285, .088, 2.6],
 [.255, .3215, .2705, .0215, .088, 2.3],
 [.21, .3165, .2720, .0172, .088, 2.2],
 [.16, .3165, .2720, .0172, .088, 2.2],
 [.132, .3205, .2670, .0212, .088, 2.2],
 [.112, .3255, .2620, .0245, .088, 2.2],
 [.095, .3275, .2670, .0222, .088, 2.2],
 [.077, .3345, .2810, .0192, .088, 2.2],
 [.061, .3480, .2935, .0205, .088, 2.2],
 [.049, .3620, .2990, .0275, .088, 2.1],
]
HIND = [
 [.80, -.200, -.470, .052, .088, 2],
 [.72, -.190, -.486, .060, .092, 2],
 [.65, -.182, -.490, .057, .095, 2],
 [.59, -.186, -.482, .049, .097, 2],
 [.53, -.222, -.474, .040, .097, 2],
 [.47, -.290, -.468, .0335, .096, 2.1],
 [.425, -.341, -.476, .0275, .095, 2.1],
 [.39, -.375, -.492, .0255, .095, 2.2],
 [.36, -.389, -.489, .0275, .094, 2.4],
 [.33, -.395, -.470, .0290, .094, 2.6],
 [.30, -.397, -.456, .0265, .094, 2.5],
 [.265, -.3985, -.448, .0208, .094, 2.3],
 [.20, -.3985, -.4445, .0182, .094, 2.2],
 [.155, -.397, -.4450, .0186, .094, 2.2],
 [.128, -.393, -.4510, .0230, .094, 2.2],
 [.108, -.390, -.4540, .0245, .094, 2.2],
 [.090, -.386, -.4460, .0218, .094, 2.2],
 [.074, -.379, -.4330, .0190, .094, 2.2],
 [.060, -.368, -.4220, .0208, .094, 2.2],
 [.049, -.354, -.4155, .0270, .094, 2.1],
]
EYE, EYER = np.array(hp(.298, -.083)), .0150
HEADBOX, HEADAT = ((.49, .84, 0), (.97, 1.36, .10)), [.77, 1.125, 0]
# the hoof: coronet to ground
HOOF_F = [[.052, .364, .3005, .0280, .088, 2.1], [.030, .382, .3000, .0345, .088, 2.15], [.0, .404, .3040, .0410, .088, 2.2]]
HOOF_H = [[.052, -.352, -.4165, .0275, .094, 2.0], [.030, -.337, -.4160, .0330, .094, 2.05], [.0, -.318, -.4110, .0385, .094, 2.1]]




def body(h=.004, lo=(-.56, -.004, 0), hi=(1.03, 1.42, .21)):
    G = Grid(lo, hi, h)
    add = lambda f, k=.02, op="add": G.put(f[0], f[1], f[2], k, op) if isinstance(f, tuple) else G.put(f, *f.bounds(), k, op)
    add(Sweep(TRUNK, 5, cap=.55), .001)
    # ---- the legs into it
    add(Column(HIND), .050); add(Column(FORE), .040)
    S, C = G.swell, G.cord
    # ---- the quarters
    S(-.33, .925, [.130, .075, .05], .008, 6, .03)                             # gluteus
    S(-.372, .745, [.170, .062, .045], .010, 104, .022)                        # biceps femoris
    S(-.462, .770, [.150, .034, .035], .008, 84, .014)                         # semitendinosus, down the back of him
    C([(-.415, .93), (-.432, .82), (-.428, .70), (-.405, .60)], .011, .0032, .016, True)      # the line between the two
    S(-.240, .745, [.150, .048, .04], .009, 100, .022)                         # quadriceps, tensor of the fascia
    S(-.213, .925, [.060, .036, .020], .005, 35, .045)                          # point of the hip
    S(-.200, .592, [.034, .030, .022], .008, 80, .02)                          # stifle, the knee cap
    S(-.312, .520, [.100, .032, .022], .006, 52, .014)                         # gaskin
    S(-.395, .505, [.085, .022, .018], .005, 78, .012)
    C([(-.440, .50), (-.466, .44), (-.484, .39)], [.012, .0085, .0115], [.002, .003, .004], .010)          # Achilles tendon
    add(rope([[-.485, .392, .094], [-.476, .34, .094], [-.456, .28, .094]], [.0125, .0105, .008]), .008)     # point of the hock and the border under it
    add(lump([-.398, .335, .082], [.016, .026, .016], 0), .010)                # hock, inside
    add(lump([-.398, .352, .110], [.014, .020, .013], 0), .009)
    add(rope([[-.402, .30, .093], [-.404, .22, .094], [-.402, .15, .094]], [.012, .0095, .011]), .006)     # cannon bone
    add(rope([[-.437, .29, .094], [-.4395, .20, .094], [-.440, .145, .094]], [.0075, .0068, .0085]), .005)  # flexor tendons
    # ---- trunk
    S(.02, .72, [.21, .15, .05], .006, 0, .05)                                 # spring of the ribs
    S(-.175, .80, [.085, .060, .05], .018, 65, .05, True)                      # hollow of the flank
    C([(-.150, .625), (-.200, .628)], [.014, .018], .010, .03)                 # the fold to the stifle
    C([(.16, .575), (.02, .625), (-.12, .705)], .020, .0010, .04)             # the edge of the belly's muscle
    S(.170, .60, [.070, .035, .03], .010, 40, .03, True)                       # behind the elbow
    # ---- the shoulder and the arm
    S(.305, .800, [.155, .040, .03], .0045, -60, .03)                          # before the blade's spine
    S(.252, .775, [.140, .044, .03], .0045, -62, .03)                          # behind it
    C([(.235, .925), (.290, .82), (.350, .705)], .009, .0022, .014, True)       # between: the spine itself
    S(.400, .695, [.056, .046, .035], .008, 60, .03)                          # point of the shoulder
    S(.262, .668, [.110, .062, .035], .009, -42, .022)                         # triceps, long head
    S(.312, .632, [.070, .032, .025], .007, -30, .012)                         # and the side head
    C([(.205, .745), (.250, .70), (.330, .66), (.385, .625)], .009, .0022, .016, True)
    add(lump([.210, .580, .098], [.022, .026, .020], 0), .014)                 # point of the elbow
    add(lump([.425, .665, .042], [.040, .075, .040], 15), .036)                # breast
    add(lump([.360, .580, .050], [.070, .040, .030], 20), .024)
    S(.326, .485, [.080, .020, .018], .006, 97, .010)                          # forearm: extensors
    S(.300, .490, [.075, .015, .014], .004, 94, .008)
    S(.262, .490, [.085, .022, .020], .005, 82, .010)                          # and flexors
    add(lump([.300, .480, .066], [.080, .030, .013], 92), .012)
    add(lump([.2665, .318, .088], [.011, .020, .012], -8), .008)               # the bone behind the knee
    add(lump([.318, .325, .100], [.012, .018, .010], 0), .007); add(lump([.318, .325, .076], [.012, .018, .010], 0), .007)
    add(lump([.318, .288, .100], [.013, .012, .010], 0), .007); add(lump([.318, .288, .076], [.013, .012, .010], 0), .007)
    add(rope([[.309, .27, .088], [.3085, .20, .088], [.310, .14, .088]], [.0125, .0105, .012]), .006)
    add(rope([[.279, .27, .088], [.2765, .20, .088], [.2745, .145, .088]], [.0078, .0068, .0088]), .005)
    for x, y, z in ((.268, .110, .0980), (.268, .110, .0780), (-.4475, .118, .1040), (-.4475, .118, .0840)):
        add(lump([x, y, z], [.0095, .0125, .0085]), .008)                      # sesamoids
    # ---- the neck
    C([(.350, .925), (.455, 1.020), (.550, 1.120), (.625, 1.195)], [.040, .036, .030, .022], .007, .022)      # splenius
    C([(.425, .775), (.490, .895), (.545, .990), (.592, 1.075)], [.032, .030, .026, .018], .009, .016)       # brachiocephalic
    C([(.462, .755), (.512, .850), (.548, .935), (.574, 1.010)], [.012, .011, .010, .008], .007, .012, True)  # jugular groove
    add(rope([[.482, .745, .014], [.545, .865, .012], [.580, .965, .010]], [.024, .022, .020]), .018)        # windpipe
    S(.345, .880, [.100, .024, .02], .008, -58, .024, True)                    # before the blade
    G.soften(.0095, lambda x, y: ss(.60, .72, y) * (1 - onhead(x, y)))
    # ---- the head
    rows = [[*hp(q[0], q[1]), *hp(q[0], q[2]), q[3] * HL, q[4], q[5], q[6]] for q in HEAD]
    add(Sweep(rows, 5, cap=.55), .030)
    # the gullet: up from the windpipe, in between the two halves of the jaw (or their back ends leave a ledge there)
    add(rope([[.572, .985, 0], [.592, 1.050, 0], [.628, 1.092, 0], [.676, 1.112, 0]], [.022, .026, .029, .022]), .030)
    G.soften(.0100, lambda x, y: ss(.095, .035, np.hypot(x - .625, y - 1.085)))
    H = lambda t, u, r, rise, rot=0., k=.016, cut=False: S(*hp(t, u), np.array(r) * HL, rise * HL, -51 + rot, k, cut)
    R = lambda P, r, rise, k=.012, cut=False: C([hp(*p) for p in P], np.array(r) * HL, np.array(rise) * HL, k, cut)
    H(.235, -.265, [.150, .160, .08], .026, 0, .014)                           # the great round cheek
    H(.270, -.022, [.095, .045, .05], .009, -4, .024)                          # brow over the eye
    H(.305, -.090, [.100, .085, .06], .009, 0, .026)                           # the socket
    R([(.37, -.150), (.47, -.168), (.60, -.170)], [.036, .030, .024], [.012, .010, .003], .018)          # crest of the face
    H(.160, -.010, [.055, .034, .03], .014, -10, .022, True)                    # hollow over the eye
    H(.54, -.085, [.150, .055, .05], .007, 0, .024, True)                      # flat below it
    H(.075, -.30, [.045, .110, .05], .020, 15, .014, True)                     # behind the jaw
    H(.890, -.085, [.080, .066, .05], .034, 6, .012)                           # nostril wing
    H(.955, -.120, [.050, .055, .05], .010, 0, .014)                           # upper lip
    add(lump(hp(.905, -.222, .028), np.array([.066, .036, .046]) * HL, -51), .014)      # lower lip, chin
    add(lump(hp(.825, -.244, .0), np.array([.060, .032, .050]) * HL, -45), .012)
    H(.905, -.074, [.042, .024, .05], .040, 30, .005, True)                    # nostril
    R([(.885, -.112), (.915, -.110), (.938, -.088), (.930, -.058)], .010, .006, .005)   # its rim
    R([(.985, -.162), (.93, -.165), (.86, -.172), (.80, -.180)], [.006, .006, .005, .004], [.0045, .0045, .004, .002], .004, True)      # mouth
    # the eye's bed and the lids over and under it
    z = G.skin(*EYE)[0]; c = np.array([*EYE, z - .0088]); G.eye = c
    add(lump(c, [EYER + .0040] * 3), .010)
    R([(.225, -.085), (.255, -.040), (.300, -.026), (.342, -.046), (.366, -.090)], .012, [.002, .007, .008, .006, .002], .008)       # the upper lid, thick
    R([(.222, -.066), (.258, -.012), (.308, -.002), (.356, -.026)], .010, .0045, .010, True)      # and the fold over it
    R([(.245, -.128), (.300, -.146), (.355, -.122)], .012, .003, .010, True)                      # under the lower one
    ax = HX * np.cos(.16) + HU * np.sin(.16); ay = np.array([-ax[1], ax[0]]); L, up, dn = .0170, .0098, .0076
    def slit(X, Y, Z):
        u, v = (X - c[0]) * ax[0] + (Y - c[1]) * ax[1], (X - c[0]) * ay[0] + (Y - c[1]) * ay[1]; r1, r2 = (L * L + up * up) / (2 * up), (L * L + dn * dn) / (2 * dn)
        return smax(np.maximum(np.hypot(u, v + r1 - up) - r1, np.hypot(u, v - r2 + dn) - r2), c[2] + .002 - Z, .001)
    G.put(slit, c - .03, c + .03, .0016, "cut")
    # ---- the feet
    add(Column(HOOF_F, 4), .004); add(Column(HOOF_H, 4), .004)
    return G


# ---- what a grid is too coarse for: laid in the baked normals. Veins, tendons' edges, skin folds.
def fine():
    V = []; vein = lambda P, r, up=1.: V.append((P, r, up))
    vein([(.505, .945), (.532, 1.0), (.562, 1.055)], .005, .3)
    vein([hp(.53, -.27), hp(.50, -.20), hp(.56, -.13), hp(.50, -.06)], .0022, .45)      # the vein of the face
    vein([hp(.56, -.13), hp(.66, -.10), hp(.74, -.12)], .0018, .45)
    vein([(.30, .60), (.316, .54), (.300, .47), (.292, .40), (.300, .35)], .0024, .35)       # the arm's
    vein([(.13, .60), (.02, .575), (-.08, .60), (-.15, .64)], .0030, .45)                    # the spur vein along the belly
    vein([(.13, .60), (.18, .66), (.19, .72)], .0026, .7)
    vein([(-.05, .585), (-.02, .63), (.03, .665)], .0018, .7)
    vein([(-.265, .60), (-.30, .54), (-.345, .47), (-.385, .40), (-.392, .33)], .0026, .4)  # and the leg's
    vein([(-.235, .66), (-.262, .60)], .002, .7)
    return V


# ================================================================ how it moves: bones (city/wildlife/beast_kit.js BONE), right side
PELVIS, LOIN, CHEST, N0, N1, N2, HEAD_, JAW, EARR, T0 = 0, 1, 2, 3, 4, 5, 6, 7, 9, 10
FR, HR = (19, 20, 21, 22, 23), (28, 29, 30, 31); NB = 33
HIP, STIFLE, HOCK, FETH = (-.335, .80), (-.25, .575), (-.432, .345), (-.420, .112)
BLADE, SHO, ELB, KNEE, FETF = (.245, .93), (.395, .675), (.265, .570), (.300, .305), (.297, .110)
NECK = [(.405, .805), nk(.515, .985), nk(.625, 1.115), nk(.722, 1.228)]              # n0 n1 n2 head
TRIS = (13000, 2600)


def mix(W, i, f): W *= (1 - f)[:, None]; W[:, i] += f
def mixw(W, V, f): W *= (1 - f)[:, None]; W += V * f[:, None]
def seg(P, a, b, r):
    a, b = np.array(a), np.array(b); e = b - a; t = np.clip(((P[:, :2] - a) @ e) / (e @ e), 0, 1); return ss(1, .25, np.hypot(*(P[:, :2] - a - t[:, None] * e).T) / r)
_tr = Sweep(TRUNK, 4); _hi, _fo = Column(HIND), Column(FORE)
def dist(s, P):
    X = P[:, 0].astype(float)[:, None, None]; out = np.zeros(len(P))
    if isinstance(s, Column):
        f, b, w, c, n = s.at(np.clip(P[:, 1], s.R[0, 0], s.R[-1, 0])); a = (f - b) / 2; d = section(P[:, 0] - (f + b) / 2, P[:, 2] - c, a, a, w, n, n); e = np.maximum(s.R[0, 0] - P[:, 1], P[:, 1] - s.R[-1, 0]); return np.where(e > 0, np.hypot(np.maximum(d, 0), e), d)
    return s(X, P[:, 1][:, None, None], P[:, 2][:, None, None]).ravel()


def weights(P):
    x, y, z = P.T; W = np.zeros((len(P), NB)); W[:, PELVIS] = 1
    mix(W, LOIN, ss(-.34, -.10, x)); mix(W, CHEST, ss(-.02, .20, x))
    # the neck: how far along its line
    A = np.array(NECK); d = np.diff(A, axis=0); L = np.hypot(*d.T); acc = np.r_[0, np.cumsum(L)]; best = np.full(len(P), 1e9); u = np.zeros(len(P))
    for i in range(3):
        t = ((P[:, :2] - A[i]) @ d[i]) / L[i] ** 2; t = np.clip(t, -9 if i == 0 else 0, 9 if i == 2 else 1); q = np.hypot(*(P[:, :2] - A[i] - t[:, None] * d[i]).T); m = q < best; best[m] = q[m]; u[m] = acc[i] + t[m] * L[i]
    on = ss(.14, .30, x)
    mix(W, N0, on * ss(-.075, .06, u)); mix(W, N1, ss(acc[1] - .06, acc[1] + .05, u) * on); mix(W, N2, ss(acc[2] - .055, acc[2] + .05, u) * on)
    # the head past the throat
    t = ((x - POLL[0]) * HX[0] + (y - POLL[1]) * HX[1]) / HL; v = ((x - POLL[0]) * HU[0] + (y - POLL[1]) * HU[1]) / HL
    # under the throat the skin is the upper neck's right up to the jaw: what the head carried of it swung out as a corner when he stretched
    lowr = ss(-.20, -.42, v); tt = t - 1.9 * np.maximum(0, -v - .30); at = ss(.85, .87, y) * ss(.50, .52, x)
    mix(W, N2, lowr * ss(-.50, -.08, tt) * at); hd = ss(-.20 + .17 * lowr, .15 - .01 * lowr, tt) * (y > .85) * (x > .50); mix(W, HEAD_, hd)
    lip = -.168 - .02 * np.clip((.9 - t) / .5, 0, 1); low = ss(.012, -.012, v - lip) * ss(.62, .80, t); back = ss(-.24, -.33, v) * ss(.16, .34, t) * (1 - ss(.62, .80, t))
    mix(W, JAW, np.maximum(low, back) * (hd > .5))
    # the hind leg: thigh from the hip, then down it
    dt, dh, df = dist(_tr, P), dist(_hi, P), dist(_fo, P)
    th = np.maximum(ss(-.05, .05, dt - dh) * ss(.92, .72, y), np.maximum(ss(.50, .47, y), ss(.60, .53, y) * ss(.022, .055, z) * ss(.05, .01, dh))) * (x < -.12); th *= 1 - .65 * ss(-.41, -.48, x) * ss(.60, .74, y); th = np.maximum(th, seg(P, (-.36, .77), (-.27, .60), .16) * .9 * (x < -.1) * ss(.02, .06, z))
    V = np.zeros_like(W); V[:, HR[0]] = 1
    # across the bent joints the line between two bones is the joint's own crease
    def cut(j, n, r): return ss(-r, r, (P[:, :2] - np.array(j)) @ (np.array(n) / np.hypot(*n)))
    mix(V, HR[1], cut(STIFLE, (-.35, -1), .055)); mix(V, HR[2], cut(HOCK, (.35, -1), .030)); mix(V, HR[3], cut(FETH, (.15, -1), .016)); mixw(W, V, th)
    # the foreleg: the blade slides under the skin, the arm swings
    bl = seg(P, BLADE, SHO, .15) * .85 * ss(.03, .07, z) * (x > .1); mix(W, FR[0], bl)
    ar = np.maximum(ss(-.045, .045, dt - df) * ss(.76, .62, y), np.maximum(ss(.475, .45, y), ss(.555, .50, y) * ss(.022, .050, z) * ss(.05, .01, df))) * (x > .12); ar = np.maximum(ar, seg(P, SHO, ELB, .095) * ss(.05, .09, z) * .95 * (x > .1))
    V = np.zeros_like(W); V[:, FR[1]] = 1
    mix(V, FR[2], cut(ELB, (.2, -1), .045)); mix(V, FR[3], cut(KNEE, (0, -1), .026)); mix(V, FR[4], cut(FETF, (.15, -1), .016)); mixw(W, V, ar)
    # the croup by the tail
    mix(W, T0, ss(.05, .01, np.hypot(x + .47, y - .90)) * .35)
    return W


def density(p):
    x, y = p[:, 0], p[:, 1]; hd = onhead(x, y); e = np.hypot(x - EYE[0], y - EYE[1]); return .35 + 3. * ss(.05, .02, e) + 1.3 * hd + .7 * ss(.42, .30, y) + .5 * ss(.10, .04, y) + .25 * ss(.12, .3, x)
def magnify(p):
    """the head and the feet get more of the picture"""
    q = p.copy(); t = ((p[:, 0] - POLL[0]) * HX[0] + (p[:, 1] - POLL[1]) * HX[1]) / HL; hd = ss(-.35, .15, t) * ss(.80, .95, p[:, 1]); q = q + (q - np.array([.62, 1.14, 0])) * (hd * .75)[:, None]; return q


def head_tv(P): d = P[:, :2] - POLL; return (d @ HX) / HL, (d @ HU) / HL


def points(P):
    """where a bay is black: legs, lips, ear rims"""
    x, y, z = P.T; t, v = head_tv(P); hd = onhead(x, y) > .5
    leg = np.where(x > .05, ss(.47, .33, y), ss(.50, .36, y + .12 * ss(-.47, -.42, x) * 0)); return np.where(hd, ss(.70, .97, t) * .9, leg * (y < .6))
def bare(P):
    """thin dark skin: muzzle, round the eye, under the tail; and horn: the hoof"""
    x, y, z = P.T; t, v = head_tv(P); hd = onhead(x, y) > .5; e = np.hypot((t - .298) / .062, (v + .083) / .042)
    m = np.maximum(ss(.80, 1.0, t + .25 * np.clip(-.1 - v, 0, .2)), ss(1.0, .86, e) * .8); hoof = ss(.0535, .0495, y - .10 * np.where(x > 0, (x - .335), (x + .385)))
    return np.where(hd, m, hoof)


# ================================================================ ears, eyes, hair
def tube(pts, wid, thick, nrm, seg=1): pass
def extras(S):
    out = []
    # ---- the ear: a leaf rolled into a cup, its opening forward and out
    b = np.array(hp(.045, -.045, .118)); up = np.array([.10, 1, .10]); up /= np.linalg.norm(up); fc = np.array([.86, -.05, .50]); fc -= up * (fc @ up); fc /= np.linalg.norm(fc); sd = np.cross(up, fc); L, Wd = .140, .0265
    prof = lambda s: np.interp(s, [0, .12, .35, .6, .8, .93, 1], [.60, .84, 1, .92, .64, .36, .02]); V, NN, T, F_ = [], [], [], []
    nS, nA = 11, 9
    for side in (0, 1):                                                         # outside, inside
        o = len(V)
        for i in range(nS):
            s = i / (nS - 1); w = Wd * prof(s); c = b + up * (L * s) + fc * (.010 * np.sin(s * 2.6) - .004) - np.array([0, 0, .016]) * max(0, s - .55) ** 1.5 * 2
            for j in range(nA):
                a = (-1 + 2 * j / (nA - 1)) * np.interp(s, [0, .2, .5, .8, 1], [2.95, 2.75, 2.35, 1.9, 1.5]); r = w * (1 if side == 0 else .86); q = sd * np.sin(a) * r - fc * np.cos(a) * r * .72 + fc * w * .25
                V.append(c + q); m = sd * np.sin(a) - fc * np.cos(a) * 1.2; m /= np.linalg.norm(m); NN.append(m if side == 0 else -m); T.append([j / (nA - 1), s * .5 + .5 * side])
        for i in range(nS - 1):
            for j in range(nA - 1):
                a, c_, d, e = o + i * nA + j, o + i * nA + j + 1, o + (i + 1) * nA + j, o + (i + 1) * nA + j + 1
                F_ += [[a, c_, d], [c_, e, d]] if side == 0 else [[a, d, c_], [c_, d, e]]
    W = np.zeros((len(V), NB)); s = np.array(T)[:, 1] % .5 * 2; s = np.tile(np.repeat(np.linspace(0, 1, nS), nA), 2); W[:, EARR] = ss(0, .2, s); W[:, HEAD_] = 1 - W[:, EARR]
    V, NN, F_ = np.array(V), np.array(NN), np.array(F_); fn = np.cross(V[F_[:, 1]] - V[F_[:, 0]], V[F_[:, 2]] - V[F_[:, 0]]); fl = np.einsum("ij,ij->i", fn, NN[F_].mean(1)) < 0; F_[fl] = F_[fl][:, ::-1]
    out.append(dict(nm="ear", P=V, N=NN, uv=np.array(T), I=F_, W=W))
    # ---- the eyeball, set in its bed
    c3, r = S.eye, EYER; say = print; say("eye at", c3.round(4)); V, T, F_ = [], [], []; ax = np.array([.22, .10, 1]); ax /= np.linalg.norm(ax); h1 = np.cross([0, 1, 0], ax); h1 /= np.linalg.norm(h1); h2 = np.cross(ax, h1); nR, nA = 7, 16
    for i in range(nR + 1):
        a = i / nR * 1.75
        for j in range(nA): q = 2 * np.pi * j / nA; V.append(ax * np.cos(a) + (h1 * np.cos(q) + h2 * np.sin(q)) * np.sin(a)); T.append([.5 + .5 * np.cos(q) * i / nR, .5 + .5 * np.sin(q) * i / nR])
    for i in range(nR):
        for j in range(nA): a, b_, d, e = i * nA + j, i * nA + (j + 1) % nA, (i + 1) * nA + j, (i + 1) * nA + (j + 1) % nA; F_ += [[a, d, b_], [b_, d, e]]
    NN = np.array(V); V = c3 + NN * r; F_ = np.array(F_); fn = np.cross(V[F_[:, 1]] - V[F_[:, 0]], V[F_[:, 2]] - V[F_[:, 0]]); fl = np.einsum("ij,ij->i", fn, NN[F_].mean(1)) < 0; F_[fl] = F_[fl][:, ::-1]
    W = np.zeros((len(V), NB)); W[:, HEAD_] = 1; out.append(dict(nm="eye", P=V, N=NN, uv=np.array(T), I=F_, W=W, centre=c3.round(5).tolist(), r=r))
    return out + hair(S)


def ribbon(path, wid, face, u0, u1, bend=0.):
    """a lock: a strip along a path, turned to face `face`, slightly folded"""
    path = np.asarray(path); n = len(path); T_ = np.gradient(path, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); f = np.asarray(face, float); f = np.broadcast_to(f, path.shape).copy()
    f -= T_ * (f * T_).sum(1, keepdims=True); f /= np.maximum(1e-9, np.linalg.norm(f, axis=1, keepdims=True)); s = np.cross(f, T_); V, N, uv, I, sway = [], [], [], [], []
    for i in range(n):
        k = i / (n - 1); w = wid[i] if np.ndim(wid) else wid
        for j, a in enumerate((-1, 0, 1)): V.append(path[i] + s[i] * a * w / 2 - f[i] * abs(a) * w * bend); m = f[i] + s[i] * a * .55; N.append(m / np.linalg.norm(m)); uv.append([u0 + (u1 - u0) * (j / 2), 1 - k]); sway.append(k)
        if i: a = (i - 1) * 3; I += [[a, a + 1, a + 3], [a + 1, a + 4, a + 3], [a + 1, a + 2, a + 4], [a + 2, a + 5, a + 4]]
    return np.array(V), np.array(N), np.array(uv), np.array(I), np.array(sway)


def hair(S):
    rng = np.random.default_rng(7); out = []; CELLS = 4
    def gather(name, L, W_of, extra=None):
        V = np.vstack([l[0] for l in L]); N = np.vstack([l[1] for l in L]); uv = np.vstack([l[2] for l in L]); sw = np.concatenate([l[4] for l in L]); I = []; o = 0
        for l in L: I.append(l[3] + o); o += len(l[0])
        W = W_of(V, L); root = np.concatenate([np.full(len(l[0]), l[5]) for l in L]); out.append(dict(nm=name, P=V, N=N, uv=uv, I=np.vstack(I), W=W, whole=True, lock=len(L[0][3]), extra={"s": np.column_stack([sw, root])}))
    # ---- the mane: from the poll to the withers, thrown to the right, lying on the neck
    crest = cr(np.array([nk(*q) for q in [[.735, 1.352], [.70, 1.342], [.655, 1.302], [.590, 1.236], [.520, 1.157], [.450, 1.077], [.385, 1.020], [.325, 1.000]]]), 12); L = []; n = len(crest)
    lay = []
    for layer, (cnt, ln, lift) in enumerate(((34, .150, .010), (30, .185, .016), (20, .120, .022))):
        for i in range(cnt):
            f = (i + rng.uniform(.2, .8)) / cnt; r = crest[int(f * (n - 1))]; tap = np.interp(f, [0, .08, .3, .75, 1], [.75, .95, 1, .85, .45]); len_ = ln * tap * rng.uniform(.85, 1.12)
            side = 1 if rng.random() < .93 else -1; p = np.array([r[0], r[1] - .002, 0.]); path = [p + [0, -.004, 0]]; step = len_ / 6; d = np.array([rng.uniform(-.10, .06), .55 - .1 * layer, side * .85]); d /= np.linalg.norm(d)
            for k in range(6):
                p = p + d * step; q = p[None].copy(); g = S.grad(q)[0]; dd = S(q)[0]; want = lift * (.45 + .55 * min(1, (k + 1) / 2))
                if side < 0: g = g * [1, 1, 1]
                if dd < want: p = p + g * (want - dd)
                path.append(p.copy()); d = d * .35 + np.array([-.10 + rng.uniform(-.05, .05), -1, side * -.12]) * .65; d /= np.linalg.norm(d)
            wd = .038 * tap * np.array([.75, 1, 1.05, 1, .95, .85, .7]); face = np.array([S.grad(q[None])[0] for q in np.array(path)]); face[0] = [0, .8, side * .6]; c = rng.integers(CELLS) / CELLS; L.append((*ribbon(path, wd, face, c, c + 1 / CELLS, .10), f))
    # the forelock, down between the ears over the brow
    for i in range(9):
        a = (i - 4) / 4; p = np.array([*(POLL + [.014 + .004 * abs(a), .014]), a * .014]); d = np.array([.75, .35, a * .5]); path = [p.copy()]; ln = .165 * (1 - .25 * abs(a)) * rng.uniform(.85, 1.1)
        for k in range(6):
            p = p + d / np.linalg.norm(d) * ln / 6; q = p[None].copy(); dd = S(q)[0]
            if dd < .007: p = p + S.grad(q)[0] * (.007 - dd)
            path.append(p.copy()); d = d * .3 + np.array([HX[0] * .9, HX[1] - .15, a * .10]) * .7
        c = rng.integers(CELLS) / CELLS; L.append((*ribbon(path, .034 * np.array([.8, 1, 1, .95, .85, .7, .5]), [HU[0], HU[1], a * .5], c, c + 1 / CELLS, .08), -1.))
    def wm(V, L):
        W = weights(np.column_stack([V[:, 0], V[:, 1], np.abs(V[:, 2])])); i = 0
        for l in L:
            m = len(l[0]); r = l[0][:3].mean(0); w = weights(np.array([[r[0], r[1], abs(r[2])]]))[0]; f = l[4][:, None] * .25
            W[i:i + m] = w * (1 - f) + W[i:i + m] * f if l[5] >= 0 else np.eye(NB)[HEAD_]; i += m
        W[:, FR[0]] = 0; W[:, FR[1]] = 0; W /= np.maximum(1e-6, W.sum(1, keepdims=True)); return W
    L = [l[:5] + (max(0., l[5]) if l[5] >= 0 else -1.,) for l in L]; gather("mane", L, wm)
    # ---- the tail: a dock with hair all round it, falling to the hocks
    dock = cr(np.array([[-.462, .925], [-.492, .905], [-.512, .845], [-.520, .770], [-.522, .69]]), 8); L = []; n = len(dock)
    for i in range(64):
        f = (i / 63) ** .8; r = dock[int(f * (n - 1))]; a = rng.uniform(-np.pi, np.pi) if i > 14 else (i / 14 - .5) * 2.4 + np.pi; rad = .016 * (1 - .5 * f); o = np.array([np.cos(a), 0, np.sin(a)])
        if o[0] > .3 and f < .5: o[0] *= -1
        p = np.array([r[0], r[1], 0]) + o * rad * .5; ln = np.interp(f, [0, .25, 1], [.34, .52, .46]) * rng.uniform(.85, 1.1); d = np.array([o[0] * .5 - .25, -.45, o[2] * .5]); path = [p.copy()]
        for k in range(8):
            p = p + d / np.linalg.norm(d) * ln / 8; path.append(p.copy()); spread_ = .10 * (1 - k / 8); d = d * .42 + np.array([o[0] * spread_ * .7 + .012, -1, o[2] * spread_ - p[2] * .8]) * .58
        c = rng.integers(CELLS) / CELLS; L.append((*ribbon(path, .040 * np.array([.55, .85, 1, 1.05, 1.05, 1, .95, .85, .65]), [o[0] - .15, .1, o[2]], c, c + 1 / CELLS, .10), f))
    def wt(V, L):
        t = np.clip((.925 - V[:, 1]) / .66, 0, 1) * 4 - .5; W = np.zeros((len(V), NB))
        for j in range(4): W[:, T0 + j] = np.clip(1 - np.abs(t - j), 0, 1)
        W[t < 0, T0] = 1; W[t > 3, T0 + 3] = 1; return W / W.sum(1, keepdims=True)
    gather("tail", L, wt)
    return out


if __name__ == "__main__":
    import time; t = time.time()
    if len(sys.argv) > 3: G = body(float(sys.argv[2]), (.55, .90, 0), (1.03, 1.42, .10)); views(G, sys.argv[1]); sys.exit()
    G = body(float(sys.argv[2]) if len(sys.argv) > 2 else .004)
    print("solid", G.n, round(time.time() - t, 1), "s"); views(G, sys.argv[1])
