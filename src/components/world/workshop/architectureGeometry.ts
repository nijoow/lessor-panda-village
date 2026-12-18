import * as THREE from 'three';
import { WORKSHOP_ROOM } from '@/constants/world/workshop';
import {
  BACK_WALL_Z,
  CHAIR_POS,
  CHAIR_YAW,
  createBoard,
  createCord,
  createPolygonExtrude,
  createSurface,
  DOOR_X,
  ROOM_HALF_D,
  ROOM_HALF_W,
  RUG_CENTER,
  RUG_TOP_Y,
  type Vec3,
  WALL_HEIGHT,
  WALL_THICKNESS,
  WINDOW_CENTER_X,
  WINDOW_CENTER_Y,
  WINDOW_OPENING_H,
  WINDOW_OPENING_W,
  WINDOW_SILL_Y,
  WorkshopModel,
} from './model';

const OAK_PALETTE = ['#c4976b', '#ba8c60', '#cb9f73', '#b3855a', '#c09266', '#c89b6e'];

const hashSeed = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Staggered beveled oak floorboards + dark subfloor seams + stepped walnut diorama plinth.
 */
export const buildWorkshopFloor = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();
  const roomW = WORKSHOP_ROOM.width;
  const roomD = WORKSHOP_ROOM.depth;

  // Recessed warm-oak subfloor visible through subtle tongue-and-groove plank seams.
  model.box([roomW + 0.04, 0.08, roomD + 0.04], '#7c593e', [0, -0.06, 0], undefined, 0, 0.94);

  // Staggered horizontal oak floorboards running along X.
  const rows = 15;
  const rowDepth = roomD / rows;
  const plankThickness = 0.056;
  const gap = 0.01;

  for (let row = 0; row < rows; row++) {
    const z = -ROOM_HALF_D + (row + 0.5) * rowDepth;
    const offset = (row % 3) * 1.15 + hashSeed(row * 5) * 0.45;
    const joints: number[] = [-ROOM_HALF_W];
    let cursor = -ROOM_HALF_W + 1.4 + (offset % 2.1);
    while (cursor < ROOM_HALF_W - 1.15) {
      joints.push(cursor);
      cursor += 2.35 + hashSeed(row * 17 + joints.length * 9) * 1.1;
    }
    joints.push(ROOM_HALF_W);

    for (let i = 0; i < joints.length - 1; i++) {
      const x0 = joints[i] + (i === 0 ? 0 : gap * 0.5);
      const x1 = joints[i + 1] - (i === joints.length - 2 ? 0 : gap * 0.5);
      const len = x1 - x0;
      const cx = (x0 + x1) * 0.5;
      const tint = OAK_PALETTE[(row * 5 + i * 3) % OAK_PALETTE.length];
      model.add(createBoard(len, plankThickness, rowDepth - gap, 0.011), tint, {
        position: [cx, -plankThickness * 0.5, z],
        shadeBottom: 0.93,
      });

      // Subtle wooden dowel pegs near plank ends.
      if (len > 1.2) {
        for (const endSign of [-1, 1]) {
          model.add(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 6), '#936c4c', {
            position: [cx + endSign * (len * 0.5 - 0.14), 0.001, z + endSign * 0.08],
            shadeBottom: 0.96,
          });
        }
      }
    }
  }

  // Outer handcrafted walnut diorama plinth & chamfered trim skirt.
  const plinthW = roomW + 0.56;
  const plinthD = roomD + 0.52;
  const plinthZ = -0.04;
  model.add(createBoard(plinthW, 0.34, plinthD, 0.03), '#6c4d38', {
    position: [0, -0.25, plinthZ],
    shadeBottom: 0.78,
  });
  model.add(createBoard(plinthW + 0.2, 0.12, plinthD + 0.18, 0.025), '#553b2b', {
    position: [0, -0.46, plinthZ],
    shadeBottom: 0.76,
  });

  // Low front threshold lip so the open cutaway front edge looks cleanly finished.
  model.add(createBoard(roomW + 0.44, 0.065, 0.14, 0.014), '#7b583e', {
    position: [0, -0.008, ROOM_HALF_D + 0.07],
    shadeBottom: 0.88,
  });

  return model.finish();
};

const addCutawaySideWall = (model: WorkshopModel, side: -1 | 1): void => {
  const innerX = side * ROOM_HALF_W;
  const centerX = innerX + side * (WALL_THICKNESS * 0.5);
  const halfD = ROOM_HALF_D;

  // Profile in (z, y) coordinates: tall at back (-4.0), stepping gracefully down toward front (+4.0).
  const profile: [number, number][] = [
    [-halfD - WALL_THICKNESS, 0],
    [halfD + 0.08, 0],
    [halfD + 0.08, 0.62],
    [1.15, 1.38],
    [-1.45, 2.55],
    [-halfD - WALL_THICKNESS, WALL_HEIGHT],
  ];

  // Plaster body rotated so extrusion thickness lies along X.
  const plasterGeom = createPolygonExtrude(profile, WALL_THICKNESS, 0.012);
  plasterGeom.rotateY(-Math.PI / 2);
  model.add(plasterGeom, side === -1 ? '#e5d1b1' : '#e1ccb0', {
    position: [centerX, 0, 0],
    shadeBottom: 0.84,
  });

  // Lower timber wainscot paneling along the inner face (clipped cleanly under cutaway height).
  const wainscotProfile: [number, number][] = [
    [-halfD, 0],
    [halfD, 0],
    [halfD, 0.52],
    [1.35, 1.05],
    [-halfD, 1.05],
  ];
  const wainscotGeom = createPolygonExtrude(wainscotProfile, 0.055, 0.008);
  wainscotGeom.rotateY(-Math.PI / 2);
  model.add(wainscotGeom, '#a97f59', {
    position: [innerX - side * 0.025, 0, 0],
    shadeBottom: 0.84,
  });

  // Vertical wainscot battens along the side wall.
  for (let z = -3.4; z <= 3.6; z += 0.68) {
    const capY = z > 1.35 ? 1.05 - ((z - 1.35) / (halfD - 1.35)) * 0.53 : 1.03;
    model.box(
      [0.028, Math.max(0.35, capY - 0.18), 0.042],
      '#946c49',
      [innerX - side * 0.055, 0.16 + (capY - 0.18) * 0.5, z],
      undefined,
      0.005,
    );
  }

  // Side baseboard & wainscot rail.
  model.add(createBoard(0.068, 0.18, WORKSHOP_ROOM.depth, 0.012), '#7e5a3e', {
    position: [innerX - side * 0.032, 0.09, 0],
  });
  model.add(createBoard(0.075, 0.065, 5.4, 0.012), '#886142', {
    position: [innerX - side * 0.04, 1.07, -1.3],
  });

  // Sloped cutaway dark-oak top cap rails matching the wall silhouette.
  const topSegments: [Vec3, Vec3][] = [
    [
      [centerX, WALL_HEIGHT + 0.02, -halfD - WALL_THICKNESS],
      [centerX, 2.57, -1.45],
    ],
    [
      [centerX, 2.57, -1.45],
      [centerX, 1.4, 1.15],
    ],
    [
      [centerX, 1.4, 1.15],
      [centerX, 0.64, halfD + 0.08],
    ],
  ];
  for (const [a, b] of topSegments) {
    const dz = b[2] - a[2];
    const dy = b[1] - a[1];
    const len = Math.hypot(dz, dy) + 0.06;
    const pitch = Math.atan2(dy, dz);
    model.add(createBoard(WALL_THICKNESS + 0.08, 0.078, len, 0.014), '#74523b', {
      position: [centerX, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
      rotation: [-pitch, 0, 0],
    });
  }

  // Front short end-post capping the cutaway wall nose cleanly.
  model.add(createBoard(WALL_THICKNESS + 0.06, 0.68, 0.14, 0.015), '#78553c', {
    position: [centerX, 0.34, halfD + 0.06],
  });

  // Mid-wall vertical timber post rising to the cutaway slope.
  model.add(createBoard(0.14, 2.52, 0.15, 0.014), '#7d593e', {
    position: [innerX - side * 0.02, 1.26, -1.45],
  });
};

/**
 * Architectural diorama shell: recessed back wall with real window cutout,
 * wainscot & baseboard trim, cutaway timber-framed side walls, ceiling beam,
 * crafted exit door, and recessed muntin window with beveled sill.
 */
export const buildWorkshopShell = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();
  const backCenterZ = BACK_WALL_Z - WALL_THICKNESS * 0.5;
  const winLeft = WINDOW_CENTER_X - WINDOW_OPENING_W / 2;
  const winRight = WINDOW_CENTER_X + WINDOW_OPENING_W / 2;
  const winBottom = WINDOW_CENTER_Y - WINDOW_OPENING_H / 2;
  const winTop = WINDOW_CENTER_Y + WINDOW_OPENING_H / 2;

  // Back wall built around the real window opening (4 seamless plaster segments).
  const leftSpan = winLeft - -ROOM_HALF_W;
  model.add(createBoard(leftSpan, WALL_HEIGHT, WALL_THICKNESS, 0.01), '#e7d4b5', {
    position: [-ROOM_HALF_W + leftSpan * 0.5, WALL_HEIGHT * 0.5, backCenterZ],
    shadeBottom: 0.85,
  });

  const rightSpan = ROOM_HALF_W - winRight;
  model.add(createBoard(rightSpan, WALL_HEIGHT, WALL_THICKNESS, 0.01), '#e7d4b5', {
    position: [winRight + rightSpan * 0.5, WALL_HEIGHT * 0.5, backCenterZ],
    shadeBottom: 0.85,
  });

  model.add(createBoard(WINDOW_OPENING_W + 0.04, winBottom, WALL_THICKNESS, 0.01), '#e5d1b2', {
    position: [WINDOW_CENTER_X, winBottom * 0.5, backCenterZ],
    shadeBottom: 0.85,
  });

  const headerH = WALL_HEIGHT - winTop;
  model.add(createBoard(WINDOW_OPENING_W + 0.04, headerH, WALL_THICKNESS, 0.01), '#ead9bc', {
    position: [WINDOW_CENTER_X, winTop + headerH * 0.5, backCenterZ],
    shadeBottom: 0.9,
  });

  // Back wall wainscot paneling & rail (stops cleanly at the exit door frame).
  const doorLeft = DOOR_X - 0.78;
  const doorRight = DOOR_X + 0.78;
  const mainWainscotW = doorLeft - -ROOM_HALF_W;
  model.add(createBoard(mainWainscotW, 1.04, 0.055, 0.008), '#ab815a', {
    position: [-ROOM_HALF_W + mainWainscotW * 0.5, 0.52, BACK_WALL_Z + 0.025],
    shadeBottom: 0.84,
  });
  model.add(createBoard(mainWainscotW, 0.072, 0.088, 0.012), '#865f41', {
    position: [-ROOM_HALF_W + mainWainscotW * 0.5, 1.07, BACK_WALL_Z + 0.042],
  });
  model.add(createBoard(mainWainscotW, 0.18, 0.072, 0.012), '#7b563b', {
    position: [-ROOM_HALF_W + mainWainscotW * 0.5, 0.09, BACK_WALL_Z + 0.036],
  });

  const rightWainscotW = ROOM_HALF_W - doorRight;
  if (rightWainscotW > 0.1) {
    model.add(createBoard(rightWainscotW, 1.04, 0.055, 0.008), '#ab815a', {
      position: [doorRight + rightWainscotW * 0.5, 0.52, BACK_WALL_Z + 0.025],
    });
    model.add(createBoard(rightWainscotW, 0.072, 0.088, 0.012), '#865f41', {
      position: [doorRight + rightWainscotW * 0.5, 1.07, BACK_WALL_Z + 0.042],
    });
    model.add(createBoard(rightWainscotW, 0.18, 0.072, 0.012), '#7b563b', {
      position: [doorRight + rightWainscotW * 0.5, 0.09, BACK_WALL_Z + 0.036],
    });
  }

  // Vertical wainscot groove battens along back wall.
  for (let x = -4.55; x < doorLeft - 0.15; x += 0.62) {
    model.box([0.042, 0.84, 0.028], '#936b48', [x, 0.6, BACK_WALL_Z + 0.058], undefined, 0.005);
  }

  // Heavy back corner posts, intermediate vertical timber studs, and top ceiling beam.
  for (const x of [-ROOM_HALF_W - 0.04, ROOM_HALF_W + 0.04]) {
    model.add(createBoard(0.24, WALL_HEIGHT + 0.14, 0.28, 0.018), '#74523a', {
      position: [x, (WALL_HEIGHT + 0.14) * 0.5, backCenterZ + 0.04],
    });
  }
  for (const x of [-1.42, 2.25]) {
    model.add(createBoard(0.14, WALL_HEIGHT, 0.13, 0.012), '#825d41', {
      position: [x, WALL_HEIGHT * 0.5, BACK_WALL_Z + 0.04],
    });
  }

  // Warm back ceiling beam + decorative short stub rafters (clear of camera view).
  model.add(createBoard(WORKSHOP_ROOM.width + 0.62, 0.24, 0.34, 0.02), '#6d4c35', {
    position: [0, WALL_HEIGHT + 0.06, BACK_WALL_Z + 0.02],
  });
  for (const x of [-4.1, -2.15, 0.15, 2.15, 4.15]) {
    model.add(createBoard(0.13, 0.15, 0.68, 0.014), '#7b573d', {
      position: [x, WALL_HEIGHT - 0.02, BACK_WALL_Z + 0.22],
    });
  }
  // Diagonal corner knee braces framing the back ceiling beam.
  model.beam([-4.92, 2.74, BACK_WALL_Z + 0.08], [-4.32, 3.28, BACK_WALL_Z + 0.08], 0.055, 0.055, '#7c573d', 6);
  model.beam([4.92, 2.74, BACK_WALL_Z + 0.08], [4.32, 3.28, BACK_WALL_Z + 0.08], 0.055, 0.055, '#7c573d', 6);

  // Left & right cutaway side walls.
  addCutawaySideWall(model, -1);
  addCutawaySideWall(model, 1);

  // ── Crafted Recessed Window Frame, Muntins & Deep Beveled Sill ──
  const frameZ = BACK_WALL_Z - 0.04;
  // Outer jambs & header lintel + eave cap molding.
  model.add(createBoard(0.14, WINDOW_OPENING_H + 0.24, 0.32, 0.014), '#845e40', {
    position: [winLeft - 0.05, WINDOW_CENTER_Y, frameZ],
  });
  model.add(createBoard(0.14, WINDOW_OPENING_H + 0.24, 0.32, 0.014), '#845e40', {
    position: [winRight + 0.05, WINDOW_CENTER_Y, frameZ],
  });
  model.add(createBoard(WINDOW_OPENING_W + 0.36, 0.15, 0.34, 0.016), '#7c573b', {
    position: [WINDOW_CENTER_X, winTop + 0.06, frameZ + 0.02],
  });
  model.add(createBoard(WINDOW_OPENING_W + 0.48, 0.075, 0.38, 0.014), '#6f4d34', {
    position: [WINDOW_CENTER_X, winTop + 0.16, frameZ + 0.04],
  });

  // Inner sash frame + 6-pane muntin mullions.
  const sashZ = BACK_WALL_Z - 0.11;
  model.add(createBoard(WINDOW_OPENING_W, 0.075, 0.085, 0.01), '#9c734f', {
    position: [WINDOW_CENTER_X, winTop - 0.03, sashZ],
  });
  model.add(createBoard(WINDOW_OPENING_W, 0.075, 0.085, 0.01), '#9c734f', {
    position: [WINDOW_CENTER_X, winBottom + 0.03, sashZ],
  });
  for (const offset of [-0.34, 0.34]) {
    model.add(createBoard(0.055, WINDOW_OPENING_H, 0.075, 0.008), '#9b724e', {
      position: [WINDOW_CENTER_X + offset, WINDOW_CENTER_Y, sashZ],
    });
  }
  model.add(createBoard(WINDOW_OPENING_W, 0.055, 0.075, 0.008), '#9b724e', {
    position: [WINDOW_CENTER_X, WINDOW_CENTER_Y + 0.04, sashZ],
  });

  // Exterior recess shroud box behind the back wall so the backdrop glow sits in real depth.
  model.add(createBoard(WINDOW_OPENING_W + 0.26, 0.1, 0.32, 0.008), '#6c5340', {
    position: [WINDOW_CENTER_X, winTop + 0.04, BACK_WALL_Z - 0.26],
  });
  model.add(createBoard(WINDOW_OPENING_W + 0.26, 0.1, 0.32, 0.008), '#7a5c44', {
    position: [WINDOW_CENTER_X, winBottom - 0.04, BACK_WALL_Z - 0.26],
  });

  // Deep beveled oak windowsill + carved wooden apron & support brackets.
  const sillDepth = 0.86;
  const sillZ = BACK_WALL_Z + sillDepth * 0.5 - 0.04;
  model.add(createBoard(2.44, 0.12, sillDepth, 0.022), '#a57952', {
    position: [WINDOW_CENTER_X, WINDOW_SILL_Y - 0.06, sillZ],
    shadeBottom: 0.84,
  });
  model.add(createBoard(2.26, 0.075, 0.12, 0.012), '#8d6444', {
    position: [WINDOW_CENTER_X, WINDOW_SILL_Y - 0.15, BACK_WALL_Z + 0.08],
  });
  for (const bx of [WINDOW_CENTER_X - 0.86, WINDOW_CENTER_X + 0.86]) {
    const bracketProfile: [number, number][] = [
      [0, 0],
      [0.54, 0],
      [0.54, -0.09],
      [0.2, -0.2],
      [0.08, -0.44],
      [0, -0.44],
    ];
    const bracket = createPolygonExtrude(bracketProfile, 0.1, 0.01);
    bracket.rotateY(-Math.PI / 2);
    model.add(bracket, '#845d3f', {
      position: [bx, WINDOW_SILL_Y - 0.11, BACK_WALL_Z + 0.02],
    });
  }

  // ── Crafted Recessed Exit Door ──
  const doorFrameZ = BACK_WALL_Z + 0.05;
  const doorH = 2.54;
  const doorW = 1.32;
  // Outer jambs, header & lintel crown molding.
  model.add(createBoard(0.14, doorH + 0.16, 0.22, 0.014), '#74513b', {
    position: [DOOR_X - doorW * 0.5 - 0.06, (doorH + 0.16) * 0.5, doorFrameZ],
  });
  model.add(createBoard(0.14, doorH + 0.16, 0.22, 0.014), '#74513b', {
    position: [DOOR_X + doorW * 0.5 + 0.06, (doorH + 0.16) * 0.5, doorFrameZ],
  });
  model.add(createBoard(doorW + 0.34, 0.16, 0.24, 0.015), '#6e4c37', {
    position: [DOOR_X, doorH + 0.1, doorFrameZ + 0.01],
  });
  model.add(createBoard(doorW + 0.46, 0.075, 0.28, 0.014), '#60412e', {
    position: [DOOR_X, doorH + 0.21, doorFrameZ + 0.03],
  });
  // Door threshold timber sill strip.
  model.add(createBoard(doorW + 0.22, 0.045, 0.26, 0.01), '#6b4c37', {
    position: [DOOR_X, 0.022, doorFrameZ + 0.03],
  });

  // Recessed vertical beveled plank door leaf (5 planks).
  const leafZ = BACK_WALL_Z + 0.04;
  const plankCount = 5;
  const plankW = doorW / plankCount;
  const doorTones = ['#b37c52', '#ab754d', '#ba8358', '#ae7850', '#b57e54'];
  for (let i = 0; i < plankCount; i++) {
    const px = DOOR_X - doorW * 0.5 + (i + 0.5) * plankW;
    model.add(createBoard(plankW - 0.014, doorH - 0.04, 0.085, 0.012), doorTones[i], {
      position: [px, doorH * 0.5 + 0.02, leafZ],
      shadeBottom: 0.86,
    });
  }
  // Horizontal batten cross-rails & subtle recessed panel trim on the door.
  for (const ry of [0.36, 1.22, 2.18]) {
    model.add(createBoard(doorW - 0.06, 0.13, 0.042, 0.01), '#976643', {
      position: [DOOR_X, ry, leafZ + 0.048],
    });
  }
  // Diagonal brace cleanly seated between lower and middle rails without crossing the knob.
  model.beam(
    [DOOR_X - 0.44, 0.42, leafZ + 0.05],
    [DOOR_X + 0.34, 1.15, leafZ + 0.05],
    0.042,
    0.042,
    '#9d6c47',
    6,
  );
  // Small wooden charm plaque hanging under the door bell.
  model.add(createBoard(0.11, 0.15, 0.018, 0.005), '#d4aa77', {
    position: [DOOR_X, 1.72, leafZ + 0.1],
    rotation: [0, 0, 0.08],
  });

  return model.finish();
};

const addCurtainPanel = (model: WorkshopModel, side: -1 | 1): void => {
  const edgeX = WINDOW_CENTER_X + side * (WINDOW_OPENING_W * 0.5 + 0.12);
  const topY = WINDOW_CENTER_Y + WINDOW_OPENING_H * 0.5 + 0.18;
  const bottomY = WINDOW_SILL_Y + 0.04;
  const zBase = BACK_WALL_Z + 0.14;
  const cols = 10;
  const rows = 12;
  const width = 0.46;

  const vertices: Vec3[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = top rod, 1 = bottom hem
    const y = topY - v * (topY - bottomY);
    // Gentle tie-back pinch at v ≈ 0.62 pulling outward toward side edge.
    const pinch = Math.exp(-Math.pow((v - 0.62) / 0.22, 2));
    const sway = side * (0.04 + 0.16 * pinch + 0.03 * v);
    const spanScale = 1 - 0.34 * pinch + 0.08 * v;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const localX = -side * u * width * spanScale;
      const x = edgeX + sway + localX;
      const pleat = Math.sin(u * Math.PI * 5) * (0.042 - 0.016 * pinch);
      const z = zBase + pleat + 0.025 * (1 - pinch);
      vertices.push([x, y, z]);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  model.add(createSurface(vertices, indices), '#f1e5ce', { shadeBottom: 0.87 });

  // Warm terracotta fabric tie-back band around the pinched waist.
  const tieY = topY - 0.62 * (topY - bottomY);
  const tieCenter = edgeX + side * 0.12;
  model.add(
    createCord(
      [
        [tieCenter + side * 0.06, tieY + 0.02, zBase - 0.05],
        [tieCenter - side * 0.08, tieY, zBase + 0.07],
        [tieCenter - side * 0.24, tieY - 0.015, zBase + 0.05],
        [tieCenter - side * 0.22, tieY + 0.01, zBase - 0.04],
      ],
      0.018,
      10,
      6,
    ),
    '#be7558',
    { shadeBottom: 0.9 },
  );
};

/**
 * Soft matte textiles: concentric woven oval floor rug, braided threshold doormat,
 * draped window curtains, plump chair cushion, and hanging linen cloth on peg rail.
 */
export const buildWorkshopTextiles = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();

  // ── Woven Oval Center Floor Rug (cream, muted sage, warm terracotta rings) ──
  const [rx, rz] = RUG_CENTER;
  const rugRings: { sx: number; sz: number; h: number; y: number; color: string }[] = [
    { sx: 2.24, sz: 1.62, h: 0.012, y: 0.006, color: '#d8c5a3' }, // outer braided cream lip
    { sx: 2.12, sz: 1.52, h: 0.014, y: 0.008, color: '#be765b' }, // terracotta border ring
    { sx: 1.84, sz: 1.32, h: 0.015, y: 0.009, color: '#e6d6b8' }, // inner cream accent
    { sx: 1.68, sz: 1.2, h: 0.016, y: 0.01, color: '#8ea083' }, // muted sage ring
    { sx: 1.34, sz: 0.96, h: 0.017, y: 0.011, color: '#efe2c7' }, // warm cream center
    { sx: 0.72, sz: 0.52, h: 0.018, y: 0.012, color: '#e4d2b2' }, // subtle center medallion
  ];
  for (const ring of rugRings) {
    model.add(new THREE.CylinderGeometry(1, 1.02, ring.h, 36), ring.color, {
      position: [rx, ring.y, rz],
      scale: [ring.sx, 1, ring.sz],
      shadeBottom: 0.95,
    });
  }

  // Subtle braided concentric weave ridges on top of the rug.
  for (const [ratio, tint] of [
    [0.98, '#ccb693'],
    [0.85, '#aa654c'],
    [0.68, '#7b8c71'],
  ] as const) {
    const pts: Vec3[] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([rx + Math.cos(a) * 2.12 * ratio, RUG_TOP_Y - 0.001, rz + Math.sin(a) * 1.52 * ratio]);
    }
    model.add(createCord(pts, 0.012, 28, 5, true), tint, { shadeBottom: 0.94 });
  }

  // ── Woven Coir Doormat at the Exit Threshold ──
  const matZ = BACK_WALL_Z + 0.64;
  model.add(createBoard(1.28, 0.024, 0.64, 0.008), '#b89468', {
    position: [DOOR_X, 0.012, matZ],
    shadeBottom: 0.92,
  });
  model.add(createBoard(1.12, 0.012, 0.48, 0.004), '#8a997b', {
    position: [DOOR_X, 0.022, matZ],
    shadeBottom: 0.94,
  });
  model.add(createBoard(0.96, 0.012, 0.34, 0.004), '#c6a276', {
    position: [DOOR_X, 0.025, matZ],
    shadeBottom: 0.94,
  });

  // ── Soft Draped Window Curtains (left & right edges) ──
  addCurtainPanel(model, -1);
  addCurtainPanel(model, 1);

  // ── Cozy Chair Fabric Seat Cushion ──
  const cushion = createBoard(0.74, 0.11, 0.7, 0.042, 2);
  model.add(cushion, '#c97e61', {
    position: [CHAIR_POS[0], 0.735, CHAIR_POS[2]],
    rotation: [0, CHAIR_YAW, 0],
    shadeBottom: 0.88,
  });
  // Soft cream button-tuft accents on the cushion.
  const cos = Math.cos(CHAIR_YAW);
  const sin = Math.sin(CHAIR_YAW);
  for (const [lx, lz] of [
    [-0.16, -0.14],
    [0.16, -0.14],
    [-0.16, 0.14],
    [0.16, 0.14],
  ]) {
    const wx = CHAIR_POS[0] + lx * cos + lz * sin;
    const wz = CHAIR_POS[2] - lx * sin + lz * cos;
    model.add(new THREE.SphereGeometry(0.022, 8, 6), '#f0e2c6', {
      position: [wx, 0.79, wz],
      scale: [1, 0.45, 1],
      shadeBottom: 0.94,
    });
  }

  // ── Small Folded Linen Towel Hanging on Back-Wall Peg Rail ──
  model.add(createBoard(0.24, 0.44, 0.045, 0.014), '#e8dcc2', {
    position: [1.05, 1.03, BACK_WALL_Z + 0.12],
    rotation: [0.05, 0, -0.04],
    shadeBottom: 0.86,
  });
  model.add(createBoard(0.24, 0.042, 0.05, 0.006), '#9aa88c', {
    position: [1.06, 0.89, BACK_WALL_Z + 0.125],
    rotation: [0.05, 0, -0.04],
    shadeBottom: 0.9,
  });

  return model.finish();
};
