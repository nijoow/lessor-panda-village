"""Walk and Run poses for v9.2: compact shoulders, coordinated Run arm swing, rump-anchored tail."""
import math
import numpy as np
from mathutils import Quaternion, Vector

V = Vector
TAU = math.tau
SIDES = (('L', -1), ('R', 1))


def smooth(x):
  x = max(0., min(1., x))
  return x * x * (3. - 2. * x)


def rot(x=0., y=0., z=0.):
  def axis(direction, degrees):
    return Quaternion(direction, math.radians(degrees))
  return axis((0, 0, 1), z) @ axis((0, 1, 0), y) @ axis((1, 0, 0), x)


class PoseCurve:
  """Cubic Hermite through authored poses; no overshoot on a monotone interval."""

  def __init__(self, keys, first=0., last=0.):
    self.x, self.y = map(np.asarray, zip(*keys))
    sec = np.diff(self.y) / np.diff(self.x)
    self.m = [first]
    for a, b in zip(sec, sec[1:]):
      self.m.append(2 * a * b / (a + b) if a * b > 0 else 0.)
    self.m.append(last)

  def __call__(self, t):
    i = int(np.clip(np.searchsorted(self.x, t) - 1, 0, len(self.x) - 2))
    h = self.x[i + 1] - self.x[i]
    f = np.clip((t - self.x[i]) / h, 0., 1.)
    return float(
      (1 - f) * (1 - f) * ((1 + 2 * f) * self.y[i] + f * h * self.m[i])
      + f * f * ((3 - 2 * f) * self.y[i + 1] + (f - 1) * h * self.m[i + 1])
    )


class PawPath:
  def __init__(self, sole, run, period, speed, duty):
    self.period, self.speed, self.duty = period, speed, duty
    self.angle = np.linspace(-32, 65, 501)
    radians = np.radians(self.angle)
    heights = sole[:, 1, None] * np.sin(radians) + sole[:, 2, None] * np.cos(radians)
    self.support = -heights.min(axis=0)
    self.roll = np.r_[0, -np.cumsum((self.support[:-1] + self.support[1:]) * .5 * np.diff(radians))]
    heel, toe = (-5., 34.) if run else (-15., 31.)
    self.heel, self.toe = heel, toe
    self.stance_pitch = PoseCurve([(0, heel), (.19, 0), (.47 if run else .58, 0), (.78, 18 if run else 10), (1, toe)])
    self.swing_pitch = PoseCurve([
      (0, toe), (.16, 36 if run else 27), (.37, 17 if run else 7),
      (.63, -4 if run else -8), (.82, -10 if run else -16), (1, heel),
    ])
    self.swing_clear = PoseCurve([
      (0, 0), (.15, .065 if run else .045), (.32, .121 if run else .077),
      (.55, .119 if run else .074), (.79, .066 if run else .044), (1, 0),
    ])
    travel = speed * period * duty + self.rolling(toe) - self.rolling(heel)
    front = -travel * .51
    back = front + travel
    self.front = front
    slope = speed * period * (1 - duty)
    self.forward = PoseCurve([
      (0, back), (.115, back + (.067 if run else .039)),
      (.31, back * (.82 if run else .52)), (.56, front * .38),
      (.82, front + .009), (.92, front - (.034 if run else .022)), (1, front),
    ], slope, slope)

  def rolling(self, angle):
    return float(np.interp(angle, self.angle, self.roll))

  def at(self, phase):
    if phase < self.duty:
      angle = self.stance_pitch(phase / self.duty)
      y = self.front + self.speed * self.period * phase + self.rolling(angle) - self.rolling(self.heel)
      clearance = 0.
    else:
      swing = (phase - self.duty) / (1 - self.duty)
      angle = self.swing_pitch(swing)
      y = self.forward(swing)
      clearance = self.swing_clear(swing)
    z = float(np.interp(angle, self.angle, self.support)) + clearance + .002
    return y, z, angle


def leg(bones, side, hip, target):
  suffix = '.' + side
  top = bones['thigh' + suffix].head_local
  knee0 = bones['shin' + suffix].head_local
  ankle0 = bones['foot' + suffix].head_local
  l1, l2 = (knee0 - top).length, (ankle0 - knee0).length
  line = target - hip
  distance = line.length
  direction = line.normalized()
  d = max(abs(l1 - l2) + .0001, min(l1 + l2 - .0001, distance))
  along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  bend = math.sqrt(max(.00001, l1 * l1 - along * along))
  pole = V((.045 if side == 'R' else -.045, -1, .012))
  pole = (pole - direction * pole.dot(direction)).normalized()
  knee = hip + direction * along + pole * bend
  ankle = hip + direction * d
  return (knee0 - top).rotation_difference(knee - hip), (ankle0 - knee0).rotation_difference(ankle - knee), knee, ankle


def make_frames(rig, parts, action, config, tail_offset=None):
  bones = rig.data.bones
  run = action == 'Run'
  end = config['frames']
  period = end / 100
  speed = config['speed']
  duty = config['stance']
  root = bones['pelvis'].head_local
  paths = {}
  for side, s in SIDES:
    ankle = bones['foot.' + side].head_local
    sole = np.array([
      list(v.co - ankle) for ob in (parts[5], parts[8]) for v in ob.data.vertices
      if v.co.z < .22 and s * v.co.x > .12
    ])
    paths[side] = PawPath(sole, run, period, speed, duty)
  bounce = PoseCurve([
    (0, -.030), (.21, -.084 if run else -.047),
    (.5, -.022 if run else .004), (.78, .071 if run else .022), (1, -.030),
  ], -.33 if run else -.16, -.33 if run else -.16)
  rem = rig['character'] == 'Remi'
  for f in range(end + 1):
    phase = (f / end) % 1
    theta = TAU * phase
    half = (phase * 2) % 1
    wave = math.sin(theta)
    lead = math.cos(theta)
    up = bounce(half)
    shift = V(((.060 if not run else .042) * math.sin(theta - .12), -.026 if run else -.006, up))
    pelvis = rot(4.3 if run else 1.2, -(2.8 if run else 2.1) * wave, -(8 if run else 5.8) * lead)
    pitch = (13.5 if run else 2.7) + (.95 if run else .56) * math.sin(2 * theta + .4)
    spine = rot(pitch, 2.1 * wave, (7.6 if run else 4.8) * math.cos(theta - .15))
    head = rot(
      (5.8 if run else .5) + (.85 if run else .42) * math.sin(2 * theta - .70),
      -.70 * math.sin(theta - .2),
      -1.4 * math.cos(theta + .03),
    )
    desired = {'root': rot(), 'pelvis': pelvis, 'spine': spine, 'head': head}
    translations = {'pelvis': shift}
    target = {}
    for side, s in SIDES:
      ph = (phase + (.5 if side == 'L' else 0)) % 1
      dy, z, angle = paths[side].at(ph)
      rest = bones['foot.' + side].head_local
      target[side] = (
        V((
          rest.x + s * (.039 if run else .017) * max(0, math.sin(math.pi * (ph - duty) / (1 - duty))) if ph > duty else rest.x,
          rest.y + dy,
          z,
        )),
        angle,
      )
    for side, s in SIDES:
      hip0 = bones['thigh.' + side].head_local
      h = root + pelvis @ (hip0 - root) + shift
      k = bones['shin.' + side].head_local
      a = bones['foot.' + side].head_local
      reach = (hip0 - k).length + (a - k).length - .006
      goal = target[side][0]
      horizontal = (h.x - goal.x) ** 2 + (h.y - goal.y) ** 2
      max_z = goal.z + math.sqrt(max(.001, reach ** 2 - horizontal))
      shift.z -= max(0., h.z - max_z)
    for side, s in SIDES:
      suf = '.' + side
      hip0 = bones['thigh' + suf].head_local
      hip = root + shift + pelvis @ (hip0 - root)
      goal, angle = target[side]
      upper, lower, knee, ankle = leg(bones, side, hip, goal)
      foot = rot(angle)
      desired.update({'thigh' + suf: upper, 'shin' + suf: lower, 'foot' + suf: foot})
      haunch = bones['haunch' + suf].head_local
      k0 = bones['shin' + suf].head_local
      a0 = bones['foot' + suf].head_local
      rigid_hip = root + shift + pelvis @ (haunch - root)
      stable = haunch + .46 * shift + .54 * (ankle - a0)
      bent = knee + upper @ (haunch - k0)
      control = stable.lerp(bent, .27 if run else .39)
      if run and not rem:
        ph = (phase + (.5 if side == 'L' else 0)) % 1
        control.z += .022 * smooth((ph - .37) / .21) * (1 - smooth((ph - .67) / .17))
      desired['haunch' + suf] = pelvis.slerp(upper, .20).slerp(foot, .41 if run else .18)
      translations['haunch' + suf] = pelvis.inverted() @ (control - rigid_hip)
      calf = bones['calf_coat' + suf].head_local
      calf_target = (control + desired['haunch' + suf] @ (calf - haunch)).lerp(knee, .55)
      desired['calf_coat' + suf] = desired['haunch' + suf].slerp(lower, .36)
      translations['calf_coat' + suf] = pelvis.inverted() @ (calf_target - (root + shift + pelvis @ (calf - root)))

      # Align Run arm phase with its 0.37 stance cycle for crisp counter-swing,
      # and keep clavicle flare small so lowered shoulders stay tucked under the cheeks.
      arm_phase = theta + .30 if run else theta - .12
      fore_phase = theta + .06 if run else theta - .38
      paw_phase = theta - .03 if run else theta - .47
      shoulder = s * (39 if run else 23.0) * math.cos(arm_phase)
      fore_swing = s * (37 if run else 22.5) * math.cos(fore_phase)
      flex = (24 if run else 6) + (8 if run else 4) * (.5 - .5 * s * math.cos(arm_phase - .07))
      spread = (8.8 if run else 4.6) + 2.2 * abs(math.cos(arm_phase))
      desired['clavicle' + suf] = spine @ rot(.14 * shoulder, -s * .16 * spread)
      translations['clavicle' + suf] = V((
        s * (.012 + (.024 if run else .018) * abs(math.cos(arm_phase))),
        -.022 if rem else -.014,
        0,
      ))
      arm = spine @ rot(shoulder, -s * spread)
      fore = spine @ rot(fore_swing - flex, -s * (spread + 1.4))
      desired['upper_arm' + suf] = arm
      desired['forearm' + suf] = fore
      desired['elbow_roll' + suf] = arm.slerp(fore, .5)
      desired['paw' + suf] = spine @ rot(s * (36 if run else 20.5) * math.cos(paw_phase) - flex + 3, -s * (spread + 1.6))
      desired['ear' + suf] = head @ rot((1.7 if run else .55) * math.sin(theta * 2 - .63), s * .6 * wave)
    if rem:
      desired['ribbon'] = head @ rot(2 * math.sin(theta * 2 - .77), .8 * wave)

    # Keep the tail root anchored as low on the rump as rear-shoe clearance allows,
    # with gentle root pitch so the brush stays low and continuous with Idle.
    if tail_offset is not None:
      translations['tail.01'] = V(tail_offset)
    else:
      translations['tail.01'] = V((0, .185, .155)) if run else V((0, .145, .150))
    for j in range(5):
      name = f'tail.{j + 1:02}'
      delay = .26 * j
      weight = (j + 1) / 5
      lift = (0, -2, -8, -14, -18)[j]
      desired[name] = (
        rot(lift, 0, 0)
        @ pelvis.slerp(rot(), .82)
        @ rot(10 if run else 5, 0, 33 if run else 24)
        @ rot(
          (2.2 if run else 1.1) * weight * math.sin(2 * theta - .80 - delay),
          -weight * math.sin(theta - delay),
          (3.2 if run else 2.2) * math.sin(theta - .44 - delay),
        )
      )
    yield f, desired, translations
