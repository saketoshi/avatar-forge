// Pose: the rig parameters that core computes every frame and renderers draw.
// See CONTRACT.md for ranges and sign conventions.

export const EXPRESSIONS = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];
export const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];

export function neutralArm() {
  return { raise: 0, front: 0, bend: 0.06, swing: 0 };
}

export function neutralPose() {
  return {
    time: 0,
    expr: { happy: 0, angry: 0, sad: 0, surprised: 0, relaxed: 0 },
    mouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    blinkL: 0,
    blinkR: 0,
    gazeX: 0,
    gazeY: 0,
    head: { yaw: 0, pitch: 0, roll: 0 },
    body: { yaw: 0, lean: 0, roll: 0, bounce: 0 },
    breath: 0,
    armL: neutralArm(),
    armR: neutralArm(),
    blush: 0,
    sweat: 0,
    sparkle: 0,
  };
}
