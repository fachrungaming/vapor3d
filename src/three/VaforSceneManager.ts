import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { auditSetTransition, evaluateMemberPoseAtProgress, evaluatePathPoint } from '../lib/choreography';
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
  createOakWoodTexture,
  createRoofBrandTexture,
  createStandingSeamRoofTexture,
  createTimberSoffitTexture,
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

export type LiftRidePhase =
  | 'idle'
  | 'to_lift'
  | 'wait_doors'
  | 'enter_lift'
  | 'close_doors'
  | 'ride_vertical'
  | 'open_doors'
  | 'exit_lift'
  | 'to_vantage';

export interface LaptopPopoutPayload {
  laptopId: string;
  laptopLabel: string;
  deskLabel: string;
  originRect: { x: number; y: number; width: number; height: number };
}

export interface FloorPovState {
  active: boolean;
  floor: 1 | 2;
  riding: boolean;
  targetFloor: 1 | 2 | null;
  phase: LiftRidePhase;
  seated: boolean;
  seatLabel: string | null;
}

export interface SceneInteractionCallbacks {
  onSelectMember: (id: string, multi: boolean) => void;
  onVideotronClick: () => void;
  onLaptopScreenClick?: (payload: LaptopPopoutPayload) => void;
  onFloorPovChange?: (pov: FloorPovState | null) => void;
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
  private plazaMat: THREE.MeshStandardMaterial | null = null;
  private currentLighting: LightingMode = 'siang';

  // Panoramic L1 <-> L2 Lift animation refs
  private liftCabin: THREE.Group | null = null;
  private liftDoorLeft: THREE.Mesh | null = null;
  private liftDoorRight: THREE.Mesh | null = null;
  private liftCable: THREE.Mesh | null = null;
  private liftShaftTopY = MEZZ_Y + 3.0;
  private liftCabinH = 2.38;
  private liftX = -HALL_W / 2 + 1.5;
  private liftZ = -5.75;
  private liftLandingZ = -3.65;
  private ambientCabY = 0;
  private ambientDoorOpen = 0;
  private currentCabY = 0;
  private currentDoorOpen = 0;

  // Floor 1 / 2 POV via Lift state
  private mezzFloorMeshes: THREE.Mesh[] = [];
  private chairHitMeshes: THREE.Mesh[] = [];
  private chairGroups = new Map<string, { group: THREE.Group; label: string; deskLabel: string }>();
  private laptopScreenMeshes: THREE.Mesh[] = [];
  private povMarkerGroup = new THREE.Group();
  private povMarkerFade = 0;
  private povNormalMatrix = new THREE.Matrix3();
  private povHitNormal = new THREE.Vector3();
  private povActive = false;
  private povFloor: 1 | 2 = 1;
  private povSeated = false;
  private povSeatLabel: string | null = null;
  private povSeatChairId: string | null = null;
  private povOverlayOpen = false;
  private povPos = new THREE.Vector3();
  private povYaw = 0;
  private povPitch = 0;
  private povTransitioning = false;
  private povSavedCamPos = new THREE.Vector3();
  private povSavedTarget = new THREE.Vector3();
  private povLookPointerId: number | null = null;
  private povLookStartX = 0;
  private povLookStartY = 0;
  private povLookStartYaw = 0;
  private povLookStartPitch = 0;
  private povTargetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private povTargetQuat = new THREE.Quaternion();
  private liftRidePhase: LiftRidePhase = 'idle';
  private liftRideElapsed = 0;
  private liftRideDuration = 0;
  private liftRideFromFloor: 1 | 2 = 1;
  private liftRideToFloor: 1 | 2 = 2;
  private liftCustomTarget: { x: number; z: number } | null = null;
  private liftRideStartPos = new THREE.Vector3();
  private liftRideEndPos = new THREE.Vector3();
  private liftRideStartQuat = new THREE.Quaternion();
  private liftRideEndQuat = new THREE.Quaternion();
  private liftRideStartCabY = 0;
  private liftRideStartDoor = 0;
  private liftManualLookOffsetYaw = 0;
  private liftManualLookOffsetPitch = 0;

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
    this.buildPovTargetMarker();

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
      this.dragFeedbackGroup,
      this.povMarkerGroup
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

    this.keyLight = new THREE.DirectionalLight(0xfffaf0, 1.95);
    this.keyLight.position.set(18, 22, 12);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -22;
    this.keyLight.shadow.camera.right = 22;
    this.keyLight.shadow.camera.top = 22;
    this.keyLight.shadow.camera.bottom = -22;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 64;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.fillLight.position.set(-12, 9, -8);
    this.scene.add(this.fillLight);

    // Overhead canopy lights positioned strictly under the U-shaped mezzanine roof
    const positions: [number, number, number][] = [
      [-12.5, HALL_H - 1.0, 1.5],
      [12.5, HALL_H - 1.0, 1.5],
      [0, HALL_H - 1.0, 10.2],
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
    const bgHex = isDay ? 0xe4e9ef : 0x0b1220;
    this.scene.background = new THREE.Color(bgHex);
    (this.scene.fog as THREE.FogExp2).color.setHex(bgHex);
    (this.scene.fog as THREE.FogExp2).density = isDay ? 0.0055 : 0.014;

    this.hemiLight.intensity = isDay ? 1.05 : 0.4;
    this.hemiLight.color.setHex(isDay ? 0xf1f5f9 : 0x38bdf8);
    this.keyLight.intensity = isDay ? 1.95 : 0.65;
    this.keyLight.color.setHex(isDay ? 0xfffaf0 : 0xbfdbfe);
    this.fillLight.intensity = isDay ? 0.7 : 0.35;
    this.spotLights.forEach((pl) => {
      pl.intensity = isDay ? 0.45 : 1.75;
      pl.color.setHex(isDay ? 0xf8fafc : 0x7dd3fc);
    });

    if (this.wallMat) {
      this.wallMat.map?.dispose();
      this.wallMat.map = createWallConcreteTexture(isDay, this.maxAniso);
      this.wallMat.needsUpdate = true;
    }
    if (this.plazaMat) {
      this.plazaMat.color.setHex(isDay ? 0xe6e8eb : 0x0f172a);
    }
    this.lastFieldKey = ''; // force field texture refresh
  }

  private buildArchitecture(): void {
    const wallTex = createWallConcreteTexture(true, this.maxAniso);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.84,
      metalness: 0.03,
      side: THREE.FrontSide,
    });
    this.wallMat = wallMat;
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.36,
      metalness: 0.78,
    });
    const oakTex = createOakWoodTexture(this.maxAniso);
    const oakDeckMat = new THREE.MeshStandardMaterial({
      map: oakTex,
      roughness: 0.62,
      metalness: 0.05,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x263142,
      roughness: 0.48,
      metalness: 0.25,
    });
    const seamRoofSouthTex = createStandingSeamRoofTexture(this.maxAniso);
    const seamRoofWingTex = createStandingSeamRoofTexture(this.maxAniso);
    seamRoofWingTex.center.set(0.5, 0.5);
    seamRoofWingTex.rotation = Math.PI / 2;
    seamRoofWingTex.repeat.set(2, 4);

    const roofSouthMat = new THREE.MeshStandardMaterial({
      map: seamRoofSouthTex,
      roughness: 0.46,
      metalness: 0.62,
    });
    const roofWingMat = new THREE.MeshStandardMaterial({
      map: seamRoofWingTex,
      roughness: 0.46,
      metalness: 0.62,
    });
    const soffitTex = createTimberSoffitTexture(this.maxAniso);
    const soffitMat = new THREE.MeshStandardMaterial({
      map: soffitTex,
      roughness: 0.72,
      metalness: 0.04,
    });
    const timberBeamMat = new THREE.MeshStandardMaterial({
      color: 0xa47449,
      roughness: 0.68,
      metalness: 0.04,
    });
    const parapetMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.42,
      metalness: 0.66,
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
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0xbfd8ee,
      roughness: 0.06,
      metalness: 0.15,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const redTrimMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.38,
      metalness: 0.2,
    });

    // Large sunlit architectural concrete site plaza beneath the arena
    this.plazaMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.92, metalness: 0.02 });
    const plazaFloor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.plazaMat);
    plazaFloor.rotation.x = -Math.PI / 2;
    plazaFloor.position.y = -0.22;
    plazaFloor.receiveShadow = true;
    this.hallGroup.add(plazaFloor);

    // Base sub-floor slab beneath field so nothing ever leaks below y=0
    const subFloor = new THREE.Mesh(
      new THREE.BoxGeometry(HALL_W + 1.2, 0.3, HALL_D + 1.2),
      new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.88 })
    );
    subFloor.position.y = -0.16;
    subFloor.receiveShadow = true;
    this.hallGroup.add(subFloor);

    // ─── PRECAST CONCRETE WALLS + TALL INDUSTRIAL MULLION WINDOWS ───
    // Solid rear wall behind curved Videotron (-Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, HALL_H, 0.4), this.wallMat);
    backWall.position.set(0, HALL_H / 2, -HALL_D / 2);
    backWall.receiveShadow = true;
    backWall.castShadow = true;
    this.hallGroup.add(backWall);

    // Helper: build architectural mullion window bay
    const addWindowBay = (
      x: number,
      z: number,
      span: number,
      sillY: number,
      topY: number,
      alongZ: boolean
    ) => {
      const h = topY - sillY;
      const wg = new THREE.Group();
      wg.position.set(x, sillY + h / 2, z);
      if (alongZ) wg.rotation.y = Math.PI / 2;

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(span, h), windowGlassMat);
      pane.renderOrder = 4;
      wg.add(pane);

      // Perimeter dark-steel frame
      const frameD = 0.24;
      const topF = new THREE.Mesh(new THREE.BoxGeometry(span + 0.1, 0.14, frameD), steelMat);
      topF.position.y = h / 2;
      const botF = new THREE.Mesh(new THREE.BoxGeometry(span + 0.1, 0.14, frameD), steelMat);
      botF.position.y = -h / 2;
      wg.add(topF, botF);

      // Vertical mullions
      const vCount = Math.max(2, Math.round(span / 1.55));
      for (let i = 0; i <= vCount; i++) {
        const px = -span / 2 + (i / vCount) * span;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, h, 0.18), steelMat);
        m.position.x = px;
        wg.add(m);
      }
      // Horizontal transoms
      const hCount = 3;
      for (let j = 1; j < hCount; j++) {
        const py = -h / 2 + (j / hCount) * h;
        const t = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.15), steelMat);
        t.position.y = py;
        wg.add(t);
      }

      this.hallGroup.add(wg);
    };

    // Helper: build side wall (along Z) with precast piers + 3 tall daylight windows
    const buildSideWall = (sx: -1 | 1) => {
      const wx = sx * (HALL_W / 2);
      // Lower apron + upper lintel beam running full depth
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.6, HALL_D), wallMat);
      apron.position.set(wx, 0.8, 0);
      apron.receiveShadow = true;
      apron.castShadow = true;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.6, HALL_D), wallMat);
      lintel.position.set(wx, HALL_H - 0.8, 0);
      lintel.receiveShadow = true;
      lintel.castShadow = true;
      this.hallGroup.add(apron, lintel);

      const piers: [number, number][] = [
        [-13.0, -10.2],
        [-5.6, -3.2],
        [2.2, 4.6],
        [9.6, 13.0],
      ];
      piers.forEach(([z0, z1]) => {
        const d = z1 - z0;
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.42, HALL_H - 3.2, d), wallMat);
        p.position.set(wx, HALL_H / 2, (z0 + z1) / 2);
        p.receiveShadow = true;
        p.castShadow = true;
        this.hallGroup.add(p);
      });

      const bays: [number, number][] = [
        [-10.2, -5.6],
        [-3.2, 2.2],
        [4.6, 9.6],
      ];
      bays.forEach(([z0, z1]) => {
        addWindowBay(wx, (z0 + z1) / 2, z1 - z0, 1.6, HALL_H - 1.6, true);
      });
    };
    buildSideWall(-1);
    buildSideWall(1);

    // Front/South wall (+Z) with precast piers + 3 tall vertical exterior windows
    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, 1.6, 0.42), wallMat);
    frontApron.position.set(0, 0.8, HALL_D / 2);
    frontApron.receiveShadow = true;
    const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, 1.6, 0.42), wallMat);
    frontLintel.position.set(0, HALL_H - 0.8, HALL_D / 2);
    this.hallGroup.add(frontApron, frontLintel);

    const southPiers: [number, number][] = [
      [-15.0, -11.4],
      [-7.2, -4.4],
      [4.4, 7.2],
      [11.4, 15.0],
    ];
    southPiers.forEach(([x0, x1]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, HALL_H - 3.2, 0.42), wallMat);
      p.position.set((x0 + x1) / 2, HALL_H / 2, HALL_D / 2);
      p.receiveShadow = true;
      p.castShadow = true;
      this.hallGroup.add(p);
    });
    const southBays: [number, number][] = [
      [-11.4, -7.2],
      [-4.4, 4.4],
      [7.2, 11.4],
    ];
    southBays.forEach(([x0, x1]) => {
      addWindowBay((x0 + x1) / 2, HALL_D / 2, x1 - x0, 1.6, HALL_H - 1.6, false);
    });

    // Shared U-shaped Mezzanine dimensions (single source of truth for deck + roof)
    const mezzThickness = 0.28;
    const southW = HALL_W - 0.4;
    const southD = 5.4;
    const wingW = 4.6;
    const wingD = 12.2;
    const wingCenterZ = 1.4;

    const southInnerZ = HALL_D / 2 - southD - 0.2;
    const leftInnerX = -HALL_W / 2 + wingW + 0.2;
    const rightInnerX = HALL_W / 2 - wingW - 0.2;
    const wingNorthZ = wingCenterZ - wingD / 2;

    // ─── STANDING-SEAM COURTYARD U-SHAPED ROOF (Open sky above central field) ───
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
    const roofGroup = new THREE.Group();
    const roofThick = 0.36;
    const eaveOverhang = 0.45;

    const southOuterZ = HALL_D / 2 + eaveOverhang;
    const southRoofW = HALL_W + eaveOverhang * 2;
    const southRoofD = southOuterZ - southInnerZ;
    const southRoofCenterZ = (southOuterZ + southInnerZ) / 2;

    const wingOuterX = HALL_W / 2 + eaveOverhang;
    const wingRoofW = wingOuterX - rightInnerX;
    const wingRoofD = southInnerZ - wingNorthZ;
    const wingRoofCenterZ = (southInnerZ + wingNorthZ) / 2;

    // Main standing-seam charcoal metal roof decks
    const roofSouth = new THREE.Mesh(
      new THREE.BoxGeometry(southRoofW, roofThick, southRoofD),
      roofSouthMat
    );
    roofSouth.position.set(0, HALL_H, southRoofCenterZ);
    roofSouth.castShadow = true;
    roofSouth.receiveShadow = true;

    const roofLeft = new THREE.Mesh(
      new THREE.BoxGeometry(wingRoofW, roofThick, wingRoofD),
      roofWingMat
    );
    roofLeft.position.set(-wingOuterX + wingRoofW / 2, HALL_H, wingRoofCenterZ);
    roofLeft.castShadow = true;
    roofLeft.receiveShadow = true;

    const roofRight = new THREE.Mesh(
      new THREE.BoxGeometry(wingRoofW, roofThick, wingRoofD),
      roofWingMat
    );
    roofRight.position.set(wingOuterX - wingRoofW / 2, HALL_H, wingRoofCenterZ);
    roofRight.castShadow = true;
    roofRight.receiveShadow = true;
    roofGroup.add(roofSouth, roofLeft, roofRight);

    // Warm timber soffit lining directly underneath the U-shaped roof slabs
    const soffitSouth = new THREE.Mesh(
      new THREE.BoxGeometry(southRoofW - 0.1, 0.06, southRoofD - 0.1),
      soffitMat
    );
    soffitSouth.position.set(0, HALL_H - roofThick / 2 - 0.03, southRoofCenterZ);
    const soffitLeft = new THREE.Mesh(
      new THREE.BoxGeometry(wingRoofW - 0.1, 0.06, wingRoofD - 0.05),
      soffitMat
    );
    soffitLeft.position.set(-wingOuterX + wingRoofW / 2, HALL_H - roofThick / 2 - 0.03, wingRoofCenterZ);
    const soffitRight = new THREE.Mesh(
      new THREE.BoxGeometry(wingRoofW - 0.1, 0.06, wingRoofD - 0.05),
      soffitMat
    );
    soffitRight.position.set(wingOuterX - wingRoofW / 2, HALL_H - roofThick / 2 - 0.03, wingRoofCenterZ);
    roofGroup.add(soffitSouth, soffitLeft, soffitRight);

    // Raised outer metal parapet coping flashing around the building roof
    const addParapet = (w: number, d: number, x: number, z: number) => {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d), parapetMat);
      cap.position.set(x, HALL_H + roofThick / 2 + 0.12, z);
      cap.castShadow = true;
      roofGroup.add(cap);
    };
    addParapet(southRoofW + 0.12, 0.34, 0, southOuterZ - 0.1);
    addParapet(0.34, HALL_D + eaveOverhang * 2, -wingOuterX + 0.1, 0);
    addParapet(0.34, HALL_D + eaveOverhang * 2, wingOuterX - 0.1, 0);
    // Clean slim north parapet coping framing top of Videotron wall (no roof blocking field sky!)
    addParapet(HALL_W + eaveOverhang * 2, 0.48, 0, -HALL_D / 2 - 0.08);

    // Sleek framed skylight hatches on the left & right wing roof decks (matching reference photo)
    const addRoofSkylight = (x: number, z: number, w: number, d: number) => {
      const sg = new THREE.Group();
      const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.22, d + 0.24), parapetMat);
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.08, d),
        new THREE.MeshStandardMaterial({
          color: 0xbdd7ee,
          roughness: 0.08,
          metalness: 0.25,
          transparent: true,
          opacity: 0.72,
        })
      );
      pane.position.y = 0.11;
      sg.add(curb, pane);
      sg.position.set(x, HALL_H + roofThick / 2 + 0.06, z);
      roofGroup.add(sg);
    };
    addRoofSkylight(-13.1, 0.6, 1.5, 2.8);
    addRoofSkylight(13.1, 0.6, 1.5, 2.8);

    // Rooftop @fachrunhdyt lettering placed along the south-west standing-seam deck (matching reference marking)
    const roofBrandW = 9.0;
    const roofBrandD = 2.25;
    const roofBrandTex = createRoofBrandTexture('@fachrunhdyt');
    const roofBrandMat = new THREE.MeshStandardMaterial({
      map: roofBrandTex,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.36,
      metalness: 0.12,
      emissive: 0x0b3cd6,
      emissiveMap: roofBrandTex,
      emissiveIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const roofBrandMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(roofBrandW, roofBrandD),
      roofBrandMat
    );
    roofBrandMesh.rotation.x = -Math.PI / 2;
    roofBrandMesh.position.set(
      -wingOuterX + 0.4 + roofBrandW / 2,
      HALL_H + roofThick / 2 + 0.028,
      southOuterZ - 0.35 - roofBrandD / 2
    );
    roofBrandMesh.renderOrder = 2;
    roofGroup.add(roofBrandMesh);

    // Metallic fascia & warm crimson accent lining along the inner U void edge
    const fasciaH = 0.44;
    const fasciaT = 0.18;
    const voidSpanW = rightInnerX - leftInnerX;

    const addRoofEdgeTrim = (w: number, d: number, x: number, z: number) => {
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(w, fasciaH, d), parapetMat);
      fascia.position.set(x, HALL_H - 0.02, z);
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(w + (w < d ? 0.04 : 0), 0.09, d + (d < w ? 0.04 : 0)),
        redTrimMat
      );
      accent.position.set(x, HALL_H - fasciaH / 2 + 0.05, z);
      roofGroup.add(fascia, accent);
    };

    // Inner U void edges & north wing tips
    addRoofEdgeTrim(voidSpanW + fasciaT * 2, fasciaT, 0, southInnerZ + fasciaT / 2);
    addRoofEdgeTrim(fasciaT, wingRoofD, leftInnerX - fasciaT / 2, wingRoofCenterZ);
    addRoofEdgeTrim(fasciaT, wingRoofD, rightInnerX + fasciaT / 2, wingRoofCenterZ);
    addRoofEdgeTrim(wingRoofW, fasciaT, -wingOuterX + wingRoofW / 2, wingNorthZ + fasciaT / 2);
    addRoofEdgeTrim(wingRoofW, fasciaT, wingOuterX - wingRoofW / 2, wingNorthZ + fasciaT / 2);

    // Exposed warm oak timber rafters & soft linear LED strips tucked beneath U-shaped roof
    const southLed = new THREE.Mesh(
      new THREE.BoxGeometry(HALL_W - 3.6, 0.06, 0.16),
      ledMat
    );
    southLed.position.set(0, HALL_H - 0.54, HALL_D / 2 - southD / 2 - 0.2);
    roofGroup.add(southLed);

    for (let x = -12; x <= 12; x += 4.8) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, southD - 0.25), timberBeamMat);
      rafter.position.set(x, HALL_H - 0.38, HALL_D / 2 - southD / 2 - 0.15);
      roofGroup.add(rafter);
    }

    for (const sx of [-1, 1]) {
      const wingCx = sx * (HALL_W / 2 - wingW / 2 - 0.2);
      const wingLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.06, wingRoofD - 1.4),
        ledMat
      );
      wingLed.position.set(wingCx, HALL_H - 0.54, wingRoofCenterZ);
      roofGroup.add(wingLed);

      for (const rz of [-3.8, -0.8, 2.2, 5.2]) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(wingW - 0.25, 0.34, 0.28), timberBeamMat);
        rafter.position.set(wingCx, HALL_H - 0.38, rz);
        roofGroup.add(rafter);
      }
    }

    this.hallGroup.add(roofGroup);

    // Exposed architectural steel pilasters (exterior & interior framing)
    for (const sx of [-1, 1]) {
      for (const z of [-12.9, -4.4, 3.4, 12.9]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, HALL_H, 0.56), steelMat);
        col.position.set(sx * (HALL_W / 2), HALL_H / 2, z);
        col.castShadow = true;
        this.hallGroup.add(col);
      }
    }
    for (const sx of [-5.8, 5.8]) {
      const scol = new THREE.Mesh(new THREE.BoxGeometry(0.56, HALL_H, 0.56), steelMat);
      scol.position.set(sx, HALL_H / 2, HALL_D / 2);
      scol.castShadow = true;
      this.hallGroup.add(scol);
    }

    // ─── LANTAI 2: WARM OAK U-SHAPED MEZZANINE OBSERVATION DECK (~50% area of L1) ───
    // Opens toward the rear Videotron wall (-Z) and overlooks the central training field void!
    const mezzSouth = new THREE.Mesh(new THREE.BoxGeometry(southW, mezzThickness, southD), oakDeckMat);
    mezzSouth.position.set(0, MEZZ_Y - mezzThickness / 2, HALL_D / 2 - southD / 2 - 0.2);
    mezzSouth.receiveShadow = true;
    mezzSouth.castShadow = true;

    const mezzLeft = new THREE.Mesh(new THREE.BoxGeometry(wingW, mezzThickness, wingD), oakDeckMat);
    mezzLeft.position.set(-HALL_W / 2 + wingW / 2 + 0.2, MEZZ_Y - mezzThickness / 2, wingCenterZ);
    mezzLeft.receiveShadow = true;
    mezzLeft.castShadow = true;

    const mezzRight = new THREE.Mesh(new THREE.BoxGeometry(wingW, mezzThickness, wingD), oakDeckMat);
    mezzRight.position.set(HALL_W / 2 - wingW / 2 - 0.2, MEZZ_Y - mezzThickness / 2, wingCenterZ);
    mezzRight.receiveShadow = true;
    mezzRight.castShadow = true;

    this.hallGroup.add(mezzSouth, mezzLeft, mezzRight);
    this.mezzFloorMeshes = [mezzSouth, mezzLeft, mezzRight];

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

    // ─── PANORAMIC GLASS ELEVATOR / LIFT (Connects L1 <-> L2 Left Mezzanine) ───
    const liftW = 2.2;
    const liftD = 2.0;
    const liftX = -HALL_W / 2 + 1.5; // flush near left wall, clear of column & central field
    const liftZ = wingNorthZ - liftD / 2 - 0.05; // docks straight onto left mezzanine north edge
    const shaftH = MEZZ_Y + 3.05;
    const cabH = 2.38;
    const cabW = liftW - 0.24;
    const cabD = liftD - 0.24;
    this.liftShaftTopY = shaftH;
    this.liftCabinH = cabH;
    this.liftX = liftX;
    this.liftZ = liftZ;
    this.liftLandingZ = wingNorthZ + 1.15;

    const liftGroup = new THREE.Group();
    liftGroup.position.set(liftX, 0, liftZ);

    const brushedMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.92,
    });
    const liftCapMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.38,
      metalness: 0.72,
    });
    const liftGlassMat = glassMat.clone();
    liftGlassMat.opacity = 0.24;
    const cabDoorGlassMat = glassMat.clone();
    cabDoorGlassMat.opacity = 0.36;

    // Concrete foundation pad
    const pitBase = new THREE.Mesh(
      new THREE.BoxGeometry(liftW + 0.32, 0.08, liftD + 0.32),
      liftCapMat
    );
    pitBase.position.y = 0.04;
    pitBase.receiveShadow = true;
    liftGroup.add(pitBase);

    // 4 Corner steel vertical columns
    const colSize = 0.12;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(colSize, shaftH, colSize),
          steelMat
        );
        col.position.set(sx * (liftW / 2 - colSize / 2), shaftH / 2, sz * (liftD / 2 - colSize / 2));
        col.castShadow = true;
        liftGroup.add(col);
      }
    }

    // Horizontal steel frame rings at floor levels & top
    const ringHeights = [0.12, MEZZ_Y / 2, MEZZ_Y - 0.1, MEZZ_Y + 2.28, shaftH - 0.08];
    for (const ry of ringHeights) {
      const beamBack = new THREE.Mesh(new THREE.BoxGeometry(liftW, 0.1, 0.1), steelMat);
      beamBack.position.set(0, ry, -liftD / 2 + 0.05);
      const beamLeft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, liftD), steelMat);
      beamLeft.position.set(-liftW / 2 + 0.05, ry, 0);
      const beamRight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, liftD), steelMat);
      beamRight.position.set(liftW / 2 - 0.05, ry, 0);
      liftGroup.add(beamBack, beamLeft, beamRight);

      // Keep south (+Z) doorway open at L1 & L2 landing interiors
      if (ry !== MEZZ_Y / 2) {
        const beamFront = new THREE.Mesh(new THREE.BoxGeometry(liftW, 0.1, 0.1), steelMat);
        beamFront.position.set(0, ry, liftD / 2 - 0.05);
        liftGroup.add(beamFront);
      }
    }

    // Top mechanical penthouse motor cap + crimson accent band
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(liftW + 0.24, 0.32, liftD + 0.24),
      liftCapMat
    );
    topCap.position.y = shaftH + 0.14;
    topCap.castShadow = true;
    const capTrim = new THREE.Mesh(
      new THREE.BoxGeometry(liftW + 0.28, 0.06, liftD + 0.28),
      redTrimMat
    );
    capTrim.position.y = shaftH + 0.01;
    liftGroup.add(topCap, capTrim);

    // Panoramic shaft glass panels (left, right, back)
    const backPane = new THREE.Mesh(new THREE.PlaneGeometry(liftW - 0.14, shaftH - 0.2), liftGlassMat);
    backPane.position.set(0, shaftH / 2, -liftD / 2 + 0.04);
    backPane.renderOrder = 5;
    const leftPane = new THREE.Mesh(new THREE.PlaneGeometry(liftD - 0.14, shaftH - 0.2), liftGlassMat);
    leftPane.position.set(-liftW / 2 + 0.04, shaftH / 2, 0);
    leftPane.rotation.y = Math.PI / 2;
    leftPane.renderOrder = 5;
    const rightPane = new THREE.Mesh(new THREE.PlaneGeometry(liftD - 0.14, shaftH - 0.2), liftGlassMat);
    rightPane.position.set(liftW / 2 - 0.04, shaftH / 2, 0);
    rightPane.rotation.y = Math.PI / 2;
    rightPane.renderOrder = 5;
    liftGroup.add(backPane, leftPane, rightPane);

    // Twin vertical guide rails inside shaft (back-left & back-right)
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, shaftH - 0.2, 8), brushedMat);
      rail.position.set(sx * (liftW / 2 - 0.14), shaftH / 2, -liftD / 2 + 0.16);
      liftGroup.add(rail);
    }

    // Dynamic hoisting steel cable from top pulley to cabin roof
    this.liftCable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 1, 8),
      brushedMat
    );
    this.liftCable.position.set(0, shaftH - 1, -0.05);
    liftGroup.add(this.liftCable);

    // Landing aprons & floor indicator plaques (L1 & L2) on +Z face connecting to mezzanine
    const makeFloorPlaque = (label: string) => {
      const c = document.createElement('canvas');
      c.width = 192;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = '#ff2e63';
      ctx.lineWidth = 4;
      ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.width / 2, c.height / 2 + 2);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      return new THREE.Mesh(
        new THREE.PlaneGeometry(0.82, 0.28),
        new THREE.MeshBasicMaterial({ map: tex })
      );
    };

    const l1Sill = new THREE.Mesh(new THREE.BoxGeometry(liftW - 0.08, 0.06, 0.36), brushedMat);
    l1Sill.position.set(0, 0.07, liftD / 2 + 0.12);
    const l1Plaque = makeFloorPlaque('L1 • LIFT');
    l1Plaque.position.set(0, 2.52, liftD / 2 + 0.06);
    liftGroup.add(l1Sill, l1Plaque);

    const l2Apron = new THREE.Mesh(new THREE.BoxGeometry(liftW - 0.04, 0.18, 0.42), deckMat);
    l2Apron.position.set(0, MEZZ_Y - 0.09, liftD / 2 + 0.16);
    const l2Trim = new THREE.Mesh(new THREE.BoxGeometry(liftW - 0.08, 0.08, 0.1), redTrimMat);
    l2Trim.position.set(0, MEZZ_Y - 0.04, liftD / 2 + 0.36);
    const l2Plaque = makeFloorPlaque('L2 • LIFT');
    l2Plaque.position.set(0, MEZZ_Y + 2.48, liftD / 2 + 0.06);
    liftGroup.add(l2Apron, l2Trim, l2Plaque);

    // ── Animated Panoramic Lift Cabin ──
    const cabin = new THREE.Group();
    const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.14, cabD), deckMat);
    cabFloor.position.y = 0.07;
    cabFloor.castShadow = true;
    const cabMatInlay = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.22, 0.02, cabD - 0.22),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
    );
    cabMatInlay.position.y = 0.15;

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.12, cabD), liftCapMat);
    cabRoof.position.y = cabH - 0.06;
    const cabLight = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.5, 0.04, cabD - 0.5),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
    );
    cabLight.position.y = cabH - 0.13;
    const cabBand = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.04, 0.06, cabD + 0.04), redTrimMat);
    cabBand.position.y = cabH - 0.02;

    cabin.add(cabFloor, cabMatInlay, cabRoof, cabLight, cabBand);

    // Cabin corner mullions
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, cabH - 0.2, 0.06), brushedMat);
        post.position.set(sx * (cabW / 2 - 0.04), cabH / 2, sz * (cabD / 2 - 0.04));
        cabin.add(post);
      }
    }

    // Cabin glass side & back walls
    const cabBack = new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.1, cabH - 0.28), liftGlassMat);
    cabBack.position.set(0, cabH / 2, -cabD / 2 + 0.03);
    cabBack.renderOrder = 6;
    const cabLeft = new THREE.Mesh(new THREE.PlaneGeometry(cabD - 0.1, cabH - 0.28), liftGlassMat);
    cabLeft.position.set(-cabW / 2 + 0.03, cabH / 2, 0);
    cabLeft.rotation.y = Math.PI / 2;
    cabLeft.renderOrder = 6;
    const cabRight = new THREE.Mesh(new THREE.PlaneGeometry(cabD - 0.1, cabH - 0.28), liftGlassMat);
    cabRight.position.set(cabW / 2 - 0.03, cabH / 2, 0);
    cabRight.rotation.y = Math.PI / 2;
    cabRight.renderOrder = 6;
    cabin.add(cabBack, cabLeft, cabRight);

    // Interior stainless handrail along back wall
    const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, cabW - 0.36, 8), brushedMat);
    handrail.rotation.z = Math.PI / 2;
    handrail.position.set(0, 1.0, -cabD / 2 + 0.14);
    cabin.add(handrail);

    // Sliding double glass doors on +Z landing face
    const doorW = (cabW - 0.14) / 2;
    const doorH = cabH - 0.3;
    const doorGeo = new THREE.BoxGeometry(doorW, doorH, 0.035);
    this.liftDoorLeft = new THREE.Mesh(doorGeo, cabDoorGlassMat);
    this.liftDoorLeft.position.set(-doorW / 2, 0.14 + doorH / 2, cabD / 2 - 0.03);
    this.liftDoorLeft.renderOrder = 6;
    this.liftDoorRight = new THREE.Mesh(doorGeo, cabDoorGlassMat);
    this.liftDoorRight.position.set(doorW / 2, 0.14 + doorH / 2, cabD / 2 - 0.03);
    this.liftDoorRight.renderOrder = 6;
    cabin.add(this.liftDoorLeft, this.liftDoorRight);

    cabin.position.y = 0.06;
    this.liftCabin = cabin;
    liftGroup.add(cabin);

    this.hallGroup.add(liftGroup);

    // Angled 3-Segment Coach Console Desk & 3 Laptops on South Mezzanine (mirroring live Videotron)
    const consoleDesk = createCoachConsole(this.videotronTex, {
      deskId: 'main-desk',
      deskLabel: 'Meja Utama',
    });
    consoleDesk.position.set(-2.2, MEZZ_Y, 9.9);
    this.hallGroup.add(consoleDesk);
    this.registerDeskInteractables(consoleDesk);

    // Secondary Side Workstation Desk on Left Mezzanine Wing (facing central courtyard, mirroring live Videotron)
    const sideDesk = createCoachConsole(this.videotronTex, {
      deskId: 'side-desk',
      deskLabel: 'Meja Samping',
    });
    sideDesk.scale.set(0.84, 0.94, 0.84);
    sideDesk.rotation.y = -Math.PI / 2;
    sideDesk.position.set(-12.75, MEZZ_Y, 1.4);
    this.hallGroup.add(sideDesk);
    this.registerDeskInteractables(sideDesk);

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

  private registerDeskInteractables(deskGroup: THREE.Group): void {
    deskGroup.traverse((obj) => {
      if (obj instanceof THREE.Group && obj.userData.isChair && obj.userData.chairId) {
        this.chairGroups.set(obj.userData.chairId as string, {
          group: obj,
          label: (obj.userData.chairLabel as string) || 'Kursi',
          deskLabel: (obj.userData.deskLabel as string) || 'Meja',
        });
      }
      if (obj instanceof THREE.Mesh) {
        if (obj.userData.isChairHitBox) {
          this.chairHitMeshes.push(obj);
        }
        if (obj.userData.isLaptopScreen) {
          this.laptopScreenMeshes.push(obj);
        }
      }
    });
  }

  public getVideotronCanvas(): HTMLCanvasElement {
    return this.videotronCanvas;
  }

  public forceRefreshVideotron(): void {
    this.refreshVideotron(true);
  }

  public setLaptopOverlayOpen(open: boolean): void {
    this.povOverlayOpen = open;
    if (open) {
      this.povLookPointerId = null;
      this.refreshVideotron(true);
    }
  }

  private projectMeshToViewportRect(mesh: THREE.Mesh): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    mesh.updateWorldMatrix(true, false);
    const geom = mesh.geometry as THREE.PlaneGeometry;
    const hw = (geom.parameters?.width ?? 0.42) / 2;
    const hh = (geom.parameters?.height ?? 0.22) / 2;
    const corners = [
      new THREE.Vector3(-hw, -hh, 0),
      new THREE.Vector3(hw, -hh, 0),
      new THREE.Vector3(hw, hh, 0),
      new THREE.Vector3(-hw, hh, 0),
    ];
    const rect = this.renderer.domElement.getBoundingClientRect();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of corners) {
      c.applyMatrix4(mesh.matrixWorld).project(this.camera);
      const sx = rect.left + ((c.x + 1) / 2) * rect.width;
      const sy = rect.top + ((-c.y + 1) / 2) * rect.height;
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
    }
    const w = Math.max(80, maxX - minX);
    const h = Math.max(48, maxY - minY);
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
      return {
        x: window.innerWidth / 2 - 120,
        y: window.innerHeight / 2 - 64,
        width: 240,
        height: 128,
      };
    }
    return { x: minX, y: minY, width: w, height: h };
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

  private buildPovTargetMarker(): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.5, 36),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 24),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    dot.rotation.x = -Math.PI / 2;
    dot.position.y = 0.004;
    this.povMarkerGroup.add(ring, dot);
    this.povMarkerGroup.visible = false;
  }

  private showPovMarkerAt(x: number, floorY: number, z: number): void {
    this.povMarkerGroup.position.set(x, floorY + 0.03, z);
    this.povMarkerGroup.visible = true;
    this.povMarkerFade = 1.6;
  }

  private clampFloorPoint(floor: 1 | 2, worldX: number, worldZ: number): { x: number; z: number } {
    if (floor === 1) {
      return {
        x: THREE.MathUtils.clamp(worldX, -HALL_W / 2 + 1.0, HALL_W / 2 - 1.0),
        z: THREE.MathUtils.clamp(worldZ, -HALL_D / 2 + 1.2, HALL_D / 2 - 1.2),
      };
    }
    if (this.isInsideMezzanineWalk(worldX, worldZ)) {
      return { x: worldX, z: worldZ };
    }
    // Snap safely to nearest valid oak mezzanine zone
    const cx = THREE.MathUtils.clamp(worldX, -14.2, 14.2);
    const cz = THREE.MathUtils.clamp(worldZ, -4.45, 12.4);
    if (cz >= 7.45) return { x: cx, z: cz };
    return {
      x: cx < 0 ? THREE.MathUtils.clamp(cx, -14.2, -10.35) : THREE.MathUtils.clamp(cx, 10.35, 14.2),
      z: cz,
    };
  }

  private getFloorVantageFromPoint(
    floor: 1 | 2,
    worldX: number,
    worldZ: number
  ): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const pt = this.clampFloorPoint(floor, worldX, worldZ);
    const eyeY = this.getFloorEyeY(floor);
    const pos = new THREE.Vector3(pt.x, eyeY, pt.z);
    const distToCenter = Math.hypot(pt.x, pt.z);
    const look =
      floor === 2 || distToCenter > 1.2
        ? new THREE.Vector3(0, 1.5, 0)
        : new THREE.Vector3(0, 2.1, -HALL_D / 2);
    return { pos, look };
  }

  private getFloorEyeY(floor: 1 | 2): number {
    return (floor === 2 ? MEZZ_Y : 0) + 1.65;
  }

  private getFloorCabY(floor: 1 | 2): number {
    return floor === 2 ? MEZZ_Y - 0.14 : 0;
  }

  private getFloorVantage(floor: 1 | 2): { pos: THREE.Vector3; look: THREE.Vector3 } {
    if (floor === 1) {
      return {
        pos: new THREE.Vector3(0, this.getFloorEyeY(1), 7.2),
        look: new THREE.Vector3(0, 1.5, -1.8),
      };
    }
    return {
      pos: new THREE.Vector3(-11.4, this.getFloorEyeY(2), -1.8),
      look: new THREE.Vector3(0, 1.4, -0.5),
    };
  }

  private computeLookYawPitch(from: THREE.Vector3, target: THREE.Vector3): { yaw: number; pitch: number } {
    const dir = new THREE.Vector3().subVectors(target, from).normalize();
    return {
      yaw: Math.atan2(-dir.x, -dir.z),
      pitch: THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95)), -1.15, 1.15),
    };
  }

  private computeLookQuat(from: THREE.Vector3, target: THREE.Vector3): THREE.Quaternion {
    const { yaw, pitch } = this.computeLookYawPitch(from, target);
    const e = new THREE.Euler(pitch, yaw, 0, 'YXZ');
    return new THREE.Quaternion().setFromEuler(e);
  }

  private isInsideMezzanineWalk(x: number, z: number): boolean {
    const onSouth = z >= 7.45 && z <= 12.4 && x >= -14.2 && x <= 14.2;
    const onLeft = x >= -14.2 && x <= -10.35 && z >= -4.45 && z <= 12.4;
    const onRight = x >= 10.35 && x <= 14.2 && z >= -4.45 && z <= 12.4;
    return onSouth || onLeft || onRight;
  }

  private emitFloorPov(): void {
    if (!this.povActive) {
      this.callbacks.onFloorPovChange?.(null);
      return;
    }
    this.callbacks.onFloorPovChange?.({
      active: true,
      floor: this.povFloor,
      riding: this.liftRidePhase !== 'idle',
      targetFloor: this.liftRidePhase !== 'idle' ? this.liftRideToFloor : null,
      phase: this.liftRidePhase,
      seated: this.povSeated,
      seatLabel: this.povSeatLabel,
    });
  }

  public sitInChair(chairId: string): void {
    if (!this.povActive || this.povFloor !== 2 || this.liftRidePhase !== 'idle') return;
    const entry = this.chairGroups.get(chairId);
    if (!entry) return;

    entry.group.updateWorldMatrix(true, false);
    // Eye height while seated in ergonomic gaming chair, looking forward across its laptop screen into the courtyard
    const seatEye = new THREE.Vector3(0, 1.24, 0.04).applyMatrix4(entry.group.matrixWorld);
    const seatLook = new THREE.Vector3(0, 0.99, 1.15).applyMatrix4(entry.group.matrixWorld);
    const lp = this.computeLookYawPitch(seatEye, seatLook);

    this.povSeated = true;
    this.povSeatChairId = chairId;
    this.povSeatLabel = `${entry.label} · ${entry.deskLabel}`;
    this.povPos.copy(seatEye);
    this.povYaw = lp.yaw;
    this.povPitch = lp.pitch;
    this.povTransitioning = true;
    this.povMarkerGroup.visible = false;
    this.emitFloorPov();
  }

  public standUpFromChair(): void {
    if (!this.povActive || !this.povSeated) return;
    const entry = this.povSeatChairId ? this.chairGroups.get(this.povSeatChairId) : null;
    if (entry) {
      entry.group.updateWorldMatrix(true, false);
      const stepBack = new THREE.Vector3(0, 0, -0.58).applyMatrix4(entry.group.matrixWorld);
      const clamped = this.clampFloorPoint(2, stepBack.x, stepBack.z);
      this.povPos.set(clamped.x, this.getFloorEyeY(2), clamped.z);
    } else {
      this.povPos.y = this.getFloorEyeY(2);
    }
    this.povSeated = false;
    this.povSeatChairId = null;
    this.povSeatLabel = null;
    this.povTransitioning = true;
    this.emitFloorPov();
  }

  private beginLiftPhase(phase: LiftRidePhase, duration: number): void {
    this.liftRidePhase = phase;
    this.liftRideElapsed = 0;
    this.liftRideDuration = Math.max(0.15, duration);
    this.liftRideStartPos.copy(this.camera.position);
    this.liftRideStartQuat.copy(this.camera.quaternion);
    this.liftRideStartCabY = this.currentCabY;
    this.liftRideStartDoor = this.currentDoorOpen;

    const fromY = this.getFloorEyeY(this.liftRideFromFloor);
    const toY = this.getFloorEyeY(this.liftRideToFloor);
    const landingFrom = new THREE.Vector3(this.liftX, fromY, this.liftLandingZ);
    const insideFrom = new THREE.Vector3(this.liftX, fromY, this.liftZ);
    const insideTo = new THREE.Vector3(this.liftX, toY, this.liftZ);
    const landingTo = new THREE.Vector3(this.liftX, toY, this.liftLandingZ);

    if (phase === 'to_lift') {
      this.liftRideEndPos.copy(landingFrom);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(landingFrom, new THREE.Vector3(this.liftX, fromY - 0.1, this.liftZ))
      );
      this.liftManualLookOffsetYaw = 0;
      this.liftManualLookOffsetPitch = 0;
    } else if (phase === 'wait_doors') {
      this.liftRideEndPos.copy(landingFrom);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(landingFrom, new THREE.Vector3(this.liftX, fromY - 0.1, this.liftZ))
      );
    } else if (phase === 'enter_lift') {
      this.liftRideEndPos.copy(insideFrom);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(insideFrom, new THREE.Vector3(0, fromY * 0.45 + 1.2, 0))
      );
    } else if (phase === 'close_doors') {
      this.liftRideEndPos.copy(insideFrom);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(insideFrom, new THREE.Vector3(0, fromY * 0.45 + 1.2, 0))
      );
    } else if (phase === 'ride_vertical') {
      this.liftRideEndPos.copy(insideTo);
      const baseLook = this.computeLookYawPitch(
        insideTo,
        new THREE.Vector3(0, toY * 0.45 + 1.2, 0)
      );
      this.povYaw = baseLook.yaw;
      this.povPitch = baseLook.pitch;
      this.liftRideEndQuat.copy(
        new THREE.Quaternion().setFromEuler(new THREE.Euler(baseLook.pitch, baseLook.yaw, 0, 'YXZ'))
      );
    } else if (phase === 'open_doors') {
      this.liftRideEndPos.copy(insideTo);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(insideTo, new THREE.Vector3(this.liftX, toY - 0.1, this.liftLandingZ + 1.2))
      );
      this.liftManualLookOffsetYaw = 0;
      this.liftManualLookOffsetPitch = 0;
    } else if (phase === 'exit_lift') {
      this.liftRideEndPos.copy(landingTo);
      this.liftRideEndQuat.copy(
        this.computeLookQuat(landingTo, new THREE.Vector3(0, 1.5, 0))
      );
    } else if (phase === 'to_vantage') {
      const v = this.liftCustomTarget
        ? this.getFloorVantageFromPoint(
            this.liftRideToFloor,
            this.liftCustomTarget.x,
            this.liftCustomTarget.z
          )
        : this.getFloorVantage(this.liftRideToFloor);
      this.liftRideEndPos.copy(v.pos);
      const lp = this.computeLookYawPitch(v.pos, v.look);
      this.povYaw = lp.yaw;
      this.povPitch = lp.pitch;
      this.povPos.copy(v.pos);
      this.liftRideEndQuat.copy(
        new THREE.Quaternion().setFromEuler(new THREE.Euler(lp.pitch, lp.yaw, 0, 'YXZ'))
      );
    }

    this.emitFloorPov();
  }

  public goToFloorPov(targetFloor: 1 | 2, customTarget?: { x: number; z: number }): void {
    // Already riding? Ignore duplicate clicks until arrived
    if (this.liftRidePhase !== 'idle') return;

    this.transitionActive = false;
    this.tourActive = false;
    this.controls.enabled = false;
    this.camera.rotation.order = 'YXZ';

    if (!this.povActive) {
      this.povSavedCamPos.copy(this.camera.position);
      this.povSavedTarget.copy(this.controls.target);
      this.povActive = true;
      this.povFloor = targetFloor;
      const v = customTarget
        ? this.getFloorVantageFromPoint(targetFloor, customTarget.x, customTarget.z)
        : this.getFloorVantage(targetFloor);
      this.povPos.copy(v.pos);
      const lp = this.computeLookYawPitch(v.pos, v.look);
      this.povYaw = lp.yaw;
      this.povPitch = lp.pitch;
      this.povTransitioning = true;
      this.emitFloorPov();
      return;
    }

    // Already on the requested floor? Glide smoothly straight to the spot (or default vantage)
    if (this.povFloor === targetFloor) {
      this.povSeated = false;
      this.povSeatChairId = null;
      this.povSeatLabel = null;
      const v = customTarget
        ? this.getFloorVantageFromPoint(targetFloor, customTarget.x, customTarget.z)
        : this.getFloorVantage(targetFloor);
      this.povPos.copy(v.pos);
      const lp = this.computeLookYawPitch(v.pos, v.look);
      this.povYaw = lp.yaw;
      this.povPitch = lp.pitch;
      this.povTransitioning = true;
      if (customTarget) {
        this.showPovMarkerAt(v.pos.x, targetFloor === 2 ? MEZZ_Y : 0.005, v.pos.z);
      }
      this.emitFloorPov();
      return;
    }

    // Switching floor (L1 <-> L2) MUST go through the panoramic glass Lift!
    this.povSeated = false;
    this.povSeatChairId = null;
    this.povSeatLabel = null;
    this.povTransitioning = false;
    this.liftRideFromFloor = this.povFloor;
    this.liftRideToFloor = targetFloor;
    this.liftCustomTarget = customTarget ? { ...customTarget } : null;
    if (customTarget) {
      const clamped = this.clampFloorPoint(targetFloor, customTarget.x, customTarget.z);
      this.showPovMarkerAt(clamped.x, targetFloor === 2 ? MEZZ_Y : 0.005, clamped.z);
    }
    const distToLanding = Math.hypot(
      this.camera.position.x - this.liftX,
      this.camera.position.z - this.liftLandingZ
    );
    const walkDuration = THREE.MathUtils.clamp(distToLanding / 9.5, 0.85, 1.9);
    this.beginLiftPhase('to_lift', walkDuration);
  }

  public exitFloorPov(restoreCamera = true): void {
    if (!this.povActive) return;
    this.povActive = false;
    this.povSeated = false;
    this.povSeatChairId = null;
    this.povSeatLabel = null;
    this.povTransitioning = false;
    this.liftRidePhase = 'idle';
    this.liftCustomTarget = null;
    this.povMarkerGroup.visible = false;
    this.povMarkerFade = 0;
    this.povLookPointerId = null;
    this.liftManualLookOffsetYaw = 0;
    this.liftManualLookOffsetPitch = 0;
    this.camera.rotation.order = 'XYZ';
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.controls.enabled = true;

    if (restoreCamera) {
      _camTargetPos.copy(this.povSavedCamPos);
      _camTargetLook.copy(this.povSavedTarget);
      this.transitionActive = true;
    }
    this.emitFloorPov();
  }

  public flyToPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return;
    if (this.povActive) {
      this.exitFloorPov(false);
    }
    _camTargetPos.set(...cfg.pos);
    _camTargetLook.set(...cfg.target);
    this.transitionActive = true;
    this.tourActive = false;
  }

  public setTourActive(val: boolean): void {
    if (val && this.povActive) {
      this.exitFloorPov(false);
    }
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

      if (this.povActive && !this.povOverlayOpen) {
        this.povLookPointerId = e.pointerId;
        this.povLookStartX = e.clientX;
        this.povLookStartY = e.clientY;
        this.povLookStartYaw = this.liftRidePhase === 'ride_vertical' ? this.liftManualLookOffsetYaw : this.povYaw;
        this.povLookStartPitch = this.liftRidePhase === 'ride_vertical' ? this.liftManualLookOffsetPitch : this.povPitch;
      }

      if (!this.state || this.state.readOnlyViewer || this.state.isPlaying) return;

      setPointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitMeshes = Array.from(this.rigs.values()).map((r) => r.hitBox);
      const hits = this.raycaster.intersectObjects(hitMeshes, false);
      if (hits.length === 0) return;

      this.povLookPointerId = null;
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

      // First-person 360° look-around drag in Floor POV or while riding inside the glass lift
      if (this.povActive && this.povLookPointerId === e.pointerId && !this.isDraggingMember && !this.povOverlayOpen) {
        const dx = e.clientX - this.povLookStartX;
        const dy = e.clientY - this.povLookStartY;
        if (Math.hypot(dx, dy) > 3) {
          this.povTransitioning = false;
          dom.style.cursor = 'grabbing';
        }
        if (this.liftRidePhase === 'ride_vertical') {
          this.liftManualLookOffsetYaw = this.povLookStartYaw + dx * 0.0042;
          this.liftManualLookOffsetPitch = THREE.MathUtils.clamp(
            this.povLookStartPitch + dy * 0.0038,
            -0.9,
            0.9
          );
        } else if (this.liftRidePhase === 'idle') {
          this.povYaw = this.povLookStartYaw + dx * 0.0042;
          this.povPitch = THREE.MathUtils.clamp(this.povLookStartPitch + dy * 0.0038, -1.2, 1.2);
        }
        return;
      }

      // Hover cursor hint for clickable laptop screens & gaming chairs in POV Lt. 2
      if (
        this.povActive &&
        this.povFloor === 2 &&
        this.liftRidePhase === 'idle' &&
        !this.povOverlayOpen &&
        this.povLookPointerId === null &&
        !this.isDraggingMember
      ) {
        setPointerNDC(e.clientX, e.clientY);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const laptopHover = this.raycaster.intersectObjects(this.laptopScreenMeshes, false);
        if (laptopHover.length > 0) {
          dom.style.cursor = 'pointer';
        } else {
          const chairHover = this.raycaster.intersectObjects(this.chairHitMeshes, false);
          dom.style.cursor = chairHover.length > 0 ? 'pointer' : 'grab';
        }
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

      if (this.povLookPointerId === e.pointerId) {
        this.povLookPointerId = null;
        dom.style.cursor = 'grab';
      }

      if (this.activePointers.size === 0 && !this.povActive) {
        this.controls.enabled = true;
      }

      if (this.povOverlayOpen) return;
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 6) return;
      setPointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointer, this.camera);

      // POV Lt. 2 interactive desks: Laptop screen pop-out & gaming chair seating
      if (this.povActive && this.povFloor === 2 && this.liftRidePhase === 'idle') {
        const laptopHits = this.raycaster.intersectObjects(this.laptopScreenMeshes, false);
        if (laptopHits.length > 0) {
          const hitMesh = laptopHits[0].object as THREE.Mesh;
          const originRect = this.projectMeshToViewportRect(hitMesh);
          this.refreshVideotron(true);
          this.callbacks.onLaptopScreenClick?.({
            laptopId: (hitMesh.userData.laptopId as string) || 'laptop',
            laptopLabel: (hitMesh.userData.laptopLabel as string) || 'Laptop',
            deskLabel: (hitMesh.userData.deskLabel as string) || 'Meja Utama',
            originRect,
          });
          return;
        }

        const chairHits = this.raycaster.intersectObjects(this.chairHitMeshes, false);
        if (chairHits.length > 0) {
          const chairId = chairHits[0].object.userData.chairId as string | undefined;
          if (chairId) {
            this.sitInChair(chairId);
            return;
          }
        }
      }

      // Check Videotron click
      if (this.videotronMesh) {
        const vHits = this.raycaster.intersectObject(this.videotronMesh, false);
        if (vHits.length > 0) {
          this.callbacks.onVideotronClick();
          return;
        }
      }

      // Click-floor POV is active ONLY while currently inside Floor POV mode!
      if (this.povActive && this.liftRidePhase === 'idle') {
        const floorTargets: THREE.Object3D[] = [...this.mezzFloorMeshes];
        if (this.fieldMesh) floorTargets.push(this.fieldMesh);
        const fHits = this.raycaster.intersectObjects(floorTargets, false);
        for (const hit of fHits) {
          if (!hit.face) continue;
          this.povNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
          this.povHitNormal.copy(hit.face.normal).applyMatrix3(this.povNormalMatrix).normalize();
          if (this.povHitNormal.y < 0.7) continue;
          const clickedFloor: 1 | 2 = hit.object === this.fieldMesh ? 1 : 2;
          this.goToFloorPov(clickedFloor, { x: hit.point.x, z: hit.point.z });
          return;
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.povActive || this.povOverlayOpen) return;
      e.preventDefault();
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + e.deltaY * 0.03, 32, 78);
      this.camera.updateProjectionMatrix();
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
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
      dom.removeEventListener('wheel', onWheel);
    };
  }

  private cleanupListeners = () => {};

  private updateFrame(dt: number): void {
    this.clockElapsed += dt;

    // Gentle fade-out pulse on clicked floor POV target marker
    if (this.povMarkerGroup.visible) {
      this.povMarkerFade = Math.max(0, this.povMarkerFade - dt);
      const scale = 1 + Math.sin(this.clockElapsed * 6) * 0.1;
      this.povMarkerGroup.scale.set(scale, 1, scale);
      if (this.povMarkerFade <= 0 && this.liftRidePhase === 'idle' && !this.povTransitioning) {
        this.povMarkerGroup.visible = false;
      }
    }

    // Active Floor 1 / 2 POV (and choreographed Lift Ride between floors!)
    if (this.povActive) {
      if (this.liftRidePhase !== 'idle') {
        this.liftRideElapsed += dt;
        const rawT = Math.min(1, this.liftRideElapsed / this.liftRideDuration);
        const ease = 0.5 - 0.5 * Math.cos(rawT * Math.PI);

        if (this.liftRidePhase === 'to_lift') {
          this.camera.position.lerpVectors(this.liftRideStartPos, this.liftRideEndPos, ease);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          // Pre-summon cabin toward boarding floor while walking to lift
          const targetCab = this.getFloorCabY(this.liftRideFromFloor);
          this.currentCabY = THREE.MathUtils.lerp(this.liftRideStartCabY, targetCab, ease);
          this.currentDoorOpen = THREE.MathUtils.lerp(this.liftRideStartDoor, 0, Math.min(1, rawT * 2));
          if (rawT >= 1) this.beginLiftPhase('wait_doors', 0.85);
        } else if (this.liftRidePhase === 'wait_doors') {
          this.currentCabY = this.getFloorCabY(this.liftRideFromFloor);
          this.currentDoorOpen = ease;
          this.camera.position.copy(this.liftRideEndPos);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          if (rawT >= 1) this.beginLiftPhase('enter_lift', 1.1);
        } else if (this.liftRidePhase === 'enter_lift') {
          this.currentCabY = this.getFloorCabY(this.liftRideFromFloor);
          this.currentDoorOpen = 1;
          this.camera.position.lerpVectors(this.liftRideStartPos, this.liftRideEndPos, ease);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          if (rawT >= 1) this.beginLiftPhase('close_doors', 0.72);
        } else if (this.liftRidePhase === 'close_doors') {
          this.currentCabY = this.getFloorCabY(this.liftRideFromFloor);
          this.currentDoorOpen = 1 - ease;
          this.camera.position.copy(this.liftRideEndPos);
          this.camera.quaternion.copy(this.liftRideEndQuat);
          if (rawT >= 1) this.beginLiftPhase('ride_vertical', 2.8);
        } else if (this.liftRidePhase === 'ride_vertical') {
          const fromCab = this.getFloorCabY(this.liftRideFromFloor);
          const toCab = this.getFloorCabY(this.liftRideToFloor);
          this.currentCabY = THREE.MathUtils.lerp(fromCab, toCab, ease);
          this.currentDoorOpen = 0;
          this.camera.position.set(this.liftX, this.currentCabY + 1.65, this.liftZ);
          const lookBase = this.computeLookYawPitch(
            this.camera.position,
            new THREE.Vector3(0, this.camera.position.y * 0.45 + 1.2, 0)
          );
          this.povTargetEuler.set(
            THREE.MathUtils.clamp(lookBase.pitch + this.liftManualLookOffsetPitch, -1.15, 1.15),
            lookBase.yaw + this.liftManualLookOffsetYaw,
            0,
            'YXZ'
          );
          this.camera.quaternion.setFromEuler(this.povTargetEuler);
          if (rawT >= 1) {
            this.povFloor = this.liftRideToFloor;
            this.beginLiftPhase('open_doors', 0.85);
          }
        } else if (this.liftRidePhase === 'open_doors') {
          this.currentCabY = this.getFloorCabY(this.liftRideToFloor);
          this.currentDoorOpen = ease;
          this.camera.position.copy(this.liftRideEndPos);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          if (rawT >= 1) this.beginLiftPhase('exit_lift', 1.1);
        } else if (this.liftRidePhase === 'exit_lift') {
          this.currentCabY = this.getFloorCabY(this.liftRideToFloor);
          this.currentDoorOpen = 1 - Math.max(0, (rawT - 0.55) / 0.45);
          this.camera.position.lerpVectors(this.liftRideStartPos, this.liftRideEndPos, ease);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          if (rawT >= 1) this.beginLiftPhase('to_vantage', 1.45);
        } else if (this.liftRidePhase === 'to_vantage') {
          this.currentCabY = this.getFloorCabY(this.liftRideToFloor);
          this.currentDoorOpen = 0;
          this.camera.position.lerpVectors(this.liftRideStartPos, this.liftRideEndPos, ease);
          this.camera.quaternion.slerpQuaternions(this.liftRideStartQuat, this.liftRideEndQuat, ease);
          if (rawT >= 1) {
            this.liftRidePhase = 'idle';
            this.liftCustomTarget = null;
            this.povPos.copy(this.liftRideEndPos);
            this.emitFloorPov();
          }
        }
      } else {
        // Free look & constrained floor walk inside L1 or L2
        const moveSpeed = 5.4 * dt;
        if (
          !this.povOverlayOpen &&
          (this.keys.has('KeyW') ||
            this.keys.has('ArrowUp') ||
            this.keys.has('KeyS') ||
            this.keys.has('ArrowDown') ||
            this.keys.has('KeyA') ||
            this.keys.has('ArrowLeft') ||
            this.keys.has('KeyD') ||
            this.keys.has('ArrowRight'))
        ) {
          // Pressing WASD while seated smoothly stands up from the chair first
          if (this.povSeated) {
            this.povSeated = false;
            this.povSeatChairId = null;
            this.povSeatLabel = null;
            this.emitFloorPov();
          }
          this.povTargetEuler.set(0, this.povYaw, 0, 'YXZ');
          _fwd.set(0, 0, -1).applyEuler(this.povTargetEuler).normalize();
          _right.crossVectors(_fwd, _up).normalize();
          const dz =
            (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
            (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
          const dx =
            (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
            (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
          const nextX = this.povPos.x + (_fwd.x * dz + _right.x * dx) * moveSpeed;
          const nextZ = this.povPos.z + (_fwd.z * dz + _right.z * dx) * moveSpeed;

          if (this.povFloor === 1) {
            this.povPos.x = THREE.MathUtils.clamp(nextX, -HALL_W / 2 + 1.0, HALL_W / 2 - 1.0);
            this.povPos.z = THREE.MathUtils.clamp(nextZ, -HALL_D / 2 + 1.2, HALL_D / 2 - 1.2);
          } else {
            // Smooth axis-sliding bounds along the U-shaped mezzanine oak deck
            if (this.isInsideMezzanineWalk(nextX, this.povPos.z)) {
              this.povPos.x = nextX;
            }
            if (this.isInsideMezzanineWalk(this.povPos.x, nextZ)) {
              this.povPos.z = nextZ;
            }
          }
          this.povPos.y = this.getFloorEyeY(this.povFloor);
        }

        this.povTargetEuler.set(this.povPitch, this.povYaw, 0, 'YXZ');
        this.povTargetQuat.setFromEuler(this.povTargetEuler);

        if (this.povTransitioning) {
          const k = 1 - Math.exp(-5.0 * dt);
          this.camera.position.lerp(this.povPos, k);
          this.camera.quaternion.slerp(this.povTargetQuat, k);
          if (
            this.camera.position.distanceTo(this.povPos) < 0.05 &&
            this.camera.quaternion.angleTo(this.povTargetQuat) < 0.015
          ) {
            this.camera.position.copy(this.povPos);
            this.camera.quaternion.copy(this.povTargetQuat);
            this.povTransitioning = false;
          }
        } else {
          this.camera.position.copy(this.povPos);
          this.camera.quaternion.copy(this.povTargetQuat);
        }
      }
    } else if (this.tourActive) {
      // Cinematic Tour mode (C)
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

    // Smooth WASD movement along Mezzanine/Floor when not in POV
    if (!this.povActive) {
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
          const beatPose = prevSet
            ? evaluateMemberPoseAtProgress(a, b, p, currSet.counts, state.field.gridStep)
            : null;
          const pt = draggedPos ?? beatPose ?? b;
          const deg = beatPose ? beatPose.facing : b.facing;

          const isJdt = beatPose
            ? beatPose.activeAction === 'IN_PLACE_MARCH'
            : Boolean(b.isInPlaceMarch || b.actions?.some((act) => act.type === 'IN_PLACE_MARCH'));
          const isHolding = beatPose ? beatPose.isHolding : false;
          const isMoving = beatPose ? beatPose.isMarching : isJdt;

          const beatPhase = this.clockElapsed * (state.meta.bpm / 60) * Math.PI;
          const jdtBob = state.isPlaying && isJdt && !isHolding ? Math.abs(Math.sin(beatPhase)) * 0.095 : 0;
          const limbSwing =
            state.isPlaying && isMoving && !isHolding
              ? Math.sin(beatPhase) * (isJdt ? 0.82 : 0.55)
              : 0;

          rig.group.position.set(pt.x, (draggedPos ? 0.06 : 0) + jdtBob, -pt.y);
          // 0° faces +Y (Three.js -Z), clockwise rotation
          rig.group.rotation.y = Math.PI - (deg * Math.PI) / 180;

          // Marching / Jalan di Tempat limb swing during playback (still during Diam/HOLD)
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

    // Animate panoramic L1 <-> L2 lift cabin, sliding doors & hoisting cable
    if (this.liftCabin && this.liftDoorLeft && this.liftDoorRight && this.liftCable) {
      let cabY = this.currentCabY;
      let doorOpen = this.currentDoorOpen;

      if (this.liftRidePhase === 'idle') {
        const cycle = this.clockElapsed % 12.0;
        let travelT = 0;
        doorOpen = 0;
        if (cycle < 2.2) {
          travelT = 0;
          doorOpen = Math.sin((cycle / 2.2) * Math.PI);
        } else if (cycle < 6.0) {
          const u = (cycle - 2.2) / 3.8;
          travelT = 0.5 - 0.5 * Math.cos(u * Math.PI);
        } else if (cycle < 8.2) {
          travelT = 1;
          doorOpen = Math.sin(((cycle - 6.0) / 2.2) * Math.PI);
        } else {
          const u = (cycle - 8.2) / 3.8;
          travelT = 0.5 + 0.5 * Math.cos(u * Math.PI);
        }
        this.ambientCabY = travelT * (MEZZ_Y - 0.14);
        this.ambientDoorOpen = doorOpen;
        cabY = this.ambientCabY;
        this.currentCabY = cabY;
        this.currentDoorOpen = doorOpen;
      }

      this.liftCabin.position.y = cabY;

      const halfDoorBase = 0.455;
      const openFactor = Math.max(0, doorOpen) * 0.72;
      const doorScale = 1 - openFactor;
      this.liftDoorLeft.scale.x = doorScale;
      this.liftDoorRight.scale.x = doorScale;
      this.liftDoorLeft.position.x = -halfDoorBase - openFactor * halfDoorBase;
      this.liftDoorRight.position.x = halfDoorBase + openFactor * halfDoorBase;

      const cableTop = this.liftShaftTopY - 0.05;
      const cableBot = cabY + this.liftCabinH;
      const cableLen = Math.max(0.15, cableTop - cableBot);
      this.liftCable.scale.set(1, cableLen, 1);
      this.liftCable.position.y = cableBot + cableLen / 2;
    }

    if (!this.povActive) {
      this.controls.update();
    }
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
