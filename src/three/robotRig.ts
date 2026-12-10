import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { RobotAnimationState, RobotAppearance } from '../shared/types.ts';
import { buildRobotAnimationClips } from './robotAnimations.ts';

export interface RobotRigHandles {
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Record<string, THREE.Bone>;
  mixer: THREE.AnimationMixer;
  actions: Record<RobotAnimationState, THREE.AnimationAction>;
  clips: Record<RobotAnimationState, THREE.AnimationClip>;
  materials: {
    shell: THREE.MeshPhysicalMaterial;
    secondary: THREE.MeshStandardMaterial;
    accent: THREE.MeshStandardMaterial;
    eye: THREE.MeshStandardMaterial;
    mouth: THREE.MeshStandardMaterial;
    cheek: THREE.MeshStandardMaterial;
    core: THREE.MeshStandardMaterial;
    outfit: THREE.MeshStandardMaterial;
  };
  faceParts: {
    leftEyeGroup: THREE.Group;
    rightEyeGroup: THREE.Group;
    leftEyelid: THREE.Mesh;
    rightEyelid: THREE.Mesh;
    mouthGroup: THREE.Group;
    mouthBars: THREE.Mesh[];
    cheekLeft: THREE.Mesh;
    cheekRight: THREE.Mesh;
  };
  outfitGroups: {
    classic: THREE.Group;
    hoodie: THREE.Group;
    space_vest: THREE.Group;
    cape: THREE.Group;
  };
  accessoryGroups: {
    antenna: THREE.Group;
    beanie: THREE.Group;
    headphones: THREE.Group;
    crown: THREE.Group;
  };
}

/**
 * Creates a real SkinnedMesh capsule/tube connecting two adjacent bones
 * so the character has genuine GPU skinning + Skeleton + full Bone rigging.
 */
function createSkinnedLimbConnector(
  radiusTop: number,
  radiusBottom: number,
  length: number,
  boneIndexA: number,
  boneIndexB: number,
  material: THREE.Material,
): THREE.SkinnedMesh {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 16, 8);
  geo.translate(0, -length / 2, 0);

  const posAttr = geo.attributes.position;
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i); // 0 at top, -length at bottom
    const t = THREE.MathUtils.clamp(-y / length, 0, 1);
    skinIndices.push(boneIndexA, boneIndexB, 0, 0);
    skinWeights.push(1 - t, t, 0, 0);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createRoboBabyRig(initialAppearance: RobotAppearance): RobotRigHandles {
  const root = new THREE.Group();
  root.name = 'RoboBabyRoot';

  // --- Materials (PBR with >= 0.25 roughness contrast across adjacent parts) ---
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialAppearance.primaryColor),
    roughness: 0.22,
    metalness: 0.12,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.secondaryColor),
    roughness: 0.72,
    metalness: 0.22,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.accentColor),
    roughness: 0.32,
    metalness: 0.65,
    emissive: new THREE.Color(initialAppearance.accentColor),
    emissiveIntensity: 0.18,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#090f1c'),
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.eyeColor),
    emissive: new THREE.Color(initialAppearance.eyeColor),
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  const pupilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#020617'),
    roughness: 0.1,
  });

  const catchlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffffff'),
  });

  const mouthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.eyeColor),
    emissive: new THREE.Color(initialAppearance.eyeColor),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const cheekMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fb7185'),
    emissive: new THREE.Color('#f43f5e'),
    emissiveIntensity: 0.65,
    roughness: 0.5,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.accentColor),
    emissive: new THREE.Color(initialAppearance.accentColor),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const outfitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialAppearance.accentColor),
    roughness: 0.78,
    metalness: 0.08,
  });

  // --- Full Skeleton Bone Hierarchy ---
  const boneList: THREE.Bone[] = [];
  const bones: Record<string, THREE.Bone> = {};
  const addBone = (name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones[name] = b;
    boneList.push(b);
    return b;
  };

  const hips = addBone('Hips', root, 0, 0.96, 0);
  const spine = addBone('Spine', hips, 0, 0.14, 0);
  const chest = addBone('Chest', spine, 0, 0.24, 0);
  const neck = addBone('Neck', chest, 0, 0.24, 0);
  const head = addBone('Head', neck, 0, 0.12, 0);
  const jaw = addBone('Jaw', head, 0, 0.2, 0.34);
  const antenna = addBone('Antenna', head, 0, 0.78, 0);

  // Arms
  const leftShoulder = addBone('LeftShoulder', chest, 0.36, 0.14, 0);
  const leftElbow = addBone('LeftElbow', leftShoulder, 0, -0.27, 0);
  const leftHand = addBone('LeftHand', leftElbow, 0, -0.24, 0);

  const rightShoulder = addBone('RightShoulder', chest, -0.36, 0.14, 0);
  const rightElbow = addBone('RightElbow', rightShoulder, 0, -0.27, 0);
  const rightHand = addBone('RightHand', rightElbow, 0, -0.24, 0);

  // Legs
  const leftHip = addBone('LeftHip', hips, 0.17, -0.06, 0);
  const leftKnee = addBone('LeftKnee', leftHip, 0, -0.36, 0);
  const leftFoot = addBone('LeftFoot', leftKnee, 0, -0.36, 0);

  const rightHip = addBone('RightHip', hips, -0.17, -0.06, 0);
  const rightKnee = addBone('RightKnee', rightHip, 0, -0.36, 0);
  const rightFoot = addBone('RightFoot', rightKnee, 0, -0.36, 0);

  const skeleton = new THREE.Skeleton(boneList);

  const idx = (name: string) => boneList.indexOf(bones[name]);

  // --- SkinnedMesh Flexible Silicone Connectors bound to Skeleton ---
  const skinnedParts = [
    createSkinnedLimbConnector(0.085, 0.075, 0.27, idx('LeftShoulder'), idx('LeftElbow'), secondaryMat),
    createSkinnedLimbConnector(0.072, 0.062, 0.24, idx('LeftElbow'), idx('LeftHand'), secondaryMat),
    createSkinnedLimbConnector(0.085, 0.075, 0.27, idx('RightShoulder'), idx('RightElbow'), secondaryMat),
    createSkinnedLimbConnector(0.072, 0.062, 0.24, idx('RightElbow'), idx('RightHand'), secondaryMat),
    createSkinnedLimbConnector(0.11, 0.095, 0.36, idx('LeftHip'), idx('LeftKnee'), secondaryMat),
    createSkinnedLimbConnector(0.09, 0.08, 0.36, idx('LeftKnee'), idx('LeftFoot'), secondaryMat),
    createSkinnedLimbConnector(0.11, 0.095, 0.36, idx('RightHip'), idx('RightKnee'), secondaryMat),
    createSkinnedLimbConnector(0.09, 0.08, 0.36, idx('RightKnee'), idx('RightFoot'), secondaryMat),
  ];

  // Bind each SkinnedMesh to its starting bone world space via root
  root.updateMatrixWorld(true);
  const armOffsets = [
    bones.LeftShoulder,
    bones.LeftElbow,
    bones.RightShoulder,
    bones.RightElbow,
    bones.LeftHip,
    bones.LeftKnee,
    bones.RightHip,
    bones.RightKnee,
  ];
  skinnedParts.forEach((skinned, i) => {
    armOffsets[i].add(skinned);
    root.updateMatrixWorld(true);
    skinned.bind(skeleton, new THREE.Matrix4());
  });

  // --- Pelvis & Baby Torso Composite Shells ---
  const pelvisGeo = new THREE.SphereGeometry(0.27, 24, 18);
  pelvisGeo.scale(1.05, 0.72, 0.88);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, shellMat);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  const beltRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.032, 12, 32), accentMat);
  beltRing.rotation.x = Math.PI / 2;
  beltRing.position.y = 0.06;
  hips.add(beltRing);

  const torsoGeo = new THREE.CylinderGeometry(0.27, 0.24, 0.42, 24);
  const torsoMesh = new THREE.Mesh(torsoGeo, shellMat);
  torsoMesh.position.y = 0.06;
  torsoMesh.castShadow = true;
  spine.add(torsoMesh);

  const chestDomeGeo = new THREE.SphereGeometry(0.285, 24, 20);
  chestDomeGeo.scale(1.06, 0.88, 0.92);
  const chestMesh = new THREE.Mesh(chestDomeGeo, shellMat);
  chestMesh.position.y = 0.02;
  chestMesh.castShadow = true;
  chest.add(chestMesh);

  // Chest Heart/Core Display
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 12, 28), secondaryMat);
  coreRing.position.set(0, 0.02, 0.255);
  chest.add(coreRing);

  const coreGem = new THREE.Mesh(new THREE.CircleGeometry(0.076, 24), coreMat);
  coreGem.position.set(0, 0.02, 0.262);
  chest.add(coreGem);

  // Neck Collar
  const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 20), secondaryMat);
  neck.add(neckCollar);

  // --- Big Cute Baby Robot Head + Visor + Independent Eyes/Mouth ---
  const headCenter = new THREE.Group();
  headCenter.position.set(0, 0.42, 0);
  head.add(headCenter);

  const craniumGeo = new THREE.SphereGeometry(0.46, 32, 26);
  craniumGeo.scale(1.08, 0.96, 0.86);
  const craniumMesh = new THREE.Mesh(craniumGeo, shellMat);
  craniumMesh.castShadow = true;
  craniumMesh.receiveShadow = true;
  headCenter.add(craniumMesh);

  // Curved sapphire face visor (full flattened dome cleanly seated in front of cranium)
  const visorGeo = new THREE.SphereGeometry(0.365, 32, 24);
  visorGeo.scale(1.08, 0.78, 0.72);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, -0.02, 0.17);
  headCenter.add(visorMesh);

  // Visor Trim Frame hugging the visor-to-helmet seam
  const visorTrim = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.024, 14, 40), accentMat);
  visorTrim.scale.set(1.07, 0.78, 1);
  visorTrim.position.set(0, -0.02, 0.245);
  headCenter.add(visorTrim);

  // Ear Pods
  [-1, 1].forEach((side) => {
    const earOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 20), secondaryMat);
    earOuter.rotation.z = Math.PI / 2;
    earOuter.position.set(side * 0.5, 0, 0);
    earOuter.castShadow = true;
    headCenter.add(earOuter);

    const earGlow = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 10, 24), accentMat);
    earGlow.rotation.y = Math.PI / 2;
    earGlow.position.set(side * 0.548, 0, 0);
    headCenter.add(earGlow);
  });

  // Expressive Eyes (iris + pupil + catchlight + animated eyelid)
  const buildEye = (xOffset: number) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(xOffset, 0.055, 0.414);
    eyeGroup.rotation.y = xOffset > 0 ? 0.24 : -0.24;

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 16), eyeMat);
    iris.scale.set(1.0, 1.12, 0.36);
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.047, 16, 12), pupilMat);
    pupil.scale.set(1.0, 1.1, 0.36);
    pupil.position.z = 0.025;
    eyeGroup.add(pupil);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), catchlightMat);
    catchlight.position.set(0.027, 0.035, 0.041);
    eyeGroup.add(catchlight);

    const eyelid = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.045), visorMat);
    eyelid.position.set(0, 0.12, 0.02);
    eyelid.scale.y = 0.02;
    eyeGroup.add(eyelid);

    headCenter.add(eyeGroup);
    return { eyeGroup, eyelid };
  };

  const leftEyeBuilt = buildEye(0.145);
  const rightEyeBuilt = buildEye(-0.145);

  // Rosy LED Cheeks
  const cheekLeft = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 12), cheekMat);
  cheekLeft.scale.set(1.25, 0.65, 0.3);
  cheekLeft.position.set(0.225, -0.055, 0.392);
  cheekLeft.rotation.y = 0.32;
  headCenter.add(cheekLeft);

  const cheekRight = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 12), cheekMat);
  cheekRight.scale.set(1.25, 0.65, 0.3);
  cheekRight.position.set(-0.225, -0.055, 0.392);
  cheekRight.rotation.y = -0.32;
  headCenter.add(cheekRight);

  // Articulated Lip-Sync Mouth (5 animated LED voice bars + jaw hinge)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.135, 0.422);
  headCenter.add(mouthGroup);

  const mouthBars: THREE.Mesh[] = [];
  const barOffsets = [-0.08, -0.04, 0, 0.04, 0.08];
  const barHeights = [0.026, 0.036, 0.042, 0.036, 0.026];
  barOffsets.forEach((bx, idxBar) => {
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, barHeights[idxBar], 6, 10), mouthMat);
    bar.position.set(bx, idxBar === 0 || idxBar === 4 ? 0.012 : 0, 0);
    mouthGroup.add(bar);
    mouthBars.push(bar);
  });

  // Jaw subtle physical chin plate
  const chinPlate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.026, 0.035), shellMat);
  chinPlate.position.set(0, -0.095, 0.015);
  jaw.add(chinPlate);

  // --- Accessories (Antenna / Beanie / Headphones / Crown) ---
  const antennaGroup = new THREE.Group();
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.18, 12), secondaryMat);
  stalk.position.y = 0.09;
  const bobble = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 14), coreMat);
  bobble.position.y = 0.2;
  antennaGroup.add(stalk, bobble);
  antenna.add(antennaGroup);

  const beanieGroup = new THREE.Group();
  const beanieDome = new THREE.Mesh(new THREE.SphereGeometry(0.47, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48), outfitMat);
  beanieDome.position.set(0, 0.06, 0);
  const beaniePom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), shellMat);
  beaniePom.position.set(0, 0.54, 0);
  beanieGroup.add(beanieDome, beaniePom);
  headCenter.add(beanieGroup);

  const headphonesGroup = new THREE.Group();
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.035, 12, 32, Math.PI), accentMat);
  band.position.set(0, 0.02, 0);
  const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 20), outfitMat);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(0.53, 0, 0);
  const cupR = cupL.clone();
  cupR.position.x = -0.53;
  headphonesGroup.add(band, cupL, cupR);
  headCenter.add(headphonesGroup);

  const crownGroup = new THREE.Group();
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.08, 18), accentMat);
  crownBase.position.y = 0.47;
  crownGroup.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 8), coreMat);
    spike.position.set(Math.cos(angle) * 0.16, 0.55, Math.sin(angle) * 0.16);
    crownGroup.add(spike);
  }
  headCenter.add(crownGroup);

  // --- Arms: Shoulder Pads, Forearm Gauntlets & Cute Rounded Mittens ---
  const buildArmShells = (shoulder: THREE.Bone, elbow: THREE.Bone, hand: THREE.Bone, side: number) => {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), shellMat);
    pad.castShadow = true;
    shoulder.add(pad);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 12), secondaryMat);
    elbow.add(elbowJoint);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.14, 16), shellMat);
    sleeve.position.y = -0.12;
    sleeve.castShadow = true;
    elbow.add(sleeve);

    const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.016, 10, 20), accentMat);
    wristRing.rotation.x = Math.PI / 2;
    wristRing.position.y = -0.21;
    elbow.add(wristRing);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 14), shellMat);
    palm.scale.set(0.92, 1.05, 0.82);
    palm.position.y = -0.055;
    palm.castShadow = true;
    hand.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.04, 6, 8), secondaryMat);
    thumb.position.set(-side * 0.068, -0.035, 0.035);
    thumb.rotation.z = side * 0.55;
    hand.add(thumb);
  };
  buildArmShells(leftShoulder, leftElbow, leftHand, 1);
  buildArmShells(rightShoulder, rightElbow, rightHand, -1);

  // --- Legs: Thigh Armor, Knee Caps & Cute Chunky Robot Sneakers ---
  const buildLegShells = (hip: THREE.Bone, knee: THREE.Bone, foot: THREE.Bone) => {
    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), secondaryMat);
    hip.add(hipBall);

    const thighGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.22, 16), shellMat);
    thighGuard.position.y = -0.18;
    thighGuard.castShadow = true;
    hip.add(thighGuard);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), accentMat);
    kneeCap.position.set(0, 0, 0.04);
    knee.add(kneeCap);

    const shinGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.24, 16), shellMat);
    shinGuard.position.y = -0.18;
    shinGuard.castShadow = true;
    knee.add(shinGuard);

    // Chunky baby sneaker foot
    const shoeUpper = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), shellMat);
    shoeUpper.scale.set(0.9, 0.65, 1.35);
    shoeUpper.position.set(0, -0.07, 0.05);
    shoeUpper.castShadow = true;
    foot.add(shoeUpper);

    const shoeSole = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.045, 20), accentMat);
    shoeSole.scale.set(0.95, 1, 1.35);
    shoeSole.position.set(0, -0.145, 0.05);
    foot.add(shoeSole);
  };
  buildLegShells(leftHip, leftKnee, leftFoot);
  buildLegShells(rightHip, rightKnee, rightFoot);

  // --- Customizable Outfits (Hoodie / Space Vest / Cape / Classic) ---
  const classicGroup = new THREE.Group();
  chest.add(classicGroup);

  const hoodieGroup = new THREE.Group();
  const hoodieBody = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.295, 0.44, 24), outfitMat);
  hoodieBody.position.y = -0.14;
  const hoodieCollar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.065, 12, 24), outfitMat);
  hoodieCollar.rotation.x = Math.PI / 2;
  hoodieCollar.position.y = 0.17;
  hoodieGroup.add(hoodieBody, hoodieCollar);
  chest.add(hoodieGroup);

  const spaceVestGroup = new THREE.Group();
  [-1, 1].forEach((side) => {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.24), outfitMat);
    pauldron.position.set(side * 0.34, 0.18, 0);
    pauldron.rotation.z = -side * 0.22;
    spaceVestGroup.add(pauldron);
  });
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.14), outfitMat);
  chestPlate.position.set(0, -0.02, 0.21);
  spaceVestGroup.add(chestPlate);
  chest.add(spaceVestGroup);

  const capeGroup = new THREE.Group();
  const capeGeo = new THREE.CylinderGeometry(0.22, 0.44, 0.72, 16, 1, true, Math.PI * 0.75, Math.PI * 0.5);
  const capeMat = outfitMat.clone();
  capeMat.side = THREE.DoubleSide;
  const capeMesh = new THREE.Mesh(capeGeo, capeMat);
  capeMesh.position.set(0, -0.22, -0.08);
  capeGroup.add(capeMesh);
  chest.add(capeGroup);

  // Build AnimationMixer & all 15 AnimationActions
  const clips = buildRobotAnimationClips();
  const mixer = new THREE.AnimationMixer(root);
  const actions = {} as Record<RobotAnimationState, THREE.AnimationAction>;
  (Object.keys(clips) as RobotAnimationState[]).forEach((key) => {
    const action = mixer.clipAction(clips[key]);
    if (key === 'surprised' || key === 'happy') {
      action.loop = THREE.LoopRepeat;
    }
    actions[key] = action;
  });
  actions.idle.play();

  const handles: RobotRigHandles = {
    root,
    skeleton,
    bones,
    mixer,
    actions,
    clips,
    materials: {
      shell: shellMat,
      secondary: secondaryMat,
      accent: accentMat,
      eye: eyeMat,
      mouth: mouthMat,
      cheek: cheekMat,
      core: coreMat,
      outfit: outfitMat,
    },
    faceParts: {
      leftEyeGroup: leftEyeBuilt.eyeGroup,
      rightEyeGroup: rightEyeBuilt.eyeGroup,
      leftEyelid: leftEyeBuilt.eyelid,
      rightEyelid: rightEyeBuilt.eyelid,
      mouthGroup,
      mouthBars,
      cheekLeft,
      cheekRight,
    },
    outfitGroups: {
      classic: classicGroup,
      hoodie: hoodieGroup,
      space_vest: spaceVestGroup,
      cape: capeGroup,
    },
    accessoryGroups: {
      antenna: antennaGroup,
      beanie: beanieGroup,
      headphones: headphonesGroup,
      crown: crownGroup,
    },
  };

  applyRobotAppearance(handles, initialAppearance);
  return handles;
}

export function applyRobotAppearance(rig: RobotRigHandles, appearance: RobotAppearance) {
  rig.materials.shell.color.set(appearance.primaryColor);
  rig.materials.secondary.color.set(appearance.secondaryColor);
  rig.materials.accent.color.set(appearance.accentColor);
  rig.materials.accent.emissive.set(appearance.accentColor);
  rig.materials.eye.color.set(appearance.eyeColor);
  rig.materials.eye.emissive.set(appearance.eyeColor);
  rig.materials.mouth.color.set(appearance.eyeColor);
  rig.materials.mouth.emissive.set(appearance.eyeColor);
  rig.materials.core.color.set(appearance.accentColor);
  rig.materials.core.emissive.set(appearance.accentColor);
  rig.materials.outfit.color.set(appearance.accentColor);

  rig.outfitGroups.classic.visible = appearance.outfitStyle === 'classic';
  rig.outfitGroups.hoodie.visible = appearance.outfitStyle === 'hoodie';
  rig.outfitGroups.space_vest.visible = appearance.outfitStyle === 'space_vest';
  rig.outfitGroups.cape.visible = appearance.outfitStyle === 'cape';

  rig.accessoryGroups.antenna.visible = appearance.accessoryStyle === 'antenna';
  rig.accessoryGroups.beanie.visible = appearance.accessoryStyle === 'beanie';
  rig.accessoryGroups.headphones.visible = appearance.accessoryStyle === 'headphones';
  rig.accessoryGroups.crown.visible = appearance.accessoryStyle === 'crown';
}

export function exportRobotToGLB(rig: RobotRigHandles): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      rig.root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => reject(err),
      {
        binary: true,
        animations: Object.values(rig.clips),
      },
    );
  });
}
