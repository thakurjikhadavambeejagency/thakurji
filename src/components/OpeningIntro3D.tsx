import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArrowRight } from 'lucide-react';
import { BILKOT_APP_NAME, BILKOT_LOGO_URL } from '../types';

interface OpeningIntro3DProps {
  darkMode: boolean;
  onComplete: () => void;
}

const INTRO_DURATION_SEC = 3.2;

const _camTarget = new THREE.Vector3(0, 0.9, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createPosScreenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Sleek dark slate BillBook POS display
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 384);

    // Top Bilkot royal blue header bar
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 512, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('BILKOT BILLBOOK', 24, 44);
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 16px monospace';
    ctx.fillText('POS · GST · STOCK', 316, 42);

    // Sample universal invoice rows
    const rows = [
      ['Basmati Rice 50kg', '1 Bag', '4,400'],
      ['LED Bulb 9W Box', '2 Box', '1,920'],
      ['A4 Paper Ream', '3 Pack', '885'],
      ['Tool Set 12 Pc', '1 Set', '1,450'],
    ];

    rows.forEach((row, idx) => {
      const y = 112 + idx * 44;
      ctx.fillStyle = idx % 2 === 0 ? '#1e293b' : '#162033';
      ctx.fillRect(20, y - 26, 472, 36);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 17px sans-serif';
      ctx.fillText(row[0], 34, y - 2);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 16px monospace';
      ctx.fillText(row[1], 295, y - 2);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(`Rs ${row[2]}`, 392, y - 2);
    });

    // Bottom total banner
    ctx.fillStyle = '#059669';
    ctx.fillRect(20, 294, 472, 64);
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('GRAND TOTAL · PAID', 38, 333);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px monospace';
    ctx.fillText('Rs 8,655.00', 290, 336);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createReceiptPaperTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 512);

    // 80mm x 30mm header banner outline
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 20, 224, 68);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('YOUR LOGO', 128, 56);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 12px monospace';
    ctx.fillText('80mm x 30mm', 128, 76);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('BILL / RECEIPT', 128, 122);

    // Dashed divider
    ctx.fillRect(16, 136, 224, 3);

    // Bold receipt lines
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px monospace';
    for (let i = 0; i < 6; i++) {
      const y = 172 + i * 32;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(20, y, 130, 8);
      ctx.fillRect(184, y, 52, 8);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(20, y + 14, 92, 5);
    }

    // Total line
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, 376, 224, 4);
    ctx.fillRect(20, 396, 95, 12);
    ctx.fillRect(156, 396, 80, 12);

    // Dual QR blocks
    ctx.fillRect(36, 430, 64, 64);
    ctx.fillRect(156, 430, 64, 64);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(46, 440, 44, 44);
    ctx.fillRect(166, 440, 44, 44);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(54, 448, 28, 28);
    ctx.fillRect(174, 448, 28, 28);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 120);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.48)');
    grad.addColorStop(0.62, 'rgba(15, 23, 42, 0.16)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function OpeningIntro3D({ darkMode, onComplete }: OpeningIntro3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const finishIntro = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setFadingOut(true);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 320);
  };

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      const quickTimer = window.setTimeout(finishIntro, 650);
      return () => window.clearTimeout(quickTimer);
    }

    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      const fallbackTimer = window.setTimeout(finishIntro, 1300);
      return () => window.clearTimeout(fallbackTimer);
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvasEl = renderer.domElement;
    canvasEl.style.display = 'block';
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    container.appendChild(canvasEl);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);

    const bgHex = darkMode ? 0x090f1d : 0xf1f5f9;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
    camera.position.set(4.8, 3.2, 5.8);
    camera.lookAt(_camTarget);

    // Clean Modern Commerce Studio Lighting
    const hemiLight = new THREE.HemisphereLight(
      darkMode ? 0xbfdbfe : 0xe0f2fe,
      darkMode ? 0x0f172a : 0xcbd5e1,
      0.95
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5.5, 7.5, 5.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const accentRim = new THREE.DirectionalLight(0x60a5fa, 1.15);
    accentRim.position.set(-5.0, 4.0, -4.2);
    scene.add(accentRim);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: { dispose: () => void }[] = [envTarget];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // Contact shadow plane
    const shadowTex = track(createContactShadowTexture());
    const shadowPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(6.2, 6.2)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: darkMode ? 0.55 : 0.32,
        })
      )
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    stageGroup.add(shadowPlane);

    // 1. Sleek Commerce Counter Pedestal
    const baseMat = track(
      new THREE.MeshStandardMaterial({
        color: darkMode ? 0x1e293b : 0xe2e8f0,
        roughness: 0.45,
        metalness: 0.15,
      })
    );
    const rimRingMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        roughness: 0.3,
        metalness: 0.5,
      })
    );
    const counterDeckMat = track(
      new THREE.MeshStandardMaterial({
        color: darkMode ? 0x0f172a : 0xffffff,
        roughness: 0.38,
        metalness: 0.08,
      })
    );

    const baseDisc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.35, 2.48, 0.22, 56)),
      baseMat
    );
    baseDisc.position.y = 0.11;
    baseDisc.receiveShadow = true;
    stageGroup.add(baseDisc);

    const accentRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(2.36, 0.035, 14, 64)),
      rimRingMat
    );
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.y = 0.24;
    stageGroup.add(accentRing);

    const deckDisc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.32, 2.35, 0.06, 56)),
      counterDeckMat
    );
    deckDisc.position.y = 0.25;
    deckDisc.receiveShadow = true;
    stageGroup.add(deckDisc);

    const deckY = 0.28;

    // 2. Modern All-Business POS Billing Terminal (Centerpiece)
    const terminalGroup = new THREE.Group();
    terminalGroup.position.set(-0.28, deckY, 0.05);
    terminalGroup.rotation.y = 0.2;
    stageGroup.add(terminalGroup);

    const chassisMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.35,
        metalness: 0.35,
      })
    );
    const aluminumMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.28,
        metalness: 0.72,
      })
    );

    // Terminal weighted base
    const standBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.08, 0.75)), chassisMat);
    standBase.position.set(0, 0.04, 0);
    standBase.castShadow = true;
    standBase.receiveShadow = true;
    terminalGroup.add(standBase);

    // Angled metal neck
    const standNeck = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.68, 0.18)), aluminumMat);
    standNeck.position.set(0, 0.38, -0.1);
    standNeck.rotation.x = -0.22;
    standNeck.castShadow = true;
    terminalGroup.add(standNeck);

    // Display monitor bezel + glowing BillBook screen
    const screenPivot = new THREE.Group();
    screenPivot.position.set(0, 0.96, 0.02);
    screenPivot.rotation.x = -0.22;
    terminalGroup.add(screenPivot);

    const monitorBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.62, 1.16, 0.09)), chassisMat);
    monitorBody.castShadow = true;
    screenPivot.add(monitorBody);

    const posScreenTex = track(createPosScreenTexture(maxAniso));
    const monitorScreen = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.48, 1.02)),
      track(
        new THREE.MeshStandardMaterial({
          map: posScreenTex,
          emissive: 0xffffff,
          emissiveMap: posScreenTex,
          emissiveIntensity: 0.42,
          roughness: 0.22,
          metalness: 0.05,
        })
      )
    );
    monitorScreen.position.z = 0.048;
    screenPivot.add(monitorScreen);

    // 3. 80mm Thermal Receipt Printer + Animated Sliding Bill Slip (Right Foreground)
    const printerGroup = new THREE.Group();
    printerGroup.position.set(1.06, deckY, 0.42);
    printerGroup.rotation.y = -0.32;
    stageGroup.add(printerGroup);

    const printerBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.48, 0.82)), chassisMat);
    printerBody.position.set(0, 0.24, 0);
    printerBody.castShadow = true;
    printerBody.receiveShadow = true;
    printerGroup.add(printerBody);

    const printerLid = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.72, 0.08, 0.62)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.32,
          metalness: 0.25,
        })
      )
    );
    printerLid.position.set(0, 0.51, -0.04);
    printerGroup.add(printerLid);

    // Green ready LED indicator on printer
    const ledMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.026, 12, 12)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x10b981,
          emissiveIntensity: 1.4,
        })
      )
    );
    ledMesh.position.set(0.26, 0.44, 0.415);
    printerGroup.add(ledMesh);

    // Animated thermal receipt ribbon emerging from top slot
    const receiptTex = track(createReceiptPaperTexture(maxAniso));
    const receiptMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.52, 0.96, 0.015)),
      track(
        new THREE.MeshStandardMaterial({
          map: receiptTex,
          roughness: 0.82,
          metalness: 0.0,
        })
      )
    );
    receiptMesh.position.set(0, 0.72, 0.14);
    receiptMesh.rotation.x = 0.16;
    receiptMesh.castShadow = true;
    printerGroup.add(receiptMesh);

    // 4. Stacked Inventory Cartons & Retail Goods (Left & Back — representing all businesses)
    const boxColors = [0xd97706, 0x2563eb, 0x059669, 0x475569];
    const cartonSpecs = [
      { pos: [-1.42, deckY + 0.22, -0.35], size: [0.56, 0.44, 0.52], rot: 0.28, color: boxColors[0] },
      { pos: [-1.36, deckY + 0.58, -0.36], size: [0.42, 0.28, 0.4], rot: -0.18, color: boxColors[1] },
      { pos: [-1.18, deckY + 0.16, 0.58], size: [0.44, 0.32, 0.44], rot: 0.42, color: boxColors[2] },
      { pos: [0.78, deckY + 0.2, -0.95], size: [0.62, 0.4, 0.48], rot: -0.24, color: boxColors[3] },
    ];
    const floatingCartons: THREE.Mesh[] = [];
    cartonSpecs.forEach((spec) => {
      const mat = track(
        new THREE.MeshStandardMaterial({
          color: spec.color,
          roughness: 0.55,
          metalness: 0.08,
        })
      );
      const mesh = new THREE.Mesh(
        track(new THREE.BoxGeometry(spec.size[0], spec.size[1], spec.size[2])),
        mat
      );
      mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      mesh.rotation.y = spec.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      stageGroup.add(mesh);
      floatingCartons.push(mesh);
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let elapsedTotal = 0;
    let frameId = 0;
    let disposed = false;

    const handleResize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      elapsedTotal += delta;
      const norm = Math.min(1, elapsedTotal / INTRO_DURATION_SEC);

      // Smooth damped camera push-in around the BillBook POS terminal
      const targetCamX = 1.6 * Math.cos(norm * 0.85);
      const targetCamY = 2.45 - norm * 0.3;
      const targetCamZ = 4.95 - norm * 0.55;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.2, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.2, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 3.2, delta);
      camera.lookAt(_camTarget);

      // Gentle counter turntable
      stageGroup.rotation.y = THREE.MathUtils.damp(
        stageGroup.rotation.y,
        -0.28 + norm * 0.56,
        3.6,
        delta
      );

      // Receipt smoothly prints upward out of the 80mm thermal printer
      const printReveal = THREE.MathUtils.smoothstep(norm, 0.08, 0.72);
      receiptMesh.position.y = THREE.MathUtils.lerp(0.54, 0.94, printReveal);
      receiptMesh.scale.y = THREE.MathUtils.lerp(0.35, 1.0, printReveal);

      // Subtle polish on top carton
      if (floatingCartons[1]) {
        floatingCartons[1].rotation.y = -0.18 + Math.sin(elapsedTotal * 1.6) * 0.06;
      }

      renderer.render(scene, camera);
      setProgress(Math.round(norm * 100));

      if (elapsedTotal >= INTRO_DURATION_SEC) {
        finishIntro();
        return;
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, [darkMode]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col justify-between transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${darkMode ? 'bg-[#090f1d] text-slate-100' : 'bg-[#f1f5f9] text-slate-900'}`}
    >
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Graceful Static Fallback when WebGL is Unavailable */}
      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-3 px-6">
            <img
              src={BILKOT_LOGO_URL}
              alt={BILKOT_APP_NAME}
              className="w-20 h-20 rounded-2xl bg-white p-1.5 mx-auto object-contain shadow-md"
            />
            <p className="font-display text-3xl font-bold tracking-tight">{BILKOT_APP_NAME}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Universal BillBook · GST &amp; Non-GST POS, Inventory &amp; Ledgers
            </p>
          </div>
        </div>
      )}

      {/* Top Minimal Brand Overlay */}
      <div className="relative z-10 flex items-center justify-between px-6 py-5 pointer-events-none">
        <div className="flex items-center gap-3">
          <img
            src={BILKOT_LOGO_URL}
            alt={BILKOT_APP_NAME}
            className="w-11 h-11 rounded-xl bg-white p-1 border border-slate-200 dark:border-slate-700 object-contain shadow-xs shrink-0"
          />
          <div className="space-y-0.5">
            <p className="font-display text-lg font-extrabold tracking-tight leading-tight">
              {BILKOT_APP_NAME}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Universal BillBook · POS Billing, Stock &amp; Party Accounting
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={finishIntro}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Skip Intro
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom Compact Progress Bar */}
      <div className="relative z-10 px-6 pb-7 flex flex-col items-center gap-2.5 pointer-events-none">
        <div className="w-full max-w-xs h-1 rounded-full bg-slate-300/80 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-brand-600 transition-transform duration-150 origin-left"
            style={{ transform: `scaleX(${Math.max(0.05, progress / 100)})` }}
          />
        </div>
        <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
          Preparing {BILKOT_APP_NAME} BillBook · {progress}%
        </p>
      </div>
    </div>
  );
}
