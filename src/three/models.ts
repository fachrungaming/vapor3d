import * as THREE from 'three';
import type { Personnel } from '../lib/types';
import {
  createFlagTexture,
  createLabelSpriteTexture,
  createLaptopScreenTexture,
  createTufBezelChinTexture,
  createTufKeyboardDeckTexture,
  createTufLidBackTexture,
  createTufRearVentTexture,
} from './textures';

export interface PersonnelRig {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  baseRing: THREE.Mesh;
  warningRing: THREE.Mesh;
  labelSprite: THREE.Sprite;
  hitBox: THREE.Mesh;
}

/**
 * Composite 8-part procedural Paskibra ceremonial figure (grounded bottom-center at y=0).
 */
export function createPersonnelFigure(member: Personnel): PersonnelRig {
  const group = new THREE.Group();
  group.name = `personnel-${member.id}`;

  const memberColor = new THREE.Color(member.color);
  const uniformWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.72,
    metalness: 0.05,
  });
  const trouserDark = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.78,
    metalness: 0.05,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.25,
    metalness: 0.2,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd9a784,
    roughness: 0.65,
    metalness: 0.0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: member.color,
    roughness: 0.35,
    metalness: 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.22,
    metalness: 0.85,
  });

  // Base directional disc & marker color ring
  const baseRingMat = new THREE.MeshStandardMaterial({
    color: memberColor,
    roughness: 0.35,
    metalness: 0.25,
    emissive: memberColor,
    emissiveIntensity: 0.2,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24), baseRingMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.02;
  group.add(baseRing);

  // Facing chevron arrow pointing toward local +Z (matching boots, buckle, and face)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, -0.56);
  arrowShape.lineTo(0.14, -0.32);
  arrowShape.lineTo(-0.14, -0.32);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  const arrow = new THREE.Mesh(arrowGeo, baseRingMat);
  arrow.rotation.x = -Math.PI / 2;
  arrow.position.y = 0.024;
  group.add(arrow);

  // Warning ring (collision / boundary)
  const warningRing = new THREE.Mesh(
    new THREE.RingGeometry(0.41, 0.52, 24),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  warningRing.rotation.x = -Math.PI / 2;
  warningRing.position.y = 0.028;
  warningRing.visible = false;
  group.add(warningRing);

  // Legs with hip pivots for marching swing
  const legGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.68, 10);
  const bootGeo = new THREE.BoxGeometry(0.12, 0.1, 0.2);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.1, 0.78, 0);
  const lMesh = new THREE.Mesh(legGeo, trouserDark);
  lMesh.position.y = -0.34;
  lMesh.castShadow = true;
  const lBoot = new THREE.Mesh(bootGeo, bootMat);
  lBoot.position.set(0, -0.73, 0.03);
  leftLeg.add(lMesh, lBoot);
  group.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.1, 0.78, 0);
  const rMesh = new THREE.Mesh(legGeo, trouserDark);
  rMesh.position.y = -0.34;
  rMesh.castShadow = true;
  const rBoot = new THREE.Mesh(bootGeo, bootMat);
  rBoot.position.set(0, -0.73, 0.03);
  rightLeg.add(rMesh, rBoot);
  group.add(rightLeg);

  // Torso tunic
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 0.22), uniformWhite);
  torso.position.y = 1.04;
  torso.castShadow = true;
  group.add(torso);

  // Ceremonial belt & sash
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.24), bootMat);
  belt.position.y = 0.84;
  group.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.04), goldMat);
  buckle.position.set(0, 0.84, 0.125);
  group.add(buckle);

  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.23), accentMat);
  sash.position.set(0, 1.24, 0);
  group.add(sash);

  // Arms with shoulder pivots
  const armGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.48, 8);
  const gloveGeo = new THREE.SphereGeometry(0.048, 8, 8);
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.24, 1.25, 0);
  const laMesh = new THREE.Mesh(armGeo, uniformWhite);
  laMesh.position.y = -0.22;
  laMesh.castShadow = true;
  const lGlove = new THREE.Mesh(gloveGeo, gloveMat);
  lGlove.position.y = -0.47;
  leftArm.add(laMesh, lGlove);
  group.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.24, 1.25, 0);
  const raMesh = new THREE.Mesh(armGeo, uniformWhite);
  raMesh.position.y = -0.22;
  raMesh.castShadow = true;
  const rGlove = new THREE.Mesh(gloveGeo, gloveMat);
  rGlove.position.y = -0.47;
  rightArm.add(raMesh, rGlove);
  group.add(rightArm);

  // Head & Peci cap with gold emblem
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), skinMat);
  head.position.y = 1.46;
  head.castShadow = true;
  group.add(head);

  const peci = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.26), bootMat);
  peci.position.set(0, 1.56, -0.01);
  group.add(peci);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), goldMat);
  crest.position.set(0, 1.56, 0.125);
  group.add(crest);

  // Label Sprite above head
  const labelTex = createLabelSpriteTexture(member.label || member.code, 'rgba(15,23,42,0.88)');
  const labelSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false }));
  labelSprite.position.y = 1.98;
  labelSprite.scale.set(0.95, 0.24, 1);
  group.add(labelSprite);

  // Invisible simplified hitbox for snappy raycasting
  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.9, 0.65),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.y = 0.95;
  hitBox.userData.memberId = member.id;
  hitBox.layers.enable(1);
  group.add(hitBox);

  return { group, leftArm, rightArm, leftLeg, rightLeg, baseRing, warningRing, labelSprite, hitBox };
}

/**
 * Composite Flagpole (Tiang Bendera) with waving Sang Saka Merah Putih cloth.
 */
export function createFlagpole(): { group: THREE.Group; flagMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.15 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.2, metalness: 0.9 });

  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 0.22, 16), baseMat);
  step1.position.y = 0.11;
  step1.castShadow = true;
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.24, 16), baseMat);
  step2.position.y = 0.34;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.068, 7.6, 12), poleMat);
  pole.position.y = 4.1;
  pole.castShadow = true;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), goldMat);
  finial.position.y = 7.95;

  const flagGeo = new THREE.PlaneGeometry(2.1, 1.4, 16, 4);
  flagGeo.translate(1.05, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      map: createFlagTexture(),
      roughness: 0.8,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  flagMesh.position.set(0.04, 7.05, 0);
  group.add(step1, step2, pole, finial, flagMesh);
  return { group, flagMesh };
}

/**
 * Composite Ceremonial Podium (Mimbar Pembina/Pelatih).
 */
export function createPodium(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.6, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.2 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.1), woodMat);
  plinth.position.y = 0.08;
  plinth.receiveShadow = true;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.56), woodMat);
  body.position.y = 0.68;
  body.castShadow = true;
  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.04), trimMat);
  frontPanel.position.set(0, 0.7, 0.29);
  const topSlope = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.64), woodMat);
  topSlope.position.set(0, 1.24, -0.02);
  topSlope.rotation.x = 0.22;
  const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), metalMat);
  micStem.position.set(0.24, 1.38, 0.1);
  micStem.rotation.x = -0.35;
  const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }));
  micHead.position.set(0.24, 1.54, 0.03);

  group.add(plinth, body, frontPanel, topSlope, micStem, micHead);
  return group;
}

/**
 * Training Cone (Cone Batas).
 */
export function createCone(): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.25 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), baseMat);
  base.position.y = 0.025;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 12), orangeMat);
  cone.position.y = 0.33;
  cone.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 0.1, 12, 1, true), stripeMat);
  stripe.position.y = 0.35;
  group.add(base, cone, stripe);
  return group;
}

/**
 * Ergonomic Gaming Chair for Mezzanine console (5-star base, gas lift, bolstered backrest).
 */
export function createGamingChair(): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.85 });
  const leatherDark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.05 });
  const bolsterWhite = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.32), metalMat);
    arm.position.set(Math.sin(a) * 0.15, 0.08, Math.cos(a) * 0.15);
    arm.rotation.y = a;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.028, 10), leatherDark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.29, 0.032, Math.cos(a) * 0.29);
    g.add(arm, wheel);
  }
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.4, 10), metalMat);
  piston.position.y = 0.28;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.52), leatherDark);
  seat.position.y = 0.49;
  seat.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.78, 0.09), leatherDark);
  back.position.set(0, 0.9, -0.23);
  back.rotation.x = -0.1;
  back.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.095), bolsterWhite);
  stripe.position.set(0, 0.9, -0.228);
  stripe.rotation.x = -0.1;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.28), metalMat);
  armL.position.set(-0.29, 0.7, -0.02);
  const armR = armL.clone();
  armR.position.x = 0.29;
  g.add(piston, seat, back, stripe, armL, armR);
  return g;
}

function createLaptop(
  screenTex: THREE.Texture,
  shared: {
    deckTex: THREE.CanvasTexture;
    lidBackTex: THREE.CanvasTexture;
    chinTex: THREE.CanvasTexture;
    ventTex: THREE.CanvasTexture;
    chassisMat: THREE.MeshStandardMaterial;
    bezelMat: THREE.MeshStandardMaterial;
    hingeMat: THREE.MeshStandardMaterial;
  },
  scale = 1,
  meta?: { laptopId: string; laptopLabel: string; deskLabel: string }
): THREE.Group {
  const g = new THREE.Group();
  const w = 0.44 * scale;
  const d = 0.30 * scale;
  const baseH = 0.022 * scale;
  const lidH = 0.275 * scale;
  const lidT = 0.015 * scale;

  // Base chassis (matte brushed graphite-black)
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, baseH, d), shared.chassisMat);
  base.position.y = baseH / 2;
  base.castShadow = true;
  base.receiveShadow = true;

  // Keyboard & palm rest deck (front reference: translucent WASD, Devil Fruit & spec stickers)
  const deckPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.008 * scale, d - 0.008 * scale),
    new THREE.MeshStandardMaterial({
      map: shared.deckTex,
      roughness: 0.46,
      metalness: 0.32,
    })
  );
  deckPlane.rotation.x = -Math.PI / 2;
  deckPlane.position.y = baseH + 0.0012 * scale;

  // Rear twin honeycomb exhaust cooling vent strip along back edge (-Z)
  const rearVent = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.94, baseH * 0.92),
    new THREE.MeshStandardMaterial({
      map: shared.ventTex,
      roughness: 0.55,
      metalness: 0.45,
    })
  );
  rearVent.rotation.y = Math.PI;
  rearVent.position.set(0, baseH / 2, -d / 2 - 0.001 * scale);

  // Dual corner hinges connecting base & lid
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Mesh(
      new THREE.BoxGeometry(0.042 * scale, 0.018 * scale, 0.026 * scale),
      shared.hingeMat
    );
    hinge.position.set(sx * (w * 0.39), baseH + 0.005 * scale, -d / 2 + 0.018 * scale);
    g.add(hinge);
  }

  // Lid pivot on -Z edge; opens backward (-0.26 rad) so screen & keyboard face seated coach (+Z)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, baseH, -d / 2 + 0.016 * scale);
  lidPivot.rotation.x = -0.26;

  const lid = new THREE.Mesh(new THREE.BoxGeometry(w, lidH, lidT), shared.bezelMat);
  lid.position.set(0, lidH / 2, 0);
  lid.castShadow = true;

  // Signature raised top center webcam lip/notch
  const camNotch = new THREE.Mesh(
    new THREE.BoxGeometry(0.115 * scale, 0.012 * scale, lidT * 1.02),
    shared.bezelMat
  );
  camNotch.position.set(0, lidH + 0.005 * scale, 0);

  // Front live screen (+Z face)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.028 * scale, lidH - 0.056 * scale),
    new THREE.MeshBasicMaterial({ map: screenTex })
  );
  screen.position.set(0, lidH / 2 + 0.014 * scale, lidT / 2 + 0.0015 * scale);
  screen.userData.isLaptopScreen = true;
  if (meta) {
    screen.userData.laptopId = meta.laptopId;
    screen.userData.laptopLabel = meta.laptopLabel;
    screen.userData.deskLabel = meta.deskLabel;
  }

  // Front display chin bezel with ASUS logo + 144Hz Adaptive SYNC sticker
  const chin = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.008 * scale, 0.032 * scale),
    new THREE.MeshStandardMaterial({
      map: shared.chinTex,
      roughness: 0.45,
      metalness: 0.35,
    })
  );
  chin.position.set(0, 0.02 * scale, lidT / 2 + 0.0018 * scale);

  // Back lid (-Z face: brushed diagonal ribs, TUF emblem & You [Noob] sticker)
  const lidBack = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.004 * scale, lidH - 0.004 * scale),
    new THREE.MeshStandardMaterial({
      map: shared.lidBackTex,
      roughness: 0.38,
      metalness: 0.56,
    })
  );
  lidBack.rotation.y = Math.PI;
  lidBack.position.set(0, lidH / 2, -lidT / 2 - 0.0015 * scale);

  lidPivot.add(lid, camNotch, screen, chin, lidBack);
  g.add(base, deckPlane, rearVent, lidPivot);
  return g;
}

/**
 * Angled 3-Segment Coach Console Desk with 3 laptops (Main / Collision Audit / Dot Book) & LED accents.
 */
export function createCoachConsole(
  sharedScreenTex?: THREE.Texture,
  meta?: { deskId: string; deskLabel: string }
): THREE.Group {
  const deskId = meta?.deskId ?? 'console';
  const deskLabel = meta?.deskLabel ?? 'Meja Utama';
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.75 });
  const ledBlue = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });
  const ledOrange = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  const sharedLaptop = {
    deckTex: createTufKeyboardDeckTexture(),
    lidBackTex: createTufLidBackTexture(),
    chinTex: createTufBezelChinTexture(),
    ventTex: createTufRearVentTexture(),
    chassisMat: new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.42, metalness: 0.58 }),
    bezelMat: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.44, metalness: 0.48 }),
    hingeMat: new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.3, metalness: 0.78 }),
  };

  const makeSegment = (
    w: number,
    ledMat: THREE.Material,
    screenTex: THREE.Texture,
    laptopScale: number,
    slot: string,
    laptopLabel: string
  ) => {
    const seg = new THREE.Group();
    const desk = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.78), topMat);
    desk.position.y = 0.78;
    desk.castShadow = true;
    desk.receiveShadow = true;
    const led = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.025, 0.03), ledMat);
    led.position.set(0, 0.78, 0.39);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.76, 0.44), pillarMat);
    leg.position.y = 0.38;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.62), pillarMat);
    foot.position.y = 0.02;

    const laptop = createLaptop(screenTex, sharedLaptop, laptopScale, {
      laptopId: `${deskId}-${slot}`,
      laptopLabel,
      deskLabel,
    });
    laptop.position.set(0, 0.815, 0.04);
    laptop.rotation.y = 0; // Flipped so screen & keyboard face seated coach (+Z) and back lid faces out (-Z)

    seg.add(desk, led, leg, foot, laptop);
    return seg;
  };

  const tagChair = (chair: THREE.Group, slot: string, chairLabel: string) => {
    const chairId = `${deskId}-${slot}`;
    chair.userData.isChair = true;
    chair.userData.chairId = chairId;
    chair.userData.chairLabel = chairLabel;
    chair.userData.deskLabel = deskLabel;

    // Generous invisible hitbox so clicking anywhere on the chair works smoothly
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.32, 0.74),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.set(0, 0.66, 0.0);
    hitBox.userData.isChair = true;
    hitBox.userData.chairId = chairId;
    hitBox.userData.chairLabel = chairLabel;
    hitBox.userData.deskLabel = deskLabel;
    hitBox.userData.isChairHitBox = true;
    chair.add(hitBox);
  };

  const centerTex =
    sharedScreenTex ??
    createLaptopScreenTexture(
      'LAPTOP UTAMA · VAFOR3D',
      ['Kanvas 2D Formasi [LIVE]', 'Terhubung ke Videotron', 'Ekspor Dot Book / MP4', 'Timeline Set Sinkron'],
      '#0ea5e9'
    );
  const leftTex =
    sharedScreenTex ??
    createLaptopScreenTexture(
      'LAPTOP KIRI · AUDIT',
      ['Collision Checker: <0.8m', 'Step-Size: maks 0.85m', 'Kepatuhan Batas Arena', 'Indikator Zona Juri'],
      '#f97316'
    );
  const rightTex =
    sharedScreenTex ??
    createLaptopScreenTexture(
      'LAPTOP KANAN · DOT BOOK',
      ['Kartu Pribadi Danton', 'Log Aba-aba Pleton', 'Metronom: 60-180 BPM', 'Audio / Music Sync'],
      '#10b981'
    );

  const centerSeg = makeSegment(1.55, ledBlue, centerTex, 1.15, 'center', 'Laptop Utama');
  const leftSeg = makeSegment(1.2, ledOrange, leftTex, 0.95, 'left', 'Laptop Kiri');
  leftSeg.position.set(-1.32, 0, 0.16);
  leftSeg.rotation.y = 0.28;

  const rightSeg = makeSegment(1.2, ledBlue, rightTex, 0.95, 'right', 'Laptop Kanan');
  rightSeg.position.set(1.32, 0, 0.16);
  rightSeg.rotation.y = -0.28;

  // Chairs positioned cleanly behind console
  const chairC = createGamingChair();
  chairC.position.set(0, 0, 0.86);
  chairC.rotation.y = Math.PI;
  tagChair(chairC, 'center', 'Kursi Utama');

  const chairL = createGamingChair();
  chairL.position.set(-1.42, 0, 1.0);
  chairL.rotation.y = Math.PI - 0.25;
  tagChair(chairL, 'left', 'Kursi Kiri');

  const chairR = createGamingChair();
  chairR.position.set(1.42, 0, 1.0);
  chairR.rotation.y = Math.PI + 0.25;
  tagChair(chairR, 'right', 'Kursi Kanan');

  group.add(centerSeg, leftSeg, rightSeg, chairC, chairL, chairR);
  return group;
}
