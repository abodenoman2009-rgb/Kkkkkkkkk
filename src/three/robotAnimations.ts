import * as THREE from 'three';
import type { RobotAnimationState } from '../shared/types.ts';

export const ALL_ANIMATIONS: RobotAnimationState[] = [
  'idle',
  'walking',
  'running',
  'sitting',
  'standing',
  'dancing',
  'waving',
  'laughing',
  'thinking',
  'listening',
  'talking',
  'sleeping',
  'happy',
  'sad',
  'surprised',
];

function qTrack(boneName: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [x, y, z] of eulers) {
    e.set(x, y, z, 'XYZ');
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function vTrack(boneName: string, times: number[], positions: Array<[number, number, number]>): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values);
}

function createNeutralClipTracks(): THREE.KeyframeTrack[] {
  return [
    vTrack('Hips', [0, 1], [[0, 0.96, 0], [0, 0.96, 0]]),
    qTrack('Hips', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('Spine', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('Chest', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('Neck', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('Head', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('Antenna', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('LeftShoulder', [0, 1], [[0, 0, 0.25], [0, 0, 0.25]]),
    qTrack('LeftElbow', [0, 1], [[-0.25, 0, 0.1], [-0.25, 0, 0.1]]),
    qTrack('RightShoulder', [0, 1], [[0, 0, -0.25], [0, 0, -0.25]]),
    qTrack('RightElbow', [0, 1], [[-0.25, 0, -0.1], [-0.25, 0, -0.1]]),
    qTrack('LeftHip', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('LeftKnee', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('LeftFoot', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightHip', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightKnee', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightFoot', [0, 1], [[0, 0, 0], [0, 0, 0]]),
  ];
}

export function buildRobotAnimationClips(): Record<RobotAnimationState, THREE.AnimationClip> {
  const clips: Partial<Record<RobotAnimationState, THREE.AnimationClip>> = {};

  // 1. IDLE: gentle breathing, head curiosity sway, relaxed arms
  clips.idle = new THREE.AnimationClip('idle', 3.2, [
    vTrack('Hips', [0, 1.6, 3.2], [[0, 0.96, 0], [0, 0.985, 0], [0, 0.96, 0]]),
    qTrack('Spine', [0, 1.6, 3.2], [[0.02, 0, 0], [-0.02, 0, 0], [0.02, 0, 0]]),
    qTrack('Head', [0, 0.8, 1.6, 2.4, 3.2], [[0.03, 0, 0], [0, 0.08, 0.04], [-0.02, 0, 0], [0, -0.08, -0.04], [0.03, 0, 0]]),
    qTrack('Antenna', [0, 0.8, 1.6, 2.4, 3.2], [[0, 0, -0.06], [0.08, 0, 0.08], [0, 0, -0.06], [-0.08, 0, 0.08], [0, 0, -0.06]]),
    qTrack('LeftShoulder', [0, 1.6, 3.2], [[0.05, 0, 0.24], [-0.05, 0, 0.28], [0.05, 0, 0.24]]),
    qTrack('RightShoulder', [0, 1.6, 3.2], [[-0.05, 0, -0.24], [0.05, 0, -0.28], [-0.05, 0, -0.24]]),
    qTrack('LeftElbow', [0, 1.6, 3.2], [[-0.25, 0, 0.08], [-0.35, 0, 0.08], [-0.25, 0, 0.08]]),
    qTrack('RightElbow', [0, 1.6, 3.2], [[-0.25, 0, -0.08], [-0.35, 0, -0.08], [-0.25, 0, -0.08]]),
    qTrack('LeftHip', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightHip', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    qTrack('LeftKnee', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightKnee', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 2. WALKING: bouncy toddler gait
  clips.walking = new THREE.AnimationClip('walking', 1.0, [
    vTrack('Hips', [0, 0.25, 0.5, 0.75, 1.0], [[0, 0.94, 0], [0, 1.01, 0], [0, 0.94, 0], [0, 1.01, 0], [0, 0.94, 0]]),
    qTrack('Hips', [0, 0.25, 0.5, 0.75, 1.0], [[0.06, -0.08, 0.03], [0.04, 0, 0], [0.06, 0.08, -0.03], [0.04, 0, 0], [0.06, -0.08, 0.03]]),
    qTrack('Head', [0, 0.25, 0.5, 0.75, 1.0], [[-0.03, 0.05, -0.03], [0.02, 0, 0], [-0.03, -0.05, 0.03], [0.02, 0, 0], [-0.03, 0.05, -0.03]]),
    qTrack('LeftHip', [0, 0.25, 0.5, 0.75, 1.0], [[-0.55, 0, 0], [0, 0, 0], [0.55, 0, 0], [0.15, 0, 0], [-0.55, 0, 0]]),
    qTrack('LeftKnee', [0, 0.25, 0.5, 0.75, 1.0], [[0.15, 0, 0], [0.1, 0, 0], [0.65, 0, 0], [0.8, 0, 0], [0.15, 0, 0]]),
    qTrack('RightHip', [0, 0.25, 0.5, 0.75, 1.0], [[0.55, 0, 0], [0.15, 0, 0], [-0.55, 0, 0], [0, 0, 0], [0.55, 0, 0]]),
    qTrack('RightKnee', [0, 0.25, 0.5, 0.75, 1.0], [[0.65, 0, 0], [0.8, 0, 0], [0.15, 0, 0], [0.1, 0, 0], [0.65, 0, 0]]),
    qTrack('LeftShoulder', [0, 0.5, 1.0], [[0.55, 0, 0.25], [-0.55, 0, 0.25], [0.55, 0, 0.25]]),
    qTrack('RightShoulder', [0, 0.5, 1.0], [[-0.55, 0, -0.25], [0.55, 0, -0.25], [-0.55, 0, -0.25]]),
    qTrack('LeftElbow', [0, 0.5, 1.0], [[-0.4, 0, 0], [-0.7, 0, 0], [-0.4, 0, 0]]),
    qTrack('RightElbow', [0, 0.5, 1.0], [[-0.7, 0, 0], [-0.4, 0, 0], [-0.7, 0, 0]]),
  ]);

  // 3. RUNNING: energetic fast lean + pumping arms
  clips.running = new THREE.AnimationClip('running', 0.6, [
    vTrack('Hips', [0, 0.15, 0.3, 0.45, 0.6], [[0, 0.9, 0], [0, 1.08, 0], [0, 0.9, 0], [0, 1.08, 0], [0, 0.9, 0]]),
    qTrack('Spine', [0, 0.3, 0.6], [[0.22, -0.1, 0], [0.22, 0.1, 0], [0.22, -0.1, 0]]),
    qTrack('Head', [0, 0.3, 0.6], [[-0.18, 0.06, 0], [-0.18, -0.06, 0], [-0.18, 0.06, 0]]),
    qTrack('LeftHip', [0, 0.15, 0.3, 0.45, 0.6], [[-0.95, 0, 0], [-0.2, 0, 0], [0.85, 0, 0], [0.1, 0, 0], [-0.95, 0, 0]]),
    qTrack('LeftKnee', [0, 0.15, 0.3, 0.45, 0.6], [[0.25, 0, 0], [0.4, 0, 0], [1.2, 0, 0], [1.1, 0, 0], [0.25, 0, 0]]),
    qTrack('RightHip', [0, 0.15, 0.3, 0.45, 0.6], [[0.85, 0, 0], [0.1, 0, 0], [-0.95, 0, 0], [-0.2, 0, 0], [0.85, 0, 0]]),
    qTrack('RightKnee', [0, 0.15, 0.3, 0.45, 0.6], [[1.2, 0, 0], [1.1, 0, 0], [0.25, 0, 0], [0.4, 0, 0], [1.2, 0, 0]]),
    qTrack('LeftShoulder', [0, 0.3, 0.6], [[0.9, 0, 0.3], [-0.9, 0, 0.3], [0.9, 0, 0.3]]),
    qTrack('RightShoulder', [0, 0.3, 0.6], [[-0.9, 0, -0.3], [0.9, 0, -0.3], [-0.9, 0, -0.3]]),
    qTrack('LeftElbow', [0, 0.6], [[-1.15, 0, 0], [-1.15, 0, 0]]),
    qTrack('RightElbow', [0, 0.6], [[-1.15, 0, 0], [-1.15, 0, 0]]),
  ]);

  // 4. SITTING: lowered hips, legs extended forward, relaxed hands on knees
  clips.sitting = new THREE.AnimationClip('sitting', 2.4, [
    vTrack('Hips', [0, 1.2, 2.4], [[0, 0.46, 0], [0, 0.475, 0], [0, 0.46, 0]]),
    qTrack('Spine', [0, 1.2, 2.4], [[0.06, 0, 0], [0.02, 0, 0], [0.06, 0, 0]]),
    qTrack('Head', [0, 1.2, 2.4], [[0.04, 0.06, 0.03], [0.0, -0.06, -0.03], [0.04, 0.06, 0.03]]),
    qTrack('LeftHip', [0, 2.4], [[-1.42, 0.12, 0.08], [-1.42, 0.12, 0.08]]),
    qTrack('RightHip', [0, 2.4], [[-1.42, -0.12, -0.08], [-1.42, -0.12, -0.08]]),
    qTrack('LeftKnee', [0, 1.2, 2.4], [[0.55, 0, 0], [0.65, 0, 0], [0.55, 0, 0]]),
    qTrack('RightKnee', [0, 1.2, 2.4], [[0.55, 0, 0], [0.65, 0, 0], [0.55, 0, 0]]),
    qTrack('LeftShoulder', [0, 1.2, 2.4], [[-0.35, 0, 0.22], [-0.3, 0, 0.24], [-0.35, 0, 0.22]]),
    qTrack('RightShoulder', [0, 1.2, 2.4], [[-0.35, 0, -0.22], [-0.3, 0, -0.24], [-0.35, 0, -0.22]]),
    qTrack('LeftElbow', [0, 2.4], [[-0.55, 0, 0], [-0.55, 0, 0]]),
    qTrack('RightElbow', [0, 2.4], [[-0.55, 0, 0], [-0.55, 0, 0]]),
  ]);

  // 5. STANDING: crisp upright attention pose
  clips.standing = new THREE.AnimationClip('standing', 1.6, createNeutralClipTracks());

  // 6. DANCING: joyful groove, hip sway, alternating arm pumps & head bop
  clips.dancing = new THREE.AnimationClip('dancing', 1.6, [
    vTrack('Hips', [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6], [
      [0, 0.96, 0], [0.06, 1.05, 0], [0, 0.92, 0], [-0.06, 1.05, 0],
      [0, 0.92, 0], [0.06, 1.05, 0], [0, 0.92, 0], [-0.06, 1.05, 0], [0, 0.96, 0],
    ]),
    qTrack('Hips', [0, 0.4, 0.8, 1.2, 1.6], [[0, 0.15, 0.08], [0, -0.15, -0.08], [0, 0.15, 0.08], [0, -0.15, -0.08], [0, 0.15, 0.08]]),
    qTrack('Chest', [0, 0.4, 0.8, 1.2, 1.6], [[0.06, -0.18, -0.1], [-0.06, 0.18, 0.1], [0.06, -0.18, -0.1], [-0.06, 0.18, 0.1], [0.06, -0.18, -0.1]]),
    qTrack('Head', [0, 0.4, 0.8, 1.2, 1.6], [[0.1, 0.12, 0.12], [-0.05, -0.12, -0.12], [0.1, 0.12, 0.12], [-0.05, -0.12, -0.12], [0.1, 0.12, 0.12]]),
    qTrack('LeftShoulder', [0, 0.4, 0.8, 1.2, 1.6], [[-0.8, 0, 2.2], [-0.2, 0, 0.5], [-1.0, 0, 2.3], [-0.2, 0, 0.5], [-0.8, 0, 2.2]]),
    qTrack('RightShoulder', [0, 0.4, 0.8, 1.2, 1.6], [[-0.2, 0, -0.5], [-0.8, 0, -2.2], [-0.2, 0, -0.5], [-1.0, 0, -2.3], [-0.2, 0, -0.5]]),
    qTrack('LeftElbow', [0, 0.4, 0.8, 1.2, 1.6], [[-0.9, 0, 0], [-0.4, 0, 0], [-0.9, 0, 0], [-0.4, 0, 0], [-0.9, 0, 0]]),
    qTrack('RightElbow', [0, 0.4, 0.8, 1.2, 1.6], [[-0.4, 0, 0], [-0.9, 0, 0], [-0.4, 0, 0], [-0.9, 0, 0], [-0.4, 0, 0]]),
    qTrack('LeftHip', [0, 0.4, 0.8, 1.2, 1.6], [[-0.25, 0, 0.1], [0.05, 0, 0], [-0.25, 0, 0.1], [0.05, 0, 0], [-0.25, 0, 0.1]]),
    qTrack('LeftKnee', [0, 0.4, 0.8, 1.2, 1.6], [[0.45, 0, 0], [0.05, 0, 0], [0.45, 0, 0], [0.05, 0, 0], [0.45, 0, 0]]),
    qTrack('RightHip', [0, 0.4, 0.8, 1.2, 1.6], [[0.05, 0, 0], [-0.25, 0, -0.1], [0.05, 0, 0], [-0.25, 0, -0.1], [0.05, 0, 0]]),
    qTrack('RightKnee', [0, 0.4, 0.8, 1.2, 1.6], [[0.05, 0, 0], [0.45, 0, 0], [0.05, 0, 0], [0.45, 0, 0], [0.05, 0, 0]]),
  ]);

  // 7. WAVING: right arm raised high, waving side to side with friendly head tilt
  clips.waving = new THREE.AnimationClip('waving', 1.6, [
    vTrack('Hips', [0, 0.8, 1.6], [[0, 0.96, 0], [0, 0.99, 0], [0, 0.96, 0]]),
    qTrack('Head', [0, 0.8, 1.6], [[0.0, 0.08, 0.12], [-0.04, -0.05, 0.08], [0.0, 0.08, 0.12]]),
    qTrack('RightShoulder', [0, 0.4, 0.8, 1.2, 1.6], [[-0.4, 0, -2.5], [-0.4, 0, -2.75], [-0.4, 0, -2.4], [-0.4, 0, -2.75], [-0.4, 0, -2.5]]),
    qTrack('RightElbow', [0, 0.4, 0.8, 1.2, 1.6], [[0, 0, -0.3], [0, 0, -0.85], [0, 0, -0.25], [0, 0, -0.85], [0, 0, -0.3]]),
    qTrack('LeftShoulder', [0, 0.8, 1.6], [[0.05, 0, 0.3], [0.1, 0, 0.38], [0.05, 0, 0.3]]),
    qTrack('LeftElbow', [0, 1.6], [[-0.35, 0, 0], [-0.35, 0, 0]]),
    qTrack('LeftHip', [0, 1.6], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightHip', [0, 1.6], [[0, 0, 0], [0, 0, 0]]),
    qTrack('LeftKnee', [0, 1.6], [[0, 0, 0], [0, 0, 0]]),
    qTrack('RightKnee', [0, 1.6], [[0, 0, 0], [0, 0, 0]]),
  ]);

  // 8. LAUGHING: bouncy belly laugh, head tilted back shaking, hands on tummy/cheeks
  clips.laughing = new THREE.AnimationClip('laughing', 0.9, [
    vTrack('Hips', [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9], [
      [0, 0.94, 0], [0, 1.03, 0], [0, 0.95, 0], [0, 1.04, 0], [0, 0.95, 0], [0, 1.02, 0], [0, 0.94, 0],
    ]),
    qTrack('Spine', [0, 0.22, 0.45, 0.67, 0.9], [[-0.12, 0, 0], [-0.22, 0, 0], [-0.1, 0, 0], [-0.22, 0, 0], [-0.12, 0, 0]]),
    qTrack('Head', [0, 0.22, 0.45, 0.67, 0.9], [[-0.2, 0.08, 0.06], [-0.32, -0.08, -0.06], [-0.18, 0.08, 0.06], [-0.32, -0.08, -0.06], [-0.2, 0.08, 0.06]]),
    qTrack('LeftShoulder', [0, 0.45, 0.9], [[-0.65, 0.4, 0.4], [-0.8, 0.4, 0.55], [-0.65, 0.4, 0.4]]),
    qTrack('RightShoulder', [0, 0.45, 0.9], [[-0.65, -0.4, -0.4], [-0.8, -0.4, -0.55], [-0.65, -0.4, -0.4]]),
    qTrack('LeftElbow', [0, 0.9], [[-1.1, 0, 0], [-1.1, 0, 0]]),
    qTrack('RightElbow', [0, 0.9], [[-1.1, 0, 0], [-1.1, 0, 0]]),
  ]);

  // 9. THINKING: hand raised to chin, head tilted & looking thoughtfully up
  clips.thinking = new THREE.AnimationClip('thinking', 2.4, [
    vTrack('Hips', [0, 1.2, 2.4], [[0, 0.96, 0], [0, 0.97, 0], [0, 0.96, 0]]),
    qTrack('Spine', [0, 1.2, 2.4], [[0.04, 0.1, 0.05], [0.06, 0.14, 0.07], [0.04, 0.1, 0.05]]),
    qTrack('Head', [0, 1.2, 2.4], [[-0.12, -0.18, 0.14], [-0.16, -0.22, 0.18], [-0.12, -0.18, 0.14]]),
    qTrack('RightShoulder', [0, 1.2, 2.4], [[-1.05, 0.4, -0.25], [-1.12, 0.4, -0.22], [-1.05, 0.4, -0.25]]),
    qTrack('RightElbow', [0, 1.2, 2.4], [[-1.6, 0, 0], [-1.65, 0, 0], [-1.6, 0, 0]]),
    qTrack('LeftShoulder', [0, 1.2, 2.4], [[0.15, 0, 0.3], [0.18, 0, 0.34], [0.15, 0, 0.3]]),
    qTrack('LeftElbow', [0, 2.4], [[-0.6, 0, 0], [-0.6, 0, 0]]),
  ]);

  // 10. LISTENING: eager lean forward, head cocked attentively, antenna perked
  clips.listening = new THREE.AnimationClip('listening', 2.0, [
    vTrack('Hips', [0, 1.0, 2.0], [[0, 0.95, 0], [0, 0.97, 0], [0, 0.95, 0]]),
    qTrack('Spine', [0, 1.0, 2.0], [[0.12, 0, 0], [0.14, 0, 0], [0.12, 0, 0]]),
    qTrack('Head', [0, 1.0, 2.0], [[-0.08, 0.08, 0.18], [-0.1, 0.04, 0.22], [-0.08, 0.08, 0.18]]),
    qTrack('Antenna', [0, 0.5, 1.0, 1.5, 2.0], [[0.1, 0, 0], [-0.1, 0, 0.05], [0.1, 0, 0], [-0.1, 0, -0.05], [0.1, 0, 0]]),
    qTrack('LeftShoulder', [0, 2.0], [[-0.15, 0, 0.28], [-0.15, 0, 0.28]]),
    qTrack('RightShoulder', [0, 2.0], [[-0.15, 0, -0.28], [-0.15, 0, -0.28]]),
    qTrack('LeftElbow', [0, 2.0], [[-0.45, 0, 0], [-0.45, 0, 0]]),
    qTrack('RightElbow', [0, 2.0], [[-0.45, 0, 0], [-0.45, 0, 0]]),
  ]);

  // 11. TALKING: expressive hand gestures + head nods
  clips.talking = new THREE.AnimationClip('talking', 2.0, [
    vTrack('Hips', [0, 0.5, 1.0, 1.5, 2.0], [[0, 0.96, 0], [0, 0.99, 0], [0, 0.96, 0], [0, 0.99, 0], [0, 0.96, 0]]),
    qTrack('Chest', [0, 0.5, 1.0, 1.5, 2.0], [[0.03, 0.06, 0], [0, -0.06, 0], [0.04, 0.05, 0], [0, -0.05, 0], [0.03, 0.06, 0]]),
    qTrack('Head', [0, 0.4, 0.9, 1.4, 2.0], [[0.05, 0.06, 0.04], [-0.05, -0.07, -0.03], [0.04, 0.03, 0.05], [-0.04, -0.04, -0.04], [0.05, 0.06, 0.04]]),
    qTrack('LeftShoulder', [0, 0.5, 1.0, 1.5, 2.0], [[-0.5, 0.2, 0.35], [-0.85, 0.2, 0.5], [-0.4, 0.2, 0.3], [-0.75, 0.2, 0.45], [-0.5, 0.2, 0.35]]),
    qTrack('LeftElbow', [0, 0.5, 1.0, 1.5, 2.0], [[-0.85, 0, 0], [-1.1, 0, 0], [-0.75, 0, 0], [-1.0, 0, 0], [-0.85, 0, 0]]),
    qTrack('RightShoulder', [0, 0.5, 1.0, 1.5, 2.0], [[-0.4, -0.2, -0.3], [-0.75, -0.2, -0.45], [-0.9, -0.2, -0.5], [-0.5, -0.2, -0.35], [-0.4, -0.2, -0.3]]),
    qTrack('RightElbow', [0, 0.5, 1.0, 1.5, 2.0], [[-0.75, 0, 0], [-1.0, 0, 0], [-1.15, 0, 0], [-0.85, 0, 0], [-0.75, 0, 0]]),
  ]);

  // 12. SLEEPING: seated/curled low, head drooped forward gently breathing
  clips.sleeping = new THREE.AnimationClip('sleeping', 3.6, [
    vTrack('Hips', [0, 1.8, 3.6], [[0, 0.45, 0], [0, 0.465, 0], [0, 0.45, 0]]),
    qTrack('Spine', [0, 1.8, 3.6], [[0.28, 0, 0], [0.24, 0, 0], [0.28, 0, 0]]),
    qTrack('Head', [0, 1.8, 3.6], [[0.42, 0, 0.12], [0.38, 0, 0.1], [0.42, 0, 0.12]]),
    qTrack('LeftHip', [0, 3.6], [[-1.35, 0.18, 0.1], [-1.35, 0.18, 0.1]]),
    qTrack('RightHip', [0, 3.6], [[-1.35, -0.18, -0.1], [-1.35, -0.18, -0.1]]),
    qTrack('LeftKnee', [0, 3.6], [[0.9, 0, 0], [0.9, 0, 0]]),
    qTrack('RightKnee', [0, 3.6], [[0.9, 0, 0], [0.9, 0, 0]]),
    qTrack('LeftShoulder', [0, 1.8, 3.6], [[-0.3, 0, 0.15], [-0.25, 0, 0.15], [-0.3, 0, 0.15]]),
    qTrack('RightShoulder', [0, 1.8, 3.6], [[-0.3, 0, -0.15], [-0.25, 0, -0.15], [-0.3, 0, -0.15]]),
    qTrack('LeftElbow', [0, 3.6], [[-0.85, 0, 0], [-0.85, 0, 0]]),
    qTrack('RightElbow', [0, 3.6], [[-0.85, 0, 0], [-0.85, 0, 0]]),
  ]);

  // 13. HAPPY: cheerful little jump + raised celebration arms
  clips.happy = new THREE.AnimationClip('happy', 1.2, [
    vTrack('Hips', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0.94, 0], [0, 1.18, 0], [0, 0.94, 0], [0, 1.14, 0], [0, 0.94, 0]]),
    qTrack('Head', [0, 0.3, 0.6, 0.9, 1.2], [[-0.08, 0, 0.08], [-0.15, 0, -0.08], [-0.06, 0, 0.08], [-0.15, 0, -0.08], [-0.08, 0, 0.08]]),
    qTrack('LeftShoulder', [0, 0.3, 0.6, 0.9, 1.2], [[-0.4, 0, 2.3], [-0.5, 0, 2.6], [-0.4, 0, 2.2], [-0.5, 0, 2.6], [-0.4, 0, 2.3]]),
    qTrack('RightShoulder', [0, 0.3, 0.6, 0.9, 1.2], [[-0.4, 0, -2.3], [-0.5, 0, -2.6], [-0.4, 0, -2.2], [-0.5, 0, -2.6], [-0.4, 0, -2.3]]),
    qTrack('LeftElbow', [0, 1.2], [[-0.45, 0, 0], [-0.45, 0, 0]]),
    qTrack('RightElbow', [0, 1.2], [[-0.45, 0, 0], [-0.45, 0, 0]]),
    qTrack('LeftKnee', [0, 0.3, 0.6, 0.9, 1.2], [[0.2, 0, 0], [0.0, 0, 0], [0.25, 0, 0], [0.0, 0, 0], [0.2, 0, 0]]),
    qTrack('RightKnee', [0, 0.3, 0.6, 0.9, 1.2], [[0.2, 0, 0], [0.0, 0, 0], [0.25, 0, 0], [0.0, 0, 0], [0.2, 0, 0]]),
  ]);

  // 14. SAD: slumped shoulders, head down, gentle sway
  clips.sad = new THREE.AnimationClip('sad', 2.8, [
    vTrack('Hips', [0, 1.4, 2.8], [[0, 0.91, 0], [0, 0.895, 0], [0, 0.91, 0]]),
    qTrack('Spine', [0, 1.4, 2.8], [[0.22, 0, 0], [0.26, 0, 0], [0.22, 0, 0]]),
    qTrack('Head', [0, 1.4, 2.8], [[0.34, 0.08, 0.06], [0.36, -0.08, -0.06], [0.34, 0.08, 0.06]]),
    qTrack('LeftShoulder', [0, 2.8], [[0.15, 0, 0.12], [0.15, 0, 0.12]]),
    qTrack('RightShoulder', [0, 2.8], [[0.15, 0, -0.12], [0.15, 0, -0.12]]),
    qTrack('LeftElbow', [0, 2.8], [[-0.25, 0, 0], [-0.25, 0, 0]]),
    qTrack('RightElbow', [0, 2.8], [[-0.25, 0, 0], [-0.25, 0, 0]]),
    qTrack('LeftKnee', [0, 2.8], [[0.15, 0, 0], [0.15, 0, 0]]),
    qTrack('RightKnee', [0, 2.8], [[0.15, 0, 0], [0.15, 0, 0]]),
  ]);

  // 15. SURPRISED: recoil jump back, hands near cheeks, wide-eyed head tilt
  clips.surprised = new THREE.AnimationClip('surprised', 1.4, [
    vTrack('Hips', [0, 0.2, 0.6, 1.4], [[0, 0.96, 0], [0, 1.12, -0.08], [0, 0.98, -0.04], [0, 0.96, 0]]),
    qTrack('Spine', [0, 0.25, 1.4], [[0, 0, 0], [-0.18, 0, 0], [-0.08, 0, 0]]),
    qTrack('Head', [0, 0.25, 1.4], [[0, 0, 0], [-0.2, 0, 0.06], [-0.1, 0, 0.03]]),
    qTrack('LeftShoulder', [0, 0.25, 1.4], [[-0.3, 0, 0.3], [-1.3, 0.3, 0.85], [-1.1, 0.3, 0.7]]),
    qTrack('RightShoulder', [0, 0.25, 1.4], [[-0.3, 0, -0.3], [-1.3, -0.3, -0.85], [-1.1, -0.3, -0.7]]),
    qTrack('LeftElbow', [0, 0.25, 1.4], [[-0.3, 0, 0], [-1.7, 0, 0], [-1.5, 0, 0]]),
    qTrack('RightElbow', [0, 0.25, 1.4], [[-0.3, 0, 0], [-1.7, 0, 0], [-1.5, 0, 0]]),
  ]);

  return clips as Record<RobotAnimationState, THREE.AnimationClip>;
}
