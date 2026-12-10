import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { RobotAnimationState, RobotAppearance } from '../shared/types.ts';
import {
  applyRobotAppearance,
  createRoboBabyRig,
  exportRobotToGLB,
  type RobotRigHandles,
} from './robotRig.ts';

export interface RoboBabyViewportProps {
  animationState: RobotAnimationState;
  appearance: RobotAppearance;
  mouthLevelRef: React.MutableRefObject<number>;
  comeCloserCount: number;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
}

export interface RoboBabyViewportHandle {
  exportGLB: () => Promise<ArrayBuffer | null>;
  resetCamera: () => void;
}

const _stateColor = new THREE.Color();

function getStateAuraColor(
  anim: RobotAnimationState,
  isListening: boolean,
  isThinking: boolean,
  isSpeaking: boolean,
): string {
  if (isListening || anim === 'listening') return '#22d3ee';
  if (isThinking || anim === 'thinking') return '#f59e0b';
  if (isSpeaking || anim === 'talking') return '#34d399';
  if (anim === 'sleeping') return '#6366f1';
  if (anim === 'sad') return '#60a5fa';
  if (anim === 'happy' || anim === 'dancing' || anim === 'laughing') return '#f472b6';
  if (anim === 'surprised') return '#facc15';
  return '#38bdf8';
}

export const RoboBabyViewport = React.forwardRef<RoboBabyViewportHandle, RoboBabyViewportProps>(
  function RoboBabyViewport(
    {
      animationState,
      appearance,
      mouthLevelRef,
      comeCloserCount,
      isListening,
      isThinking,
      isSpeaking,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const rigRef = useRef<RobotRigHandles | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
    const particlesRef = useRef<THREE.Points | null>(null);
    const ringMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

    const stateRef = useRef({
      animationState,
      appearance,
      isListening,
      isThinking,
      isSpeaking,
      targetZ: 0,
      currentZ: 0,
    });
    const activeActionRef = useRef<RobotAnimationState>('idle');
    const [webglError, setWebglError] = useState<string | null>(null);

    stateRef.current.animationState = animationState;
    stateRef.current.appearance = appearance;
    stateRef.current.isListening = isListening;
    stateRef.current.isThinking = isThinking;
    stateRef.current.isSpeaking = isSpeaking;

    useEffect(() => {
      if (comeCloserCount > 0) {
        stateRef.current.targetZ = stateRef.current.targetZ > 0.5 ? 0 : 0.95;
      }
    }, [comeCloserCount]);

    // Sync appearance & Eco Mode without recreating WebGLRenderer
    useEffect(() => {
      const rig = rigRef.current;
      if (rig) {
        applyRobotAppearance(rig, appearance);
      }
      const renderer = rendererRef.current;
      if (renderer) {
        const isSoft = Boolean((renderer as unknown as { __isSoft?: boolean }).__isSoft);
        renderer.setPixelRatio(
          isSoft || appearance.ecoMode ? 1 : Math.min(window.devicePixelRatio, 2),
        );
        renderer.shadowMap.enabled = !isSoft && !appearance.ecoMode;
      }
      if (keyLightRef.current) {
        const isSoft = Boolean((rendererRef.current as unknown as { __isSoft?: boolean } | null)?.__isSoft);
        keyLightRef.current.castShadow = !isSoft && !appearance.ecoMode;
      }
      if (particlesRef.current) {
        particlesRef.current.visible = !appearance.ecoMode;
      }
    }, [appearance]);

    // Smooth animation crossfade whenever animationState changes
    useEffect(() => {
      const rig = rigRef.current;
      if (!rig) return;
      const prevName = activeActionRef.current;
      const nextName = animationState;
      if (prevName === nextName) return;

      const prevAction = rig.actions[prevName];
      const nextAction = rig.actions[nextName];
      if (!nextAction) return;

      nextAction.reset();
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.play();

      if (prevAction && prevAction !== nextAction) {
        prevAction.crossFadeTo(nextAction, 0.35, true);
      }
      activeActionRef.current = nextName;
    }, [animationState]);

    useImperativeHandle(ref, () => ({
      exportGLB: async () => {
        if (!rigRef.current) return null;
        return exportRobotToGLB(rigRef.current);
      },
      resetCamera: () => {
        if (cameraRef.current && controlsRef.current) {
          const aspect = cameraRef.current.aspect || 1.5;
          cameraRef.current.position.set(0, 1.58, aspect < 0.8 ? 6.6 : 5.35);
          controlsRef.current.target.set(0, 1.12, 0);
          controlsRef.current.update();
          stateRef.current.targetZ = 0;
        }
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas');
          const gl = probe.getContext('webgl2') || probe.getContext('webgl');
          if (!gl) return true;
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const gpu = String(gl.getParameter(param));
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return true;
        }
      })();

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          alpha: false,
        });
      } catch {
        setWebglError('WebGL rendering is unavailable on this device.');
        return;
      }

      (renderer as unknown as { __isSoft?: boolean }).__isSoft = isSoftwareGl;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(
        isSoftwareGl || stateRef.current.appearance.ecoMode
          ? 1
          : Math.min(window.devicePixelRatio, 2),
      );
      renderer.shadowMap.enabled = !isSoftwareGl && !stateRef.current.appearance.ecoMode;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError('3D graphics context interrupted. Restoring...');
      };
      const onContextRestored = () => {
        setWebglError(null);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      // Scene & Atmospheric Horizon Continuity
      const scene = new THREE.Scene();
      const bgHex = '#070b14';
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.055);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      // Camera (framed cleanly with headroom for antenna & footroom above dock)
      const aspect = width / height;
      const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 60);
      camera.position.set(0, 1.58, aspect < 0.8 ? 6.6 : 5.35);
      cameraRef.current = camera;

      // Controls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 1.12, 0);
      controls.enablePan = false;
      controls.minDistance = 2.6;
      controls.maxDistance = 8.0;
      controls.minPolarAngle = Math.PI * 0.22;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.update();
      controlsRef.current = controls;

      // 3-Point Warm/Cool Studio Lighting Rig
      const hemi = new THREE.HemisphereLight('#93c5fd', '#1e293b', 0.85);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#fff5e4', 2.1);
      keyLight.position.set(3.2, 5.2, 4.0);
      keyLight.castShadow = !isSoftwareGl && !stateRef.current.appearance.ecoMode;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 15;
      const d = 2.6;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);
      keyLightRef.current = keyLight;

      const rimLight = new THREE.PointLight('#38bdf8', 4.5, 10, 1.8);
      rimLight.position.set(-2.4, 2.4, -2.2);
      scene.add(rimLight);

      const fillLight = new THREE.PointLight('#f472b6', 1.8, 8, 2);
      fillLight.position.set(2.4, 1.4, -1.6);
      scene.add(fillLight);

      // Studio Stage Floor & Futuristic Pedestal (disjoint Y >= 0.02 to prevent Z-fighting)
      const floorGeo = new THREE.CircleGeometry(14, 48);
      const floorMat = new THREE.MeshStandardMaterial({
        color: '#0b1220',
        roughness: 0.78,
        metalness: 0.18,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.04;
      floor.receiveShadow = true;
      scene.add(floor);

      const pedestalBase = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.62, 0.06, 48),
        new THREE.MeshStandardMaterial({
          color: '#111c33',
          roughness: 0.35,
          metalness: 0.65,
        }),
      );
      pedestalBase.position.y = -0.01;
      pedestalBase.receiveShadow = true;
      scene.add(pedestalBase);

      const ringMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      ringMatRef.current = ringMat;

      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.018, 12, 64), ringMat);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = 0.022;
      scene.add(glowRing);

      // Soft radial contact shadow under robot
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d');
      if (sctx) {
        const grad = sctx.createRadialGradient(64, 64, 6, 64, 64, 62);
        grad.addColorStop(0, 'rgba(2, 6, 23, 0.65)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, 128, 128);
      }
      const contactShadowTex = new THREE.CanvasTexture(shadowCanvas);
      const contactShadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.75, 24),
        new THREE.MeshBasicMaterial({
          map: contactShadowTex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.025;
      scene.add(contactShadow);

      // Subtle floating ambient particles
      const particleCount = 70;
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 1.4 + Math.random() * 4.5;
        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = 0.2 + Math.random() * 3.2;
        positions[i * 3 + 2] = Math.sin(angle) * radius - 0.8;
      }
      const particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const particleMat = new THREE.PointsMaterial({
        color: '#38bdf8',
        size: 0.035,
        transparent: true,
        opacity: 0.45,
      });
      const particles = new THREE.Points(particleGeo, particleMat);
      particles.visible = !stateRef.current.appearance.ecoMode;
      scene.add(particles);
      particlesRef.current = particles;

      // Create Full Rigged Baby Robot
      const rig = createRoboBabyRig(stateRef.current.appearance);
      rig.root.position.y = 0.02;
      scene.add(rig.root);
      rigRef.current = rig;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Animation Loop Variables
      const startMs = performance.now();
      let lastMs = startMs;
      let frameId = 0;
      let disposed = false;
      let blinkTimer = 2.6;
      let blinkProgress = 0;
      let smoothedMouth = 0;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (disposed) return;
        const nowMs = performance.now();
        const delta = Math.min((nowMs - lastMs) / 1000, 0.1);
        const elapsed = (nowMs - startMs) / 1000;
        lastMs = nowMs;
        const st = stateRef.current;

        // 1. Update Skeletal AnimationMixer
        rig.mixer.update(delta);

        // 2. Smoothly move robot forward/back on comeCloser
        st.currentZ = THREE.MathUtils.damp(st.currentZ, st.targetZ, 4.5, delta);
        rig.root.position.z = st.currentZ;
        contactShadow.position.z = st.currentZ;

        // Subtle forward sway during walking/running
        if (st.animationState === 'walking' || st.animationState === 'running') {
          const speed = st.animationState === 'running' ? 7.5 : 4.2;
          rig.root.position.x = Math.sin(elapsed * speed * 0.4) * 0.08;
        } else {
          rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, 0, 5, delta);
        }
        contactShadow.position.x = rig.root.position.x;

        // 3. Real-Time Lip Sync (Audio analyser + fallback speaking cadence)
        const targetMouth = st.isSpeaking
          ? Math.max(mouthLevelRef.current, 0.18 + Math.abs(Math.sin(elapsed * 16)) * 0.48)
          : st.animationState === 'laughing'
            ? 0.45 + Math.abs(Math.sin(elapsed * 18)) * 0.45
            : 0;

        smoothedMouth = THREE.MathUtils.damp(smoothedMouth, targetMouth, 18, delta);
        rig.bones.Jaw.rotation.x = smoothedMouth * 0.24;
        rig.faceParts.mouthBars.forEach((bar, i) => {
          const phase = Math.sin(elapsed * 22 + i * 1.15) * 0.5 + 0.5;
          const scaleY = 1 + smoothedMouth * (1.2 + phase * 1.9);
          bar.scale.y = scaleY;
        });

        // 4. Blinking & Facial Eye Expressions
        blinkTimer -= delta;
        if (blinkTimer <= 0) {
          blinkProgress += delta * 9.5;
          if (blinkProgress >= Math.PI) {
            blinkProgress = 0;
            blinkTimer = 2.2 + Math.random() * 2.8;
          }
        }
        const autoBlink = blinkProgress > 0 ? Math.sin(blinkProgress) : 0;

        let lidClose = autoBlink;
        let eyeScaleY = 1.0;
        let eyeScaleX = 1.0;
        let cheekBoost = 0.4;

        if (st.animationState === 'sleeping') {
          lidClose = 0.96;
        } else if (st.animationState === 'happy' || st.animationState === 'laughing') {
          eyeScaleY = 0.72;
          eyeScaleX = 1.12;
          cheekBoost = 1.3;
        } else if (st.animationState === 'surprised') {
          eyeScaleY = 1.28;
          eyeScaleX = 1.24;
          lidClose = 0;
        } else if (st.animationState === 'sad') {
          lidClose = Math.max(autoBlink, 0.35);
          eyeScaleY = 0.85;
          cheekBoost = 0.15;
        } else if (st.animationState === 'thinking') {
          rig.faceParts.leftEyeGroup.position.y = THREE.MathUtils.damp(
            rig.faceParts.leftEyeGroup.position.y,
            0.08,
            6,
            delta,
          );
          rig.faceParts.rightEyeGroup.position.y = rig.faceParts.leftEyeGroup.position.y;
        } else {
          rig.faceParts.leftEyeGroup.position.y = THREE.MathUtils.damp(
            rig.faceParts.leftEyeGroup.position.y,
            0.055,
            6,
            delta,
          );
          rig.faceParts.rightEyeGroup.position.y = rig.faceParts.leftEyeGroup.position.y;
        }

        rig.faceParts.leftEyelid.scale.y = THREE.MathUtils.lerp(0.05, 1.05, lidClose);
        rig.faceParts.rightEyelid.scale.y = THREE.MathUtils.lerp(0.05, 1.05, lidClose);
        rig.faceParts.leftEyeGroup.scale.set(eyeScaleX, eyeScaleY, 1);
        rig.faceParts.rightEyeGroup.scale.set(eyeScaleX, eyeScaleY, 1);
        rig.materials.cheek.emissiveIntensity = THREE.MathUtils.damp(
          rig.materials.cheek.emissiveIntensity,
          cheekBoost,
          6,
          delta,
        );

        // 5. Visual State Aura (Pedestal ring + chest core + antenna)
        const auraHex = getStateAuraColor(
          st.animationState,
          st.isListening,
          st.isThinking,
          st.isSpeaking,
        );
        _stateColor.set(auraHex);
        ringMat.color.lerp(_stateColor, 1 - Math.exp(-6 * delta));
        ringMat.emissive.copy(ringMat.color);
        rig.materials.core.emissive.lerp(_stateColor, 1 - Math.exp(-5 * delta));
        rig.materials.core.color.copy(rig.materials.core.emissive);

        if (particlesRef.current && particlesRef.current.visible) {
          particlesRef.current.rotation.y = elapsed * 0.04;
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      // Resize Observer
      const onResize = () => {
        if (!container || disposed) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);
      window.addEventListener('resize', onResize);

      // Start render loop
      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

        controls.dispose();
        rig.skeleton.dispose();
        envTexture.dispose();
        contactShadowTex.dispose();
        particleGeo.dispose();
        particleMat.dispose();
        floorGeo.dispose();
        floorMat.dispose();

        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material?.dispose();
            }
          }
        });

        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [mouthLevelRef]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#070b14]">
        <div
          ref={mountRef}
          data-testid="robo-3d-canvas-container"
          className="w-full h-full touch-none"
        />
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-slate-100 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-sm font-medium">{webglError}</p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
