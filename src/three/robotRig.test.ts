import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ANIMATIONS, buildRobotAnimationClips } from './robotAnimations.ts';
import { createRoboBabyRig, applyRobotAppearance } from './robotRig.ts';
import { DEFAULT_APPEARANCE } from '../shared/types.ts';

test('builds all 15 required robot animation clips with positive durations', () => {
  const clips = buildRobotAnimationClips();
  assert.equal(ALL_ANIMATIONS.length, 15);
  for (const name of ALL_ANIMATIONS) {
    assert.ok(clips[name], `Missing animation clip: ${name}`);
    assert.ok(clips[name].duration > 0, `Clip ${name} must have duration > 0`);
    assert.ok(clips[name].tracks.length > 0, `Clip ${name} must have tracks`);
  }
});

test('creates full rigged skeleton with independent bones and customizable outfits', () => {
  const rig = createRoboBabyRig(DEFAULT_APPEARANCE);
  const expectedBones = [
    'Hips',
    'Spine',
    'Chest',
    'Neck',
    'Head',
    'Jaw',
    'Antenna',
    'LeftShoulder',
    'LeftElbow',
    'LeftHand',
    'RightShoulder',
    'RightElbow',
    'RightHand',
    'LeftHip',
    'LeftKnee',
    'LeftFoot',
    'RightHip',
    'RightKnee',
    'RightFoot',
  ];

  for (const boneName of expectedBones) {
    assert.ok(rig.bones[boneName], `Missing bone: ${boneName}`);
  }
  assert.ok(rig.skeleton.bones.length >= expectedBones.length);

  applyRobotAppearance(rig, {
    ...DEFAULT_APPEARANCE,
    outfitStyle: 'cape',
    accessoryStyle: 'crown',
  });
  assert.equal(rig.outfitGroups.cape.visible, true);
  assert.equal(rig.outfitGroups.classic.visible, false);
  assert.equal(rig.accessoryGroups.crown.visible, true);
  assert.equal(rig.accessoryGroups.antenna.visible, false);
});
