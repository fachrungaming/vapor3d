import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { auditSetTransition, evaluatePathPoint, lerpAngle } from '../lib/choreography';
import { metronome } from '../lib/metronome';
import type {
  CameraPreset,
  FieldConfig,
  FormationSet,
  LayerVisibility,
  LightingMode,
  Personnel,
  ProjectMeta,
} from '../lib/types';
import {
  createCoachConsole,
  createCone,
  createFlagpole,
  createPersonnelFigure,
  createPodium,
  type PersonnelRig,
} from './models';
import {
  createFieldCanvasTexture,
  createLabelSpriteTexture,
  createWallConcreteTexture,
  drawVideotronWorkspace,
} from './textures';

export interface DragHudState {
  memberId: string;
  code: string;
  name: string;
  screenX: number;
  screenY: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  distFromPrev: number;
  stepsFromPrev: number;
  snappedAxisX: boolean;
  snappedAxisY: boolean;
  batchCount: number;
  isHolding: boolean;
  isDragging: boolean;
  warning?: 'collision' | 'boundary' | 'step';
  propagateToNext: boolean;
}

export interface SceneInteractionCallbacks {
  onSelectMember: (id: string, multi: boolean) => void;
  onVideotronClick: () => void;
  onDragHud: (hud: DragHudState | null) => void;
  onDragMove: (
    setId: string,
    targetPositions: Record<string, { x: number; y: number; isBackstage?: boolean }>,
    delta: { dx: number; dy: number },
    baseSets: FormationSet[]
  ) => void;
  onDragCommit: (
    setId: string,
    targetPositions: Record<string, { x: number; y: number; isBackstage?: boolean }>,
    delta: { dx: number; dy: number },
    baseSets: FormationSet[],
    batchCount: number
  ) => void;
  onContextLost?: () => void;
}

export interface SceneSyncPayload {
  meta: ProjectMeta;
  field: FieldConfig;
  members: Personnel[];
  sets: FormationSet[];
  activeSetIndex: number;
  selectedMemberIds: string[];
  highlightMemberId: string | null;
  layers: LayerVisibility;
  progress: number;
  isPlaying: boolean;
  lighting: LightingMode;
  hologramEnabled: boolean;
  hologramScale: number;
  hologramAutoRotate: boolean;
  hologramShowLabels: boolean;
  videotronMode: 'split' | 'canvas' | 'cameras' | 'audit';
  snapToGrid: boolean;
  snapToCenterAxis: boolean;
  applyDeltaToNext: boolean;
  readOnlyViewer: boolean;
}

const HALL_W = 30;
const HALL_D = 26;
const HALL_H = 13.0; // 2.0x vertical height so Mezzanine sightlines are completely unobstructed
const MEZZ_Y = 5.4; // Lantai 2 elevation

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  // Primary Mezzanine U coach observation view overlooking entire L1 Training Field
  mezanin: { pos: [0, MEZZ_Y + 2.3, 10.6], target: [0, 0.9, -1.8] },
  // Ground floor L1 view
  lapangan: { pos: [9.5, 2.2, 8.8], target: [0, 1.0, -0.5] },
  // Danton / front field perspective looking toward troop
  danton: { pos: [0, 1.75, -8.5], target: [0, 1.1, 1.5] },
  // High top-down / drone perspective
  drone: { pos: [0, 12.1, 2.2], target: [0, 0, -0.5] },
  // Left & Right Mezzanine wings
  sayapKiri: { pos: [-11.8, MEZZ_Y + 2.0, 1.2], target: [0, 0.8, 0] },
  sayapKanan: { pos: [11.8, MEZZ_Y + 2.0, 1.2], target: [0, 0.8, 0] },
  // Backstage waiting area
  backstage: { pos: [-6.5, 3.0, 11.4], target: [0, 0.8, 8.8] },
  // Judge safety line perspective
  juri: { pos: [0, 1.9, -9.8], target: [0, 1.0, 0.5] },
  // Close-up of Interactive Hologram Projector on Mezzanine U
  hologram: { pos: [8.8, MEZZ_Y + 2.4, 8.8], target: [6.4, MEZZ_Y + 1.35, 6.2] },
  // Curved Videotron workspace wall
  videotron: { pos: [0, MEZZ_Y + 2.3, 4.2], target: [0, MEZZ_Y + 2.6, -12.3] },
};

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class VaforSceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();

  // Dynamic callbacks
  private callbacks: SceneInteractionCallbacks;

  // Groups
  private hallGroup = new THREE.Group();
  private fieldMesh: THREE.Mesh | null = null;
  private propsGroup = new THREE.Group();
  private personnelGroup = new THREE.Group();
  private pathGroup = new THREE.Group();
  private ghostPrevGroup = new THREE.Group();
  private ghostNextGroup = new THREE.Group();
  private collisionGroup = new THREE.Group();
  private boundaryGroup = new THREE.Group();
  private hologramGroup = new THREE.Group();
  private holoContent = new THREE.Group();
  private dragFeedbackGroup = new THREE.Group();
  private flagMesh: THREE.Mesh | null = null;

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private spotLights: THREE.PointLight[] = [];

  // Rigs & textures
  private rigs = new Map<string, PersonnelRig>();
  private lastMemberSignature = '';
  private lastFieldKey = '';
  private videotronCanvas: HTMLCanvasElement;
  private videotronCtx: CanvasRenderingContext2D;
  private videotronTex: THREE.CanvasTexture;
  private videotronMesh: THREE.Mesh | null = null;
  private wallMat: THREE.MeshStandardMaterial | null = null;
  private currentLighting: LightingMode = 'siang';

  // Camera transition & WASD state
  private transitionActive = false;
  private tourActive = false;
  private tourAngle = 0;
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private planeHit = new THREE.Vector3();

  // Press-and-hold drag state (3D direct editing)
  private activePointers = new Map<number, { x: number; y: number }>();
  private holdTimer: number | null = null;
  private pendingMemberId: string | null = null;
  private pendingPointerId: number | null = null;
  private pendingShiftKey = false;
  private isDraggingMember = false;
  private dragLeadMemberId: string | null = null;
  private dragBatchIds: string[] = [];
  private dragBaseSets: FormationSet[] | null = null;
  private dragStartPoses: Record<string, { x: number; y: number; facing: number }> = {};
  private dragLastPositions: Record<string, { x: number; y: number; isBackstage?: boolean }> = {};
  private dragLastDelta = { dx: 0, dy: 0 };
  private dragLastEmit = 0;
  private dragSnapX = false;
  private dragSnapY = false;

  // Latest synced state
  private state: SceneSyncPayload | null = null;
  private lastVideotronDraw = 0;
  private clockElapsed = 0;

  // Offscreen camera for Multi-POV snapshots
  private snapCam = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 100);
  private snapRendererCanvas = document.createElement('canvas');

  constructor(
    container: HTMLElement,
    callbacks: SceneInteractionCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;

    // Detect software WebGL strictly for rendering cost (never alters scene content)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    container.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbd5e1);
    this.scene.fog = new THREE.FogExp2(0xcbd5e1, 0.011);

    // Procedural Studio Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.15, 140);
    this.camera.position.set(...CAMERA_PRESETS.mezanin.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxDistance = 36;
    this.controls.minDistance = 1.8;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(...CAMERA_PRESETS.mezanin.target);
    this.controls.addEventListener('start', () => {
      this.transitionActive = false;
      this.tourActive = false;
    });

    // Videotron dynamic canvas texture (1024x512 crisp anisotropic)
    this.videotronCanvas = document.createElement('canvas');
    this.videotronCanvas.width = 1024;
    this.videotronCanvas.height = 512;
    this.videotronCtx = this.videotronCanvas.getContext('2d')!;
    this.videotronTex = new THREE.CanvasTexture(this.videotronCanvas);
    this.videotronTex.colorSpace = THREE.SRGBColorSpace;
    this.videotronTex.anisotropy = this.maxAniso;

    this.setupLighting();
    this.buildArchitecture();
    this.buildHologramProjector();

    this.scene.add(
      this.hallGroup,
      this.propsGroup,
      this.personnelGroup,
      this.pathGroup,
      this.ghostPrevGroup,
      this.ghostNextGroup,
      this.collisionGroup,
      this.boundaryGroup,
      this.hologramGroup,
      this.dragFeedbackGroup
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.95);
    this.hemiLight.position.set(0, HALL_H, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 1.8);
    this.keyLight.position.set(10, 14, 8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 16;
    this.keyLight.shadow.camera.bottom = -16;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 42;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.fillLight.position.set(-12, 9, -8);
    this.scene.add(this.fillLight);

    // Overhead indoor training lights
    const positions: [number, number, number][] = [
      [-8, HALL_H - 1.1, -4],
      [8, HALL_H - 1.1, -4],
      [0, HALL_H - 1.1, 4],
    ];
    positions.forEach(([x, y, z]) => {
      const pl = new THREE.PointLight(0xe0f2fe, 0.8, 32, 1.2);
      pl.position.set(x, y, z);
      this.scene.add(pl);
      this.spotLights.push(pl);
    });
  }

  public setLightingMode(mode: LightingMode): void {
    this.currentLighting = mode;
    const isDay = mode === 'siang';
    const bgHex = isDay ? 0xcbd5e1 : 0x0b1220;
    this.scene.background = new THREE.Color(bgHex);
    (this.scene.fog as THREE.FogExp2).color.setHex(bgHex);
    (this.scene.fog as THREE.FogExp2).density = isDay ? 0.009 : 0.014;

    this.hemiLight.intensity = isDay ? 0.95 : 0.4;
    this.hemiLight.color.setHex(isDay ? 0xdbeafe : 0x38bdf8);
    this.keyLight.intensity = isDay ? 1.8 : 0.65;
    this.keyLight.color.setHex(isDay ? 0xfff7ed : 0xbfdbfe);
    this.fillLight.intensity = isDay ? 0.65 : 0.35;
    this.spotLights.forEach((pl) => {
      pl.intensity = isDay ? 0.6 : 1.75;
      pl.color.setHex(isDay ? 0xf8fafc : 0x7dd3fc);
    });

    if (this.wallMat) {
      this.wallMat.map?.dispose();
      this.wallMat.map = createWallConcreteTexture(isDay, this.maxAniso);
      this.wallMat.needsUpdate = true;
    }
    this.lastFieldKey = ''; // force field texture refresh
  }

  private buildArchitecture(): void {
    const wallTex = createWallConcreteTexture(true, this.maxAniso);
    this.wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.85,
      metalness: 0.04,
      side: THREE.FrontSide,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.32,
      metalness: 0.82,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x263142,
      roughness: 0.48,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const redTrimMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.38,
      metalness: 0.2,
    });

    // Base sub-floor beneath field so nothing ever leaks below y=0
    const subFloor = new THREE.Mesh(
      new THREE.BoxGeometry(HALL_W + 2, 0.3, HALL_D + 2),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
    );
    subFloor.position.y = -0.16;
    subFloor.receiveShadow = true;
    this.hallGroup.add(subFloor);

    // Outer walls (2.0x height)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, HALL_H, 0.4), this.wallMat);
    backWall.position.set(0, HALL_H / 2, -HALL_D / 2);
    backWall.receiveShadow = true;
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, HALL_H, 0.4), this.wallMat);
    frontWall.position.set(0, HALL_H / 2, HALL_D / 2);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, HALL_H, HALL_D), this.wallMat);
    leftWall.position.set(-HALL_W / 2, HALL_H / 2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, HALL_H, HALL_D), this.wallMat);
    rightWall.position.set(HALL_W / 2, HALL_H / 2, 0);
    this.hallGroup.add(backWall, frontWall, leftWall, rightWall);

    // Roof ceiling & steel trusses
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(HALL_W + 0.6, 0.35, HALL_D + 0.6),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 })
    );
    roof.position.y = HALL_H;
    this.hallGroup.add(roof);

    for (let z = -10; z <= 10; z += 5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(HALL_W - 0.5, 0.38, 0.28), steelMat);
      beam.position.set(0, HALL_H - 0.35, z);
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(HALL_W - 8, 0.06, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xf0f9ff })
      );
      ledStrip.position.set(0, HALL_H - 0.56, z);
      this.hallGroup.add(beam, ledStrip);
    }

    // Perimeter columns (kept tightly against walls so Mezzanine sightlines stay clear)
    for (const sx of [-1, 1]) {
      for (const z of [-11, -3.5, 4, 11]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, HALL_H, 0.55), steelMat);
        col.position.set(sx * (HALL_W / 2 - 0.38), HALL_H / 2, z);
        col.castShadow = true;
        this.hallGroup.add(col);
      }
    }

    // ─── LANTAI 2: U-SHAPED MEZZANINE OBSERVATION DECK (~50% area of L1) ───
    // Opens toward the rear Videotron wall (-Z) and overlooks the central training field void!
    const mezzThickness = 0.28;
    const southW = HALL_W - 0.4;
    const southD = 5.4;
    const wingW = 4.6;
    const wingD = 12.2;

    const mezzSouth = new THREE.Mesh(new THREE.BoxGeometry(southW, mezzThickness, southD), deckMat);
    mezzSouth.position.set(0, MEZZ_Y - mezzThickness / 2, HALL_D / 2 - southD / 2 - 0.2);
    mezzSouth.receiveShadow = true;
    mezzSouth.castShadow = true;

    const mezzLeft = new THREE.Mesh(new THREE.BoxGeometry(wingW, mezzThickness, wingD), deckMat);
    mezzLeft.position.set(-HALL_W / 2 + wingW / 2 + 0.2, MEZZ_Y - mezzThickness / 2, 1.4);
    mezzLeft.receiveShadow = true;

    const mezzRight = new THREE.Mesh(new THREE.BoxGeometry(wingW, mezzThickness, wingD), deckMat);
    mezzRight.position.set(HALL_W / 2 - wingW / 2 - 0.2, MEZZ_Y - mezzThickness / 2, 1.4);
    mezzRight.receiveShadow = true;

    this.hallGroup.add(mezzSouth, mezzLeft, mezzRight);

    // Red reference elevation trim line around the U-shaped Mezzanine edge
    const trimSouth = new THREE.Mesh(new THREE.BoxGeometry(southW - wingW * 2, 0.14, 0.12), redTrimMat);
    trimSouth.position.set(0, MEZZ_Y - 0.08, HALL_D / 2 - southD - 0.22);
    const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, wingD + 0.2), redTrimMat);
    trimLeft.position.set(-HALL_W / 2 + wingW + 0.22, MEZZ_Y - 0.08, 1.4);
    const trimRight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, wingD + 0.2), redTrimMat);
    trimRight.position.set(HALL_W / 2 - wingW - 0.22, MEZZ_Y - 0.08, 1.4);
    this.hallGroup.add(trimSouth, trimLeft, trimRight);

    // Glass Railing along the inner U void (`depthWrite: false`, `renderOrder: 5`)
    const makeRailing = (w: number, x: number, z: number, rotY = 0) => {
      const rg = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.05), glassMat);
      glass.position.y = 0.56;
      glass.renderOrder = 5;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, 0.065), steelMat);
      topRail.position.y = 1.1;
      const botRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.06), steelMat);
      botRail.position.y = 0.04;
      rg.add(glass, topRail, botRail);
      // Posts
      const count = Math.max(2, Math.round(w / 2.6));
      for (let i = 0; i <= count; i++) {
        const px = -w / 2 + (i / count) * w;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.05), steelMat);
        post.position.set(px, 0.55, 0);
        rg.add(post);
      }
      rg.position.set(x, MEZZ_Y, z);
      rg.rotation.y = rotY;
      this.hallGroup.add(rg);
    };

    const innerZ = HALL_D / 2 - southD - 0.25;
    makeRailing(southW - wingW * 2, 0, innerZ, 0);
    makeRailing(wingD, -HALL_W / 2 + wingW + 0.25, 1.4, Math.PI / 2);
    makeRailing(wingD, HALL_W / 2 - wingW - 0.25, 1.4, Math.PI / 2);

    // Mezzanine vertical support struts placed cleanly at corners only
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, MEZZ_Y, 12), steelMat);
      strut.position.set(sx * (HALL_W / 2 - wingW - 0.1), MEZZ_Y / 2, innerZ + 0.2);
      strut.castShadow = true;
      this.hallGroup.add(strut);
    }

    // Access staircase connecting L1 <-> L2 along the left inner corner
    const stairGroup = new THREE.Group();
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.38), steelMat);
      tread.position.set(0, t * MEZZ_Y + 0.2, -t * 5.2);
      stairGroup.add(tread);
    }
    stairGroup.position.set(-HALL_W / 2 + 1.8, 0, 1.0);
    this.hallGroup.add(stairGroup);

    // Angled 3-Segment Coach Console Desk & 3 Laptops on South Mezzanine (centered overlooking Videotron)
    const consoleDesk = createCoachConsole();
    consoleDesk.position.set(-2.2, MEZZ_Y, 9.9);
    this.hallGroup.add(consoleDesk);

    // ─── SLIM CURVED CONCAVE VIDEOTRON (Rear Wall facing Mezzanine U) ───
    const screenRadius = 24;
    const screenArc = 0.72; // gentle concave wrap-around
    const screenH = 6.2;
    const geo = new THREE.CylinderGeometry(
      screenRadius,
      screenRadius,
      screenH,
      40,
      1,
      true,
      Math.PI - screenArc / 2,
      screenArc
    );
    // Flip normals inward so viewer on +Z sees concave screen facing Mezzanine U
    geo.scale(-1, 1, 1);
    const vMat = new THREE.MeshBasicMaterial({ map: this.videotronTex });
    this.videotronMesh = new THREE.Mesh(geo, vMat);
    this.videotronMesh.position.set(0, MEZZ_Y + 2.8, -HALL_D / 2 + 24.4);
    this.videotronMesh.userData.isVideotron = true;
    this.hallGroup.add(this.videotronMesh);

    // Slim dark metallic backing frame behind videotron
    const frameGeo = new THREE.CylinderGeometry(
      screenRadius + 0.16,
      screenRadius + 0.16,
      screenH + 0.42,
      40,
      1,
      true,
      Math.PI - (screenArc + 0.03) / 2,
      screenArc + 0.03
    );
    const frameMat = steelMat.clone();
    frameMat.side = THREE.DoubleSide;
    const vFrame = new THREE.Mesh(frameGeo, frameMat);
    vFrame.position.copy(this.videotronMesh.position);
    vFrame.position.z -= 0.06;
    this.hallGroup.add(vFrame);
  }

  /**
   * Interactive 3D Hologram Projector on Mezzanine U (RC-04).
   */
  private buildHologramProjector(): void {
    this.hologramGroup.position.set(6.4, MEZZ_Y, 9.6);

    const padMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.85 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.32, 0.2, 32), padMat);
    base.position.y = 0.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 10, 48), glowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.21;

    // Holographic projection cone (depthWrite: false)
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 1.9, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    cone.rotation.x = Math.PI;
    cone.position.y = 1.15;

    this.holoContent.position.y = 1.05;
    this.hologramGroup.add(base, ring, cone, this.holoContent);
  }

  public sync(payload: SceneSyncPayload): void {
    this.state = payload;
    if (payload.lighting !== this.currentLighting) {
      this.setLightingMode(payload.lighting);
    }

    // 1. Rebuild Field Floor texture if dimensions/grid/lighting/props changed
    const propsSig = payload.field.props.map((p) => `${p.id}:${p.x}:${p.y}:${p.rotation ?? 0}:${p.color ?? ''}`).join(',');
    const fKey = `${payload.field.width}x${payload.field.height}x${payload.field.gridStep}x${payload.field.backstageDepth}x${payload.field.showGrid}x${payload.field.showCenterLines}x${payload.lighting}|${propsSig}`;
    if (fKey !== this.lastFieldKey) {
      this.lastFieldKey = fKey;
      const totalW = payload.field.width + 6;
      const totalH = payload.field.height + payload.field.backstageDepth + payload.field.judgeBuffer + 4;
      if (this.fieldMesh) {
        this.scene.remove(this.fieldMesh);
        this.fieldMesh.geometry.dispose();
        (this.fieldMesh.material as THREE.MeshStandardMaterial).map?.dispose();
        (this.fieldMesh.material as THREE.Material).dispose();
      }
      const tex = createFieldCanvasTexture(payload.field, payload.lighting, this.maxAniso);
      this.fieldMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(totalW, totalH),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -1 })
      );
      this.fieldMesh.rotation.x = -Math.PI / 2;
      const offsetY = (payload.field.judgeBuffer - payload.field.backstageDepth) * 0.5;
      this.fieldMesh.position.set(0, 0.005, -offsetY);
      this.fieldMesh.receiveShadow = true;
      this.scene.add(this.fieldMesh);

      this.rebuildProps(payload.field);
    }

    this.propsGroup.visible = payload.field.showProps;

    // 2. Rebuild Personnel 3D Rigs if crew roster changed
    const mSig = payload.members.map((m) => `${m.id}:${m.label}:${m.color}:${m.group ?? ''}:${m.shape ?? ''}`).join('|');
    if (mSig !== this.lastMemberSignature) {
      this.lastMemberSignature = mSig;
      this.personnelGroup.clear();
      this.rigs.clear();
      payload.members.forEach((m) => {
        const rig = createPersonnelFigure(m);
        this.rigs.set(m.id, rig);
        this.personnelGroup.add(rig.group);
      });
    }

    this.personnelGroup.visible = payload.layers.personnel;
    this.pathGroup.visible = payload.layers.pathways;
    this.ghostPrevGroup.visible = payload.layers.ghostPrev;
    this.ghostNextGroup.visible = payload.layers.ghostNext;
    this.boundaryGroup.visible = payload.layers.boundaries;
    this.collisionGroup.visible = payload.layers.collisions;
    this.hologramGroup.visible = payload.hologramEnabled;

    // 3. Rebuild static layers for active set (pathways, ghosts, boundaries, collisions, hologram)
    this.rebuildLayers(payload);

    // 4. Refresh Videotron Workspace texture
    this.refreshVideotron(true);
  }

  private rebuildProps(field: FieldConfig): void {
    this.propsGroup.clear();
    this.flagMesh = null;
    field.props.forEach((p) => {
      // Field coordinates: +y is front (toward judge), which maps to -Z in Three.js
      if (p.type === 'flagpole') {
        const { group, flagMesh } = createFlagpole();
        group.position.set(p.x, 0, -p.y);
        group.rotation.y = ((p.rotation ?? 0) * Math.PI) / 180;
        this.flagMesh = flagMesh;
        this.propsGroup.add(group);
      } else if (p.type === 'podium') {
        const pod = createPodium();
        pod.position.set(p.x, 0, -p.y);
        pod.rotation.y = ((p.rotation ?? 0) * Math.PI) / 180;
        this.propsGroup.add(pod);
      } else if (p.type === 'judgeZone') {
        const zone = new THREE.Mesh(
          new THREE.PlaneGeometry(3.2, 1.4),
          new THREE.MeshBasicMaterial({
            color: p.color ?? 0xef4444,
            transparent: true,
            opacity: (p.opacity ?? 0.65) * 0.45,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        zone.rotation.x = -Math.PI / 2;
        zone.rotation.z = ((p.rotation ?? 0) * Math.PI) / 180;
        zone.position.set(p.x, 0.04, -p.y);
        this.propsGroup.add(zone);
      } else {
        const cone = createCone();
        cone.position.set(p.x, 0, -p.y);
        this.propsGroup.add(cone);
      }
    });
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Sprite) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material?.dispose();
      }
    }
  }

  private rebuildLayers(payload: SceneSyncPayload): void {
    const currSet = payload.sets[payload.activeSetIndex];
    const prevSet = payload.activeSetIndex > 0 ? payload.sets[payload.activeSetIndex - 1] : null;
    const nextSet = payload.activeSetIndex < payload.sets.length - 1 ? payload.sets[payload.activeSetIndex + 1] : null;
    if (!currSet) return;

    const audit = auditSetTransition(
      prevSet,
      currSet,
      payload.members,
      payload.field,
      payload.meta.minSpacingThreshold,
      payload.meta.maxStepThreshold
    );
    const stepWarnSet = new Set(audit.stepIssues.map((i) => i.memberId));

    // Curved Pathways (F-3.6)
    this.clearGroup(this.pathGroup);
    if (prevSet && payload.layers.pathways) {
      payload.members.forEach((m) => {
        const a = prevSet.poses[m.id];
        const b = currSet.poses[m.id];
        if (!a || !b) return;
        const pts: THREE.Vector3[] = [];
        for (let s = 0; s <= 18; s++) {
          const p = evaluatePathPoint(a, b, s / 18);
          pts.push(new THREE.Vector3(p.x, 0.06, -p.y));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const isWarn = stepWarnSet.has(m.id);
        const mat = new THREE.LineBasicMaterial({
          color: isWarn ? 0xf97316 : new THREE.Color(m.color),
          transparent: true,
          opacity: isWarn ? 0.95 : 0.65,
        });
        this.pathGroup.add(new THREE.Line(geo, mat));
      });
    }

    // Ghost Overlays (Prev blue 35% / Next green 35%)
    this.clearGroup(this.ghostPrevGroup);
    if (prevSet && payload.layers.ghostPrev) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.35, depthWrite: false });
      payload.members.forEach((m) => {
        const p = prevSet.poses[m.id];
        if (!p) return;
        const ghost = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.35, 10), mat);
        ghost.position.set(p.x, 0.68, -p.y);
        this.ghostPrevGroup.add(ghost);
      });
    }

    this.clearGroup(this.ghostNextGroup);
    if (nextSet && payload.layers.ghostNext) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.35, depthWrite: false });
      payload.members.forEach((m) => {
        const p = nextSet.poses[m.id];
        if (!p) return;
        const ghost = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.35, 10), mat);
        ghost.position.set(p.x, 0.68, -p.y);
        this.ghostNextGroup.add(ghost);
      });
    }

    // Boundary & Judge Zone 3D Lines
    this.clearGroup(this.boundaryGroup);
    if (payload.layers.boundaries) {
      const hw = payload.field.width / 2;
      const hh = payload.field.height / 2;
      const pts = [
        new THREE.Vector3(-hw, 0.09, -hh),
        new THREE.Vector3(hw, 0.09, -hh),
        new THREE.Vector3(hw, 0.09, hh),
        new THREE.Vector3(-hw, 0.09, hh),
        new THREE.Vector3(-hw, 0.09, -hh),
      ];
      this.boundaryGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 0xf8fafc })
        )
      );
      // Red zone warning line along judge side
      const jzPts = [
        new THREE.Vector3(-hw, 0.1, -hh - payload.field.judgeBuffer),
        new THREE.Vector3(hw, 0.1, -hh - payload.field.judgeBuffer),
      ];
      this.boundaryGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(jzPts),
          new THREE.LineBasicMaterial({ color: 0xef4444 })
        )
      );
    }

    // Collision markers
    this.clearGroup(this.collisionGroup);
    if (payload.layers.collisions) {
      audit.collisions.forEach((c) => {
        const marker = new THREE.Mesh(
          new THREE.TorusGeometry(0.55, 0.055, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.9 })
        );
        marker.rotation.x = Math.PI / 2;
        marker.position.set(c.x, 0.12, -c.y);
        marker.userData.isCollisionPulse = true;
        this.collisionGroup.add(marker);
      });
    }

    // Warning ring per member
    const warnMembers = new Set<string>([
      ...audit.collisions.flatMap((c) => [c.memberA, c.memberB]),
      ...audit.boundaryIssues.map((b) => b.memberId),
    ]);
    payload.members.forEach((m) => {
      const rig = this.rigs.get(m.id);
      if (!rig) return;
      const isSelected = payload.selectedMemberIds.includes(m.id);
      const isHighlighted = payload.highlightMemberId === m.id;
      rig.warningRing.visible = payload.layers.collisions && warnMembers.has(m.id);
      rig.labelSprite.visible = payload.layers.labels;
      const ringMat = rig.baseRing.material as THREE.MeshStandardMaterial;
      ringMat.color.set(m.color);
      ringMat.emissive.set(m.color);
      ringMat.emissiveIntensity = isHighlighted ? 1.1 : isSelected ? 0.85 : 0.2;
      rig.baseRing.scale.setScalar(isHighlighted ? 1.45 : isSelected ? 1.25 : 1.0);
    });

    // Hologram Miniature Mirror (RC-04)
    this.clearGroup(this.holoContent);
    if (payload.hologramEnabled) {
      const hs = 0.095 * payload.hologramScale;
      const hw = payload.field.width * hs;
      const hh = payload.field.height * hs;
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(hw, hh),
        new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      plane.rotation.x = -Math.PI / 2;
      this.holoContent.add(plane);

      const borderPts = [
        new THREE.Vector3(-hw / 2, 0.005, -hh / 2),
        new THREE.Vector3(hw / 2, 0.005, -hh / 2),
        new THREE.Vector3(hw / 2, 0.005, hh / 2),
        new THREE.Vector3(-hw / 2, 0.005, hh / 2),
        new THREE.Vector3(-hw / 2, 0.005, -hh / 2),
      ];
      this.holoContent.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(borderPts),
          new THREE.LineBasicMaterial({ color: 0x7dd3fc })
        )
      );

      payload.members.forEach((m) => {
        const a = prevSet?.poses[m.id] ?? currSet.poses[m.id];
        const b = currSet.poses[m.id] ?? a;
        if (!a || !b) return;
        const pt = prevSet ? evaluatePathPoint(a, b, payload.progress) : b;
        const dot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055 * payload.hologramScale, 0.055 * payload.hologramScale, 0.19 * payload.hologramScale, 10),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(m.color), transparent: true, opacity: 0.9 })
        );
        dot.position.set(pt.x * hs, 0.1 * payload.hologramScale, -pt.y * hs);
        this.holoContent.add(dot);

        if (payload.hologramShowLabels && payload.members.length <= 24) {
          const tex = createLabelSpriteTexture(m.label || m.code, 'rgba(2,132,199,0.7)', '#ffffff');
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
          sp.position.set(pt.x * hs, 0.3 * payload.hologramScale, -pt.y * hs);
          sp.scale.set(0.32 * payload.hologramScale, 0.08 * payload.hologramScale, 1);
          this.holoContent.add(sp);
        }
      });
    }
  }

  private refreshVideotron(force = false): void {
    if (!this.state) return;
    const now = performance.now();
    if (!force && now - this.lastVideotronDraw < 280) return;
    this.lastVideotronDraw = now;
    drawVideotronWorkspace(
      this.videotronCtx,
      this.videotronCanvas.width,
      this.videotronCanvas.height,
      this.state.meta,
      this.state.field,
      this.state.members,
      this.state.sets,
      this.state.activeSetIndex,
      this.state.progress,
      this.state.videotronMode
    );
    this.videotronTex.needsUpdate = true;
  }

  public flyToPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return;
    _camTargetPos.set(...cfg.pos);
    _camTargetLook.set(...cfg.target);
    this.transitionActive = true;
    this.tourActive = false;
  }

  public setTourActive(val: boolean): void {
    this.tourActive = val;
    if (val) this.transitionActive = false;
  }

  /**
   * Captures a live dataURL snapshot for Multi-POV camera wall (round-robin throttled RC-03).
   */
  public captureCameraSnapshot(preset: CameraPreset, width = 320, height = 180): string {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return '';
    this.snapCam.aspect = width / height;
    this.snapCam.position.set(...cfg.pos);
    this.snapCam.lookAt(...cfg.target);
    this.snapCam.updateProjectionMatrix();

    const prevW = this.renderer.domElement.width;
    const prevH = this.renderer.domElement.height;
    const prevPR = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.snapCam);

    this.snapRendererCanvas.width = width;
    this.snapRendererCanvas.height = height;
    const sctx = this.snapRendererCanvas.getContext('2d');
    sctx?.drawImage(this.renderer.domElement, 0, 0, width, height);

    this.renderer.setPixelRatio(prevPR);
    this.renderer.setSize(prevW / prevPR, prevH / prevPR, false);
    this.renderer.render(this.scene, this.camera);

    return this.snapRendererCanvas.toDataURL('image/jpeg', 0.78);
  }

  /**
   * Records local animated video (WebM/MP4 via MediaRecorder) with synthesized Web Audio Metronome track (F-4.2).
   * Duration is unrestricted and follows the caller's calculated durationMs (totalCounts / BPM * 60000).
   */
  public async recordVideoWithMetronome(
    bpm: number,
    onStartPlayback: () => void,
    onProgress: (pct: number, elapsedMs: number) => void,
    durationMs: number,
    options?: { stopSignal?: AbortSignal; manageMetronome?: boolean }
  ): Promise<{ blob: Blob; ext: string }> {
    const safeBpm = Math.max(40, Math.min(240, bpm));
    const safeDurationMs = Math.max(500, Math.round(durationMs));
    const manageMetronome = options?.manageMetronome ?? false;
    const stopSignal = options?.stopSignal;

    const canvasStream = this.renderer.domElement.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    const audioStream = metronome.getStream();
    if (audioStream) {
      audioStream.getAudioTracks().forEach((t) => tracks.push(t));
    }
    const combined = new MediaStream(tracks);
    const mime = MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const recorder = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const done = new Promise<{ blob: Blob; ext: string }>((resolve) => {
      recorder.onstop = () => {
        canvasStream.getTracks().forEach((t) => t.stop());
        resolve({ blob: new Blob(chunks, { type: mime }), ext });
      };
    });

    onStartPlayback();
    recorder.start(250);

    const startT = performance.now();
    const beatMs = 60000 / safeBpm;
    let nextBeatIdx = 0;

    if (manageMetronome) {
      metronome.playBeat(true, true);
      nextBeatIdx = 1;
    }

    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearInterval(timer);
        if (stopSignal) {
          stopSignal.removeEventListener('abort', finish);
        }
        resolve();
      };

      if (stopSignal) {
        if (stopSignal.aborted) {
          finish();
          return;
        }
        stopSignal.addEventListener('abort', finish, { once: true });
      }

      const timer = window.setInterval(() => {
        const elapsed = performance.now() - startT;
        if (manageMetronome && elapsed >= nextBeatIdx * beatMs && elapsed < safeDurationMs) {
          metronome.playBeat(nextBeatIdx % 4 === 0, true);
          nextBeatIdx++;
        }
        const pct = Math.min(100, Math.round((elapsed / safeDurationMs) * 100));
        onProgress(pct, Math.min(safeDurationMs, elapsed));
        if (elapsed >= safeDurationMs) {
          finish();
        }
      }, 40);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const finalElapsed = Math.min(safeDurationMs, performance.now() - startT);
    onProgress(stopSignal?.aborted ? Math.round((finalElapsed / safeDurationMs) * 100) : 100, finalElapsed);
    return done;
  }

  private bindEvents(): void {
    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const dom = this.renderer.domElement;

    const updateDragFeedback = (
      leadId: string,
      positions: Record<string, { x: number; y: number; isBackstage?: boolean }>,
      snappedX: boolean,
      snappedY: boolean
    ) => {
      this.clearGroup(this.dragFeedbackGroup);
      if (!this.state) return;

      const field = this.state.field;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.95 });
      const ghostMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.28, depthWrite: false });
      const lineMat = new THREE.LineBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.85 });

      Object.entries(positions).forEach(([id, pos]) => {
        // Active rose ring at feet
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.048, 8, 28), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(pos.x, 0.08, -pos.y);
        this.dragFeedbackGroup.add(ring);

        // Start ghost cylinder + connector line
        const sp = this.dragStartPoses[id];
        if (sp && Math.hypot(pos.x - sp.x, pos.y - sp.y) > 0.08) {
          const ghost = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.38, 12), ghostMat);
          ghost.position.set(sp.x, 0.69, -sp.y);
          this.dragFeedbackGroup.add(ghost);

          const linePts = [
            new THREE.Vector3(sp.x, 0.12, -sp.y),
            new THREE.Vector3(pos.x, 0.12, -pos.y),
          ];
          this.dragFeedbackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), lineMat));
        }
      });

      // Highlight center axis snap guide lines when snapped to X=0 or Y=0
      if (snappedX) {
        const axisMat = new THREE.LineBasicMaterial({ color: 0xf43f5e });
        const pts = [
          new THREE.Vector3(0, 0.11, -field.height / 2 - field.judgeBuffer),
          new THREE.Vector3(0, 0.11, field.height / 2 + field.backstageDepth),
        ];
        this.dragFeedbackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), axisMat));
      }
      if (snappedY) {
        const axisMat = new THREE.LineBasicMaterial({ color: 0xf43f5e });
        const pts = [
          new THREE.Vector3(-field.width / 2 - 1.5, 0.11, 0),
          new THREE.Vector3(field.width / 2 + 1.5, 0.11, 0),
        ];
        this.dragFeedbackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), axisMat));
      }

      // Elevate subtle ring scale on lead rig
      const leadRig = this.rigs.get(leadId);
      if (leadRig) leadRig.baseRing.scale.setScalar(1.45);
    };

    const clearDragState = () => {
      if (this.holdTimer !== null) {
        window.clearTimeout(this.holdTimer);
        this.holdTimer = null;
      }
      this.pendingMemberId = null;
      this.pendingPointerId = null;
      this.isDraggingMember = false;
      this.dragLeadMemberId = null;
      this.dragBatchIds = [];
      this.dragBaseSets = null;
      this.dragStartPoses = {};
      this.dragLastPositions = {};
      this.dragLastDelta = { dx: 0, dy: 0 };
      this.dragSnapX = false;
      this.dragSnapY = false;
      this.clearGroup(this.dragFeedbackGroup);
      dom.style.cursor = 'grab';
      this.controls.enabled = true;
      this.callbacks.onDragHud(null);
    };

    const computeHudForDrag = (
      screenX: number,
      screenY: number,
      leadId: string,
      isHolding: boolean,
      isDragging: boolean
    ): DragHudState | null => {
      if (!this.state) return null;
      const member = this.state.members.find((m) => m.id === leadId);
      const currSet = this.state.sets[this.state.activeSetIndex];
      const prevSet = this.state.activeSetIndex > 0 ? this.state.sets[this.state.activeSetIndex - 1] : null;
      if (!member || !currSet) return null;
      const pos = this.dragLastPositions[leadId] ?? currSet.poses[leadId] ?? { x: 0, y: 0 };
      const prevPose = prevSet?.poses[leadId];
      const distFromPrev = prevPose ? Math.hypot(pos.x - prevPose.x, pos.y - prevPose.y) : 0;
      const stepsFromPrev = distFromPrev / Math.max(0.1, this.state.field.gridStep);

      let warning: DragHudState['warning'];
      const hw = this.state.field.width / 2;
      const hh = this.state.field.height / 2;
      if (Math.abs(pos.x) > hw || pos.y > hh || pos.y < -hh - this.state.field.backstageDepth) {
        warning = 'boundary';
      } else {
        // Quick collision distance check against all other members in active set
        for (const other of this.state.members) {
          if (other.id === leadId) continue;
          const op = this.dragLastPositions[other.id] ?? currSet.poses[other.id];
          if (!op) continue;
          if (Math.hypot(pos.x - op.x, pos.y - op.y) < this.state.meta.minSpacingThreshold) {
            warning = 'collision';
            break;
          }
        }
        if (!warning && prevPose && distFromPrev / Math.max(1, currSet.counts) > this.state.meta.maxStepThreshold) {
          warning = 'step';
        }
      }

      return {
        memberId: member.id,
        code: member.code,
        name: member.name,
        screenX,
        screenY,
        x: pos.x,
        y: pos.y,
        dx: this.dragLastDelta.dx,
        dy: this.dragLastDelta.dy,
        distFromPrev,
        stepsFromPrev,
        snappedAxisX: this.dragSnapX,
        snappedAxisY: this.dragSnapY,
        batchCount: Math.max(1, this.dragBatchIds.length),
        isHolding,
        isDragging,
        warning,
        propagateToNext: this.state.applyDeltaToNext,
      };
    };

    const setPointerNDC = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch-to-zoom immediately takes priority over dragging!
      if (this.activePointers.size >= 2) {
        if (this.isDraggingMember || this.pendingMemberId) {
          clearDragState();
        }
        this.controls.enabled = true;
        return;
      }

      this.pointerDownPos = { x: e.clientX, y: e.clientY };

      if (!this.state || this.state.readOnlyViewer || this.state.isPlaying) return;

      setPointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitMeshes = Array.from(this.rigs.values()).map((r) => r.hitBox);
      const hits = this.raycaster.intersectObjects(hitMeshes, false);
      if (hits.length === 0) return;

      const memberId = hits[0].object.userData.memberId as string;
      const member = this.state.members.find((m) => m.id === memberId);
      const currSet = this.state.sets[this.state.activeSetIndex];
      if (!member || !currSet) return;

      // Capture pointer down over participant: pause camera orbit while checking hold threshold
      this.pendingMemberId = memberId;
      this.pendingPointerId = e.pointerId;
      this.pendingShiftKey = e.shiftKey;
      this.controls.enabled = false;

      // Snapshot current poses for hold/drag
      this.dragBaseSets = JSON.parse(JSON.stringify(this.state.sets));
      this.dragStartPoses = {};
      Object.entries(currSet.poses).forEach(([id, p]) => {
        this.dragStartPoses[id] = { x: p.x, y: p.y, facing: p.facing };
      });
      this.dragLastPositions = {};

      // Subtle holding indicator ring
      const initPos = currSet.poses[memberId];
      if (initPos) {
        this.dragLastPositions[memberId] = { x: initPos.x, y: initPos.y, isBackstage: initPos.isBackstage };
        updateDragFeedback(memberId, this.dragLastPositions, false, false);
        this.callbacks.onDragHud(computeHudForDrag(e.clientX, e.clientY, memberId, true, false));
      }

      const holdMs = e.pointerType === 'touch' ? 180 : 150;
      this.holdTimer = window.setTimeout(() => {
        this.holdTimer = null;
        if (this.pendingMemberId !== memberId || this.activePointers.size !== 1 || !this.state) return;

        // Enter active Press-and-Hold Drag Mode! (All markers equally draggable)
        navigator.vibrate?.(18);
        this.isDraggingMember = true;
        this.dragLeadMemberId = memberId;
        dom.style.cursor = 'grabbing';

        // Multi-select batch drag if grabbed member is part of multi-selection
        const selected = this.state.selectedMemberIds;
        if (selected.includes(memberId) && selected.length > 1) {
          this.dragBatchIds = [...selected];
        } else {
          this.dragBatchIds = [memberId];
          this.callbacks.onSelectMember(memberId, false);
        }

        this.dragLastPositions = {};
        this.dragBatchIds.forEach((id) => {
          const sp = this.dragStartPoses[id];
          if (sp) this.dragLastPositions[id] = { x: sp.x, y: sp.y };
        });

        updateDragFeedback(memberId, this.dragLastPositions, false, false);
        this.callbacks.onDragHud(computeHudForDrag(this.pointerDownPos.x, this.pointerDownPos.y, memberId, false, true));
      }, holdMs);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.activePointers.size >= 2) {
        if (this.isDraggingMember || this.pendingMemberId) clearDragState();
        this.controls.enabled = true;
        return;
      }

      // If still waiting for hold threshold and user swipes away decisively, cancel hold & allow camera orbit
      if (!this.isDraggingMember && this.pendingMemberId && e.pointerId === this.pendingPointerId) {
        const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        const cancelDist = e.pointerType === 'touch' ? 14 : 9;
        if (moveDist > cancelDist) {
          clearDragState();
          this.controls.enabled = true;
        }
        return;
      }

      if (!this.isDraggingMember || e.pointerId !== this.pendingPointerId || !this.state || !this.dragLeadMemberId) {
        return;
      }

      setPointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) return;

      const field = this.state.field;
      const currSet = this.state.sets[this.state.activeSetIndex];
      const leadStart = this.dragStartPoses[this.dragLeadMemberId];
      if (!currSet || !leadStart) return;

      // Convert Three.js world (wx, wz) -> Vafor field (fx = wx, fy = -wz)
      let fx = this.planeHit.x;
      let fy = -this.planeHit.z;

      // Grid snapping
      if (this.state.snapToGrid && field.gridStep > 0) {
        fx = Math.round(fx / field.gridStep) * field.gridStep;
        fy = Math.round(fy / field.gridStep) * field.gridStep;
      }

      // Center axis (×) magnetic snap
      let snapX = false;
      let snapY = false;
      if (this.state.snapToCenterAxis) {
        if (Math.abs(fx) < 0.28) {
          fx = 0;
          snapX = true;
        }
        if (Math.abs(fy) < 0.28) {
          fy = 0;
          snapY = true;
        }
      }

      const maxX = field.width / 2 + 2.5;
      const minY = -field.height / 2 - field.backstageDepth;
      const maxY = field.height / 2 + field.judgeBuffer;
      fx = Number(THREE.MathUtils.clamp(fx, -maxX, maxX).toFixed(2));
      fy = Number(THREE.MathUtils.clamp(fy, minY, maxY).toFixed(2));

      const dx = Number((fx - leadStart.x).toFixed(2));
      const dy = Number((fy - leadStart.y).toFixed(2));

      const nextPositions: Record<string, { x: number; y: number; isBackstage?: boolean }> = {};
      this.dragBatchIds.forEach((id) => {
        const sp = this.dragStartPoses[id];
        if (!sp) return;
        const nx = Number((sp.x + dx).toFixed(2));
        const ny = Number((sp.y + dy).toFixed(2));
        nextPositions[id] = { x: nx, y: ny, isBackstage: ny < -field.height / 2 };

        // Instant 60fps rig visual feedback
        const rig = this.rigs.get(id);
        if (rig) {
          rig.group.position.set(nx, 0, -ny);
        }
      });

      this.dragLastPositions = nextPositions;
      this.dragLastDelta = { dx, dy };
      this.dragSnapX = snapX;
      this.dragSnapY = snapY;

      updateDragFeedback(this.dragLeadMemberId, nextPositions, snapX, snapY);
      this.callbacks.onDragHud(computeHudForDrag(e.clientX, e.clientY, this.dragLeadMemberId, false, true));

      const now = performance.now();
      if (now - this.dragLastEmit > 45 && this.dragBaseSets) {
        this.dragLastEmit = now;
        this.callbacks.onDragMove(currSet.id, nextPositions, { dx, dy }, this.dragBaseSets);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);

      // Commit active Press-and-Hold drag!
      if (this.isDraggingMember && this.dragLeadMemberId && this.state && this.dragBaseSets) {
        const currSet = this.state.sets[this.state.activeSetIndex];
        const moved = Math.hypot(this.dragLastDelta.dx, this.dragLastDelta.dy) > 0.01;
        if (currSet && moved) {
          this.callbacks.onDragCommit(
            currSet.id,
            { ...this.dragLastPositions },
            { ...this.dragLastDelta },
            this.dragBaseSets,
            this.dragBatchIds.length
          );
        }
        clearDragState();
        return;
      }

      // Short tap on a participant = select / inspect member
      if (this.pendingMemberId && e.pointerId === this.pendingPointerId) {
        const memberId = this.pendingMemberId;
        const shift = this.pendingShiftKey;
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        clearDragState();
        if (dist <= 8) {
          this.callbacks.onSelectMember(memberId, shift);
        }
        return;
      }

      if (this.activePointers.size === 0) {
        this.controls.enabled = true;
      }

      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 6) return;
      setPointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointer, this.camera);

      // Check Videotron click
      if (this.videotronMesh) {
        const vHits = this.raycaster.intersectObject(this.videotronMesh, false);
        if (vHits.length > 0) {
          this.callbacks.onVideotronClick();
          return;
        }
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.style.cursor = 'grab';

    this.cleanupListeners = () => {
      if (this.holdTimer !== null) window.clearTimeout(this.holdTimer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
    };
  }

  private cleanupListeners = () => {};

  private updateFrame(dt: number): void {
    this.clockElapsed += dt;

    // Cinematic Tour mode (C)
    if (this.tourActive) {
      this.tourAngle += dt * 0.24;
      const rx = Math.sin(this.tourAngle) * 11.5;
      const rz = Math.cos(this.tourAngle) * 9.8 + 1.0;
      const ry = MEZZ_Y + 1.6 + Math.sin(this.tourAngle * 2) * 1.1;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, rx, 3, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, ry, 3, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, rz, 3, dt);
      this.controls.target.lerp(_camTargetLook.set(0, 1.0, -0.5), 1 - Math.exp(-3 * dt));
    } else if (this.transitionActive) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 4.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camTargetLook.x, 4.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camTargetLook.y, 4.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camTargetLook.z, 4.5, dt);
      if (this.camera.position.distanceTo(_camTargetPos) < 0.08 && this.controls.target.distanceTo(_camTargetLook) < 0.08) {
        this.transitionActive = false;
      }
    }

    // Smooth WASD movement along Mezzanine/Floor
    const moveSpeed = 7.5 * dt;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      this.camera.getWorldDirection(_fwd);
      _fwd.y = 0;
      _fwd.normalize();
      _right.crossVectors(_fwd, _up).normalize();
      const dz = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const dx = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      this.camera.position.addScaledVector(_fwd, dz * moveSpeed);
      this.camera.position.addScaledVector(_right, dx * moveSpeed);
      this.controls.target.addScaledVector(_fwd, dz * moveSpeed);
      this.controls.target.addScaledVector(_right, dx * moveSpeed);
      // Keep inside hall
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -HALL_W / 2 + 1.2, HALL_W / 2 - 1.2);
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -HALL_D / 2 + 1.2, HALL_D / 2 - 1.2);
    }

    // Wave Sang Saka Merah Putih flag gently
    if (this.flagMesh) {
      const pos = this.flagMesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const wave = Math.sin(x * 2.8 - this.clockElapsed * 4.2) * 0.09 * (x / 2.1);
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }

    // Auto-rotate Hologram Projector formation
    if (this.state?.hologramAutoRotate && this.state.hologramEnabled) {
      this.holoContent.rotation.y += dt * 0.45;
    }

    // Interpolate Personnel 3D figures & marching limb animation
    const state = this.state;
    if (state) {
      const currSet = state.sets[state.activeSetIndex];
      const prevSet = state.activeSetIndex > 0 ? state.sets[state.activeSetIndex - 1] : null;
      if (currSet) {
        const p = state.progress;

        state.members.forEach((m) => {
          const rig = this.rigs.get(m.id);
          if (!rig) return;
          const a = prevSet?.poses[m.id] ?? currSet.poses[m.id];
          const b = currSet.poses[m.id] ?? a;
          if (!a || !b) return;
          const draggedPos = this.isDraggingMember ? this.dragLastPositions[m.id] : undefined;
          const pt = draggedPos ?? (prevSet ? evaluatePathPoint(a, b, p) : b);
          const deg = prevSet ? lerpAngle(a.facing, b.facing, p) : b.facing;

          const isJdt = Boolean(
            b.isInPlaceMarch || b.actions?.some((act) => act.type === 'IN_PLACE_MARCH')
          );
          const beatPhase = this.clockElapsed * (state.meta.bpm / 60) * Math.PI;
          const jdtBob = state.isPlaying && isJdt ? Math.abs(Math.sin(beatPhase)) * 0.095 : 0;
          const limbSwing = state.isPlaying
            ? Math.sin(beatPhase) * (isJdt ? 0.82 : 0.55)
            : 0;

          rig.group.position.set(pt.x, (draggedPos ? 0.06 : 0) + jdtBob, -pt.y);
          // 0° faces +Y (Three.js -Z), clockwise rotation
          rig.group.rotation.y = Math.PI - (deg * Math.PI) / 180;

          // Marching / Jalan di Tempat limb swing during playback
          rig.leftArm.rotation.x = limbSwing;
          rig.rightArm.rotation.x = -limbSwing;
          rig.leftLeg.rotation.x = -limbSwing * (isJdt ? 1.05 : 0.72);
          rig.rightLeg.rotation.x = limbSwing * (isJdt ? 1.05 : 0.72);
        });

        if (state.isPlaying) {
          this.refreshVideotron(false);
        }
      }
    }

    // Pulse collision ring visibility slightly in 3D when colliding
    if (this.collisionGroup.visible) {
      const pulse = 0.55 + Math.sin(this.clockElapsed * 6.5) * 0.4;
      this.collisionGroup.children.forEach((ch) => {
        if (ch instanceof THREE.Mesh && ch.userData.isCollisionPulse) {
          (ch.material as THREE.MeshBasicMaterial).opacity = pulse;
        }
      });
    }

    this.controls.update();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      this.updateFrame(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.cleanupListeners();
    this.controls.dispose();
    this.videotronTex.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
