import * as THREE from 'three';
import { WORKSHOP_PROPS } from '@/constants/world/workshop';
import {
  BACK_WALL_Z,
  CHAIR_POS,
  CHAIR_YAW,
  createBoard,
  createCord,
  createLathe,
  createPolygonExtrude,
  createSurface,
  DOOR_X,
  LAMP_SHADE_POS,
  ROOM_HALF_W,
  RUG_TOP_Y,
  TABLE_POS,
  TABLE_TOP_Y,
  type Vec3,
  WINDOW_CENTER_X,
  WINDOW_CENTER_Y,
  WINDOW_OPENING_H,
  WINDOW_OPENING_W,
  WINDOW_SILL_Y,
  WorkshopModel,
} from './model';

const rotateAroundY = (origin: Vec3, yaw: number, lx: number, ly: number, lz: number): Vec3 => {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [origin[0] + lx * cos + lz * sin, origin[1] + ly, origin[2] - lx * sin + lz * cos];
};

const addPaperBoat = (model: WorkshopModel, origin: Vec3, yaw: number): void => {
  const p = (x: number, y: number, z: number): Vec3 => rotateAroundY(origin, yaw, x, y, z);

  // Outer folded origami hull walls (tapered prow and stern rising gracefully).
  for (const side of [-1, 1]) {
    const hull = createSurface(
      [
        p(-0.42, 0.16, 0),
        p(-0.22, 0.0, side * 0.12),
        p(0.22, 0.0, side * 0.12),
        p(0.44, 0.18, 0),
        p(-0.28, 0.14, side * 0.19),
        p(0.0, 0.12, side * 0.21),
        p(0.28, 0.15, side * 0.19),
      ],
      side === 1
        ? [0, 1, 4, 1, 2, 5, 1, 5, 4, 2, 3, 6, 2, 6, 5]
        : [0, 4, 1, 1, 5, 2, 1, 4, 5, 2, 6, 3, 2, 5, 6],
    );
    model.add(hull, side === 1 ? '#f4e6c7' : '#d8c59e', { shadeBottom: 0.88 });

    // Inner folded hull trough rim.
    const inner = createSurface(
      [
        p(-0.34, 0.14, 0),
        p(-0.24, 0.14, side * 0.17),
        p(0.0, 0.12, side * 0.19),
        p(0.24, 0.15, side * 0.17),
        p(0.36, 0.16, 0),
        p(0.0, 0.05, side * 0.05),
      ],
      side === 1 ? [0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5] : [0, 5, 1, 1, 5, 2, 2, 5, 3, 3, 5, 4],
    );
    model.add(inner, '#cbb78f', { shadeBottom: 0.9 });
  }

  // Central origami triangular sail peak.
  const peak = createSurface(
    [
      p(-0.23, 0.08, 0),
      p(0.23, 0.08, 0),
      p(0.0, 0.11, 0.12),
      p(0.0, 0.11, -0.12),
      p(0.0, 0.47, 0),
    ],
    [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4],
  );
  model.add(peak, '#fff6df', { shadeBottom: 0.86 });

  // Slightly dampened paper corner at the prow (matches the workshop lore text).
  const dampTip = createSurface(
    [
      p(0.27, 0.15, 0.18),
      p(0.46, 0.2, 0),
      p(0.27, 0.15, -0.18),
      p(0.24, 0.02, 0.1),
      p(0.24, 0.02, -0.1),
    ],
    [0, 3, 1, 1, 4, 2, 0, 1, 2],
  );
  model.add(dampTip, '#98aba1', { shadeBottom: 0.9 });
};

const addCraftTable = (model: WorkshopModel): void => {
  const [tx, , tz] = TABLE_POS;
  const topW = WORKSHOP_PROPS.boat.width - 0.06; // 2.04
  const topD = WORKSHOP_PROPS.boat.depth - 0.07; // 1.28

  // Chamfered oak tabletop + subtle plank inlay grooves.
  model.add(createBoard(topW, 0.1, topD, 0.024), '#ae7d51', {
    position: [tx, TABLE_TOP_Y - 0.05, tz],
    shadeBottom: 0.86,
  });
  for (const dz of [-0.21, 0.21]) {
    model.box([topW - 0.06, 0.008, 0.012], '#8c603c', [tx, TABLE_TOP_Y - 0.001, tz + dz], undefined, 0, 0.96);
  }

  // Apron rails around all 4 sides + front craft drawer face.
  const apronY = TABLE_TOP_Y - 0.16;
  model.add(createBoard(topW - 0.36, 0.14, 0.06, 0.01), '#966842', {
    position: [tx, apronY, tz - topD * 0.5 + 0.13],
  });
  model.add(createBoard(topW - 0.36, 0.14, 0.06, 0.01), '#966842', {
    position: [tx, apronY, tz + topD * 0.5 - 0.13],
  });
  for (const sx of [-1, 1]) {
    model.add(createBoard(0.06, 0.14, topD - 0.32, 0.01), '#8f633e', {
      position: [tx + sx * (topW * 0.5 - 0.18), apronY, tz],
    });
  }
  // Recessed drawer face on the front (+Z) apron.
  model.add(createBoard(0.76, 0.11, 0.036, 0.01), '#a7764c', {
    position: [tx + 0.06, apronY, tz + topD * 0.5 - 0.095],
  });

  // 4 tapered splayed wooden legs + H-shaped cross-stretchers.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      model.beam(
        [tx + sx * 0.88, 0, tz + sz * 0.52],
        [tx + sx * 0.82, TABLE_TOP_Y - 0.09, tz + sz * 0.46],
        0.042,
        0.058,
        '#8b5f3c',
        8,
      );
    }
    // Side stretcher bars.
    model.beam(
      [tx + sx * 0.86, 0.24, tz - 0.5],
      [tx + sx * 0.86, 0.24, tz + 0.5],
      0.028,
      0.028,
      '#845a39',
      6,
    );
  }
  // Center cross-stretcher connecting left & right leg frames.
  model.beam([tx - 0.86, 0.24, tz], [tx + 0.86, 0.24, tz], 0.03, 0.03, '#885d3b', 6);

  // ── Tabletop Craft Props (all grounded cleanly on TABLE_TOP_Y) ──
  // 1. Folded paper boat on the right-center of the table.
  addPaperBoat(model, [tx + 0.18, TABLE_TOP_Y, tz + 0.06], -0.18);

  // 2. Remi's boat-folding diagram sheet on the front-left of the table.
  const sheetOrigin: Vec3 = [tx - 0.34, TABLE_TOP_Y + 0.008, tz + 0.25];
  const sheetYaw = 0.19;
  model.add(createBoard(0.54, 0.012, 0.42, 0.004), '#f7ebd0', {
    position: sheetOrigin,
    rotation: [0, sheetYaw, 0],
    shadeBottom: 0.96,
  });
  // Inked geometric fold crease marks & arrow sketch on the diagram sheet.
  const sp = (lx: number, lz: number): Vec3 => rotateAroundY(sheetOrigin, sheetYaw, lx, 0.009, lz);
  model.beam(sp(-0.18, -0.1), sp(0.06, -0.1), 0.007, 0.007, '#64797d', 4, 0.98);
  model.beam(sp(-0.18, -0.1), sp(-0.06, 0.07), 0.007, 0.007, '#64797d', 4, 0.98);
  model.beam(sp(0.06, -0.1), sp(-0.06, 0.07), 0.007, 0.007, '#64797d', 4, 0.98);
  model.beam(sp(0.06, 0.02), sp(0.18, 0.07), 0.007, 0.007, '#9c6654', 4, 0.98);
  model.beam(sp(0.14, 0.02), sp(0.18, 0.07), 0.006, 0.006, '#9c6654', 4, 0.98);
  model.beam(sp(0.12, 0.1), sp(0.18, 0.07), 0.006, 0.006, '#9c6654', 4, 0.98);

  // 3. Turned wooden pencil cup with colored pencils & fine brushes.
  const cupPos: Vec3 = [tx + 0.72, TABLE_TOP_Y, tz - 0.34];
  const cupProfile: [number, number][] = [
    [0.072, 0],
    [0.082, 0.02],
    [0.086, 0.16],
    [0.09, 0.2],
    [0.074, 0.205],
    [0.068, 0.14],
  ];
  model.add(createLathe(cupProfile, 12), '#9a6b43', { position: cupPos });
  const pencils: { dx: number; dz: number; tx: number; tz: number; len: number; color: string }[] = [
    { dx: -0.02, dz: -0.01, tx: -0.09, tz: -0.05, len: 0.31, color: '#cb6853' },
    { dx: 0.02, dz: -0.02, tx: 0.08, tz: -0.07, len: 0.33, color: '#dfa14d' },
    { dx: 0.01, dz: 0.02, tx: 0.06, tz: 0.09, len: 0.29, color: '#6b9162' },
    { dx: -0.025, dz: 0.02, tx: -0.08, tz: 0.08, len: 0.34, color: '#58769c' },
    { dx: 0.0, dz: 0.0, tx: 0.02, tz: -0.02, len: 0.35, color: '#7b583d' },
  ];
  for (const item of pencils) {
    const start: Vec3 = [cupPos[0] + item.dx, cupPos[1] + 0.12, cupPos[2] + item.dz];
    const end: Vec3 = [cupPos[0] + item.tx, cupPos[1] + item.len, cupPos[2] + item.tz];
    model.beam(start, end, 0.012, 0.011, item.color, 6, 0.92);
    // Sharpened wooden pencil cone tip.
    model.add(new THREE.ConeGeometry(0.011, 0.032, 6), '#ecd6ae', { position: end, shadeBottom: 0.94 });
  }

  // 4. Rolled craft paper tubes tied with terracotta twine.
  for (const [ox, oz, ry, tint] of [
    [0.64, 0.28, 0.42, '#f1e3c4'],
    [0.71, 0.34, 0.38, '#e3cfa9'],
  ] as const) {
    const p: Vec3 = [tx + ox, TABLE_TOP_Y + 0.044, tz + oz];
    model.add(new THREE.CylinderGeometry(0.044, 0.044, 0.46, 10), tint, {
      position: p,
      rotation: [0, ry, Math.PI / 2],
      shadeBottom: 0.88,
    });
    model.add(new THREE.TorusGeometry(0.046, 0.007, 5, 12), '#b86c51', {
      position: p,
      rotation: [0, ry + Math.PI / 2, 0],
      shadeBottom: 0.92,
    });
  }

  // 5. Handcrafted wooden desk lamp base (matches brass arm & glowing shade).
  const lampBase: Vec3 = [LAMP_SHADE_POS[0] - 0.14, TABLE_TOP_Y, LAMP_SHADE_POS[2] - 0.04];
  const baseProfile: [number, number][] = [
    [0.14, 0],
    [0.145, 0.025],
    [0.125, 0.05],
    [0.095, 0.075],
    [0.045, 0.095],
  ];
  model.add(createLathe(baseProfile, 14), '#734f37', { position: lampBase });
};

const addCozyChairAndSketch = (model: WorkshopModel): void => {
  const cp = (lx: number, ly: number, lz: number): Vec3 => rotateAroundY(CHAIR_POS, CHAIR_YAW, lx, ly, lz);

  // 4 tapered splayed wooden chair legs.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      model.beam(
        cp(sx * 0.37, 0, sz * 0.35),
        cp(sx * 0.33, 0.65, sz * 0.31),
        0.032,
        0.044,
        '#966343',
        8,
      );
    }
    // Side stretchers.
    model.beam(cp(sx * 0.355, 0.22, -0.335), cp(sx * 0.355, 0.22, 0.335), 0.021, 0.021, '#8a593b', 6);
  }
  // Cross-stretcher.
  model.beam(cp(-0.355, 0.22, 0), cp(0.355, 0.22, 0), 0.022, 0.022, '#8a593b', 6);

  // Rounded-edge beveled seat pan.
  model.add(createBoard(0.84, 0.078, 0.8, 0.026, 2), '#ab714d', {
    position: [CHAIR_POS[0], 0.66, CHAIR_POS[2]],
    rotation: [0, CHAIR_YAW, 0],
    shadeBottom: 0.85,
  });

  // Curved rear backrest stiles rising gracefully behind the seat.
  for (const sx of [-1, 1]) {
    model.add(
      createCord(
        [
          cp(sx * 0.34, 0.66, -0.33),
          cp(sx * 0.36, 1.05, -0.4),
          cp(sx * 0.38, 1.43, -0.46),
        ],
        0.036,
        10,
        8,
      ),
      '#9b6745',
    );
  }

  // Arched sculpted top crest rail + lower backrest rail.
  model.add(
    createCord(
      [
        cp(-0.39, 1.41, -0.46),
        cp(-0.18, 1.48, -0.48),
        cp(0.0, 1.5, -0.49),
        cp(0.18, 1.48, -0.48),
        cp(0.39, 1.41, -0.46),
      ],
      0.048,
      14,
      8,
    ),
    '#ac734f',
  );
  model.add(
    createCord(
      [cp(-0.35, 0.86, -0.36), cp(0.0, 0.86, -0.39), cp(0.35, 0.86, -0.36)],
      0.026,
      10,
      6,
    ),
    '#9a6544',
  );

  // 4 curved vertical backrest slats.
  for (const sx of [-0.22, -0.075, 0.075, 0.22]) {
    const curveZ = -0.035 * (1 - Math.abs(sx) * 2.5);
    model.add(
      createCord(
        [
          cp(sx, 0.86, -0.36 + curveZ),
          cp(sx, 1.15, -0.415 + curveZ),
          cp(sx, 1.45, -0.47 + curveZ),
        ],
        0.022,
        8,
        6,
      ),
      '#b57c57',
    );
  }

  // ── Remi's Tucked Sketchbook & Crooked-Arrow Boat Diagram Underneath the Chair ──
  // Placed cleanly between and slightly forward of the front chair legs (zero leg clipping!).
  const sketchOrigin: Vec3 = cp(-0.02, RUG_TOP_Y + 0.008, 0.39);
  const sketchYaw = CHAIR_YAW + 0.16;
  const skp = (lx: number, ly: number, lz: number): Vec3 => rotateAroundY(sketchOrigin, sketchYaw, lx, ly, lz);

  // Bottom stacked sketchbook cover/page.
  model.add(createBoard(0.48, 0.016, 0.44, 0.005), '#d4be98', {
    position: sketchOrigin,
    rotation: [0, sketchYaw - 0.08, 0],
    shadeBottom: 0.94,
  });
  // Top cream boat-folding instruction sheet slightly fanned out.
  model.add(createBoard(0.45, 0.012, 0.41, 0.004), '#fff3cf', {
    position: [sketchOrigin[0] + 0.02, sketchOrigin[1] + 0.012, sketchOrigin[2] + 0.015],
    rotation: [0, sketchYaw, 0],
    shadeBottom: 0.96,
  });
  // Gently curled dog-eared corner on the front edge.
  const curl = createSurface(
    [
      skp(0.11, 0.019, 0.2),
      skp(0.22, 0.019, 0.08),
      skp(0.23, 0.052, 0.2),
    ],
    [0, 1, 2],
  );
  model.add(curl, '#faebbf', { shadeBottom: 0.94 });

  // Remi's crooked boat-fold arrow & step sketches drawn on the top sheet.
  model.beam(skp(-0.14, 0.021, -0.07), skp(0.04, 0.021, -0.09), 0.01, 0.01, '#617a78', 4, 0.98);
  model.beam(skp(-0.14, 0.021, -0.07), skp(-0.05, 0.021, 0.06), 0.01, 0.01, '#617a78', 4, 0.98);
  model.beam(skp(0.04, 0.021, -0.09), skp(-0.05, 0.021, 0.06), 0.01, 0.01, '#617a78', 4, 0.98);
  // Crooked arrow pointing to step 2.
  model.beam(skp(0.02, 0.021, 0.03), skp(0.14, 0.021, 0.09), 0.01, 0.01, '#a95f4e', 4, 0.98);
  model.beam(skp(0.08, 0.021, 0.11), skp(0.14, 0.021, 0.09), 0.008, 0.008, '#a95f4e', 4, 0.98);
  model.beam(skp(0.11, 0.021, 0.02), skp(0.14, 0.021, 0.09), 0.008, 0.008, '#a95f4e', 4, 0.98);
};

const addWindowsillPetalsAndBotanicals = (model: WorkshopModel): void => {
  const y = WINDOW_SILL_Y;
  const z = BACK_WALL_Z + 0.44;

  // Handmade cream pressing paper holding dried cherry petals.
  model.add(createBoard(0.76, 0.01, 0.44, 0.003), '#f3e7cb', {
    position: [WINDOW_CENTER_X - 0.12, y + 0.005, z],
    rotation: [0, 0.07, 0],
    shadeBottom: 0.96,
  });

  // Sculpted dried cherry petals scattered cleanly across the sill & pressing paper.
  const petals: { x: number; z: number; ry: number; s: number; color: string }[] = [
    { x: -0.34, z: 0.06, ry: 0.4, s: 1.05, color: '#d896a3' },
    { x: -0.18, z: -0.06, ry: 1.35, s: 0.95, color: '#c98290' },
    { x: -0.02, z: 0.08, ry: 2.1, s: 1.12, color: '#e1aab2' },
    { x: 0.12, z: -0.04, ry: -0.65, s: 0.92, color: '#cf8c99' },
    { x: 0.28, z: 0.12, ry: 0.92, s: 0.88, color: '#d697a4' },
    { x: -0.44, z: -0.08, ry: -1.1, s: 0.84, color: '#c47e88' },
  ];
  for (const petal of petals) {
    model.add(new THREE.SphereGeometry(1, 8, 5), petal.color, {
      position: [WINDOW_CENTER_X + petal.x, y + 0.02, z + petal.z],
      rotation: [0.06, petal.ry, 0.08],
      scale: [0.095 * petal.s, 0.018, 0.155 * petal.s],
      shadeBottom: 0.92,
    });
  }

  // Cork lid + tiny dried blossom sprig inside the windowsill glass jar.
  const jarX = WINDOW_CENTER_X + 0.66;
  const jarZ = z - 0.04;
  model.add(new THREE.CylinderGeometry(0.068, 0.062, 0.055, 10), '#ba8d62', {
    position: [jarX, y + 0.315, jarZ],
  });
  model.beam([jarX - 0.02, y + 0.02, jarZ], [jarX + 0.02, y + 0.24, jarZ + 0.01], 0.01, 0.008, '#73553e', 5);
  model.add(new THREE.SphereGeometry(0.036, 7, 5), '#dfa0ab', {
    position: [jarX + 0.02, y + 0.21, jarZ + 0.015],
    scale: [1, 0.55, 0.9],
  });
  model.add(new THREE.SphereGeometry(0.03, 7, 5), '#e9b7be', {
    position: [jarX - 0.015, y + 0.15, jarZ - 0.01],
    scale: [1, 0.55, 0.9],
  });
};

const addWallShelfAndCraftDecor = (model: WorkshopModel): void => {
  // ── Floating Wooden Wall Shelf (back wall center between window and exit door) ──
  const shelfX = 0.42;
  const shelfY = 1.94;
  const shelfZ = BACK_WALL_Z + 0.2;
  const shelfW = 2.34;
  model.add(createBoard(shelfW, 0.075, 0.36, 0.014), '#9f724b', {
    position: [shelfX, shelfY, shelfZ],
  });
  for (const bx of [shelfX - 0.82, shelfX + 0.82]) {
    const corbel = createPolygonExtrude(
      [
        [0, 0],
        [0.26, 0],
        [0.26, -0.06],
        [0.1, -0.14],
        [0.05, -0.28],
        [0, -0.28],
      ],
      0.075,
      0.008,
    );
    corbel.rotateY(-Math.PI / 2);
    model.add(corbel, '#835b3d', { position: [bx, shelfY - 0.035, BACK_WALL_Z + 0.02] });
  }

  // Framed Sketch Canvas 1: stylized Repa red-panda portrait sketch.
  const f1: Vec3 = [shelfX - 0.72, shelfY + 0.31, shelfZ - 0.06];
  model.add(createBoard(0.46, 0.54, 0.036, 0.008), '#7a553c', { position: f1, rotation: [-0.14, 0.05, 0] });
  model.add(createBoard(0.36, 0.44, 0.016, 0.003), '#f6ecd3', {
    position: [f1[0], f1[1], f1[2] + 0.015],
    rotation: [-0.14, 0.05, 0],
    shadeBottom: 0.96,
  });
  // Stylized Repa silhouette & ears inside frame 1.
  model.add(new THREE.SphereGeometry(0.095, 10, 8), '#c76e43', {
    position: [f1[0], f1[1] - 0.02, f1[2] + 0.028],
    scale: [1.05, 0.88, 0.25],
    shadeBottom: 0.95,
  });
  for (const sx of [-1, 1]) {
    model.add(new THREE.ConeGeometry(0.042, 0.075, 6), '#f4e6ca', {
      position: [f1[0] + sx * 0.075, f1[1] + 0.06, f1[2] + 0.035],
      rotation: [0, 0, -sx * 0.42],
      scale: [1, 1, 0.3],
    });
  }
  model.add(new THREE.SphereGeometry(0.03, 7, 5), '#df9da7', {
    position: [f1[0] + 0.09, f1[1] - 0.12, f1[2] + 0.024],
    scale: [1.1, 0.7, 0.2],
  });

  // Framed Sketch Canvas 2: paper boat on gentle river waves.
  const f2: Vec3 = [shelfX - 0.18, shelfY + 0.24, shelfZ - 0.05];
  model.add(createBoard(0.42, 0.4, 0.034, 0.008), '#7f8c74', { position: f2, rotation: [-0.12, -0.06, 0] });
  model.add(createBoard(0.33, 0.31, 0.016, 0.003), '#f5ead1', {
    position: [f2[0], f2[1], f2[2] + 0.015],
    rotation: [-0.12, -0.06, 0],
    shadeBottom: 0.96,
  });
  model.add(createBoard(0.26, 0.05, 0.012, 0.003), '#7e9ba8', {
    position: [f2[0], f2[1] - 0.08, f2[2] + 0.026],
    rotation: [-0.12, -0.06, 0],
  });
  model.add(new THREE.ConeGeometry(0.065, 0.11, 4), '#d8a675', {
    position: [f2[0], f2[1] + 0.01, f2[2] + 0.028],
    rotation: [-0.12, -0.06, 0],
    scale: [1.2, 1, 0.25],
  });

  // Terracotta Pot + Multi-Jointed Bamboo Sprig on the right side of the shelf.
  const potPos: Vec3 = [shelfX + 0.86, shelfY + 0.038, shelfZ + 0.01];
  const potProfile: [number, number][] = [
    [0.095, 0],
    [0.115, 0.16],
    [0.132, 0.18],
    [0.132, 0.22],
    [0.105, 0.22],
  ];
  model.add(createLathe(potProfile, 12), '#c17253', { position: potPos });
  model.add(new THREE.CylinderGeometry(0.105, 0.105, 0.02, 10), '#564133', {
    position: [potPos[0], potPos[1] + 0.19, potPos[2]],
  });
  // Two slender jointed green bamboo culms.
  const stalks: { end: Vec3; nodeY: number }[] = [
    { end: [potPos[0] - 0.05, potPos[1] + 0.62, potPos[2] + 0.04], nodeY: 0.36 },
    { end: [potPos[0] + 0.06, potPos[1] + 0.54, potPos[2] + 0.02], nodeY: 0.33 },
  ];
  for (const stalk of stalks) {
    model.beam([potPos[0], potPos[1] + 0.18, potPos[2]], stalk.end, 0.016, 0.012, '#6d9454', 6);
    model.add(new THREE.TorusGeometry(0.016, 0.005, 4, 8), '#8fb170', {
      position: [
        (potPos[0] + stalk.end[0]) * 0.5,
        potPos[1] + stalk.nodeY,
        (potPos[2] + stalk.end[2]) * 0.5,
      ],
      rotation: [Math.PI / 2, 0, 0],
    });
  }
  // Graceful clusters of pointed bamboo leaves.
  const leaves: { pos: Vec3; rot: Vec3; tint: string }[] = [
    { pos: [-0.11, 0.58, 0.08], rot: [0.3, 0.4, 0.75], tint: '#6e9756' },
    { pos: [-0.01, 0.64, 0.09], rot: [0.25, -0.3, -0.55], tint: '#80a863' },
    { pos: [0.12, 0.52, 0.08], rot: [0.35, -0.5, -0.82], tint: '#699252' },
    { pos: [0.02, 0.48, 0.11], rot: [0.55, 0.2, 0.4], tint: '#79a25e' },
    { pos: [-0.08, 0.44, 0.09], rot: [0.4, 0.6, 0.95], tint: '#628b4c' },
    { pos: [0.1, 0.42, 0.07], rot: [0.3, -0.7, -0.95], tint: '#7ca561' },
  ];
  for (const leaf of leaves) {
    model.add(new THREE.SphereGeometry(1, 6, 4), leaf.tint, {
      position: [potPos[0] + leaf.pos[0], potPos[1] + leaf.pos[1], potPos[2] + leaf.pos[2]],
      rotation: leaf.rot,
      scale: [0.036, 0.009, 0.125],
      shadeBottom: 0.9,
    });
  }

  // ── Hanging Peg Rail & Craft Tools (below floating shelf, flush to back wall) ──
  const railY = 1.34;
  model.add(createBoard(1.72, 0.095, 0.046, 0.01), '#8c6241', {
    position: [shelfX, railY, BACK_WALL_Z + 0.04],
  });
  for (const px of [-0.62, -0.2, 0.22, 0.63]) {
    model.add(new THREE.CylinderGeometry(0.016, 0.022, 0.09, 8), '#a67951', {
      position: [shelfX + px, railY, BACK_WALL_Z + 0.09],
      rotation: [Math.PI / 2, 0, 0],
    });
  }
  // Coiled twine loop hanging from peg 1.
  model.add(new THREE.TorusGeometry(0.11, 0.018, 6, 14), '#cfb486', {
    position: [shelfX - 0.62, railY - 0.11, BACK_WALL_Z + 0.1],
    scale: [0.85, 1.15, 0.8],
  });
  // Wooden craft T-square hanging from peg 2.
  model.add(createBoard(0.065, 0.46, 0.018, 0.004), '#c79b6a', {
    position: [shelfX - 0.2, railY - 0.2, BACK_WALL_Z + 0.095],
  });
  model.add(createBoard(0.24, 0.055, 0.022, 0.004), '#a57950', {
    position: [shelfX - 0.2, railY - 0.01, BACK_WALL_Z + 0.095],
  });

  // ── Back-Left Corner Woven Willow Basket (nested cleanly in unreachable dead corner) ──
  const basketPos: Vec3 = [-ROOM_HALF_W + 0.46, 0, BACK_WALL_Z + 0.46];
  const basketProfile: [number, number][] = [
    [0.2, 0],
    [0.25, 0.14],
    [0.27, 0.34],
    [0.285, 0.42],
    [0.245, 0.43],
    [0.23, 0.34],
  ];
  model.add(createLathe(basketProfile, 14), '#b6895a', { position: basketPos });
  for (const h of [0.14, 0.27, 0.4]) {
    model.add(new THREE.TorusGeometry(0.265, 0.015, 5, 14), '#976c44', {
      position: [basketPos[0], h, basketPos[2]],
      rotation: [Math.PI / 2, 0, 0],
    });
  }
  // Rolled paper scrolls & dried reeds peeking from the corner basket.
  model.beam(
    [basketPos[0] - 0.04, 0.22, basketPos[2] - 0.04],
    [basketPos[0] - 0.11, 0.86, basketPos[2] + 0.06],
    0.042,
    0.042,
    '#efe0bf',
    8,
  );
  model.beam(
    [basketPos[0] + 0.06, 0.22, basketPos[2] - 0.02],
    [basketPos[0] + 0.14, 0.78, basketPos[2] + 0.08],
    0.036,
    0.036,
    '#e2cda6',
    8,
  );
  model.beam(
    [basketPos[0], 0.25, basketPos[2] + 0.04],
    [basketPos[0] + 0.05, 0.94, basketPos[2] - 0.08],
    0.012,
    0.008,
    '#8b6d4c',
    5,
  );

  // ── Right Cutaway Wall Dried-Cherry Hoop Wreath ──
  const wreathPos: Vec3 = [ROOM_HALF_W - 0.09, 1.66, -2.18];
  model.add(new THREE.TorusGeometry(0.28, 0.028, 6, 18), '#8b6343', {
    position: wreathPos,
    rotation: [0, Math.PI / 2, 0],
  });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const wy = wreathPos[1] + Math.sin(a) * 0.28;
    const wz = wreathPos[2] + Math.cos(a) * 0.28;
    model.add(new THREE.SphereGeometry(0.046, 6, 5), i % 3 === 0 ? '#d995a1' : '#7b9564', {
      position: [wreathPos[0] - 0.02, wy, wz],
      scale: [0.45, 0.85, 1.1],
      rotation: [a, 0, 0],
    });
  }
};

/**
 * Handcrafted matte/satin wood & paper furniture + storytelling craft props.
 */
export const buildWorkshopFurniture = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();
  addCraftTable(model);
  addCozyChairAndSketch(model);
  addWindowsillPetalsAndBotanicals(model);
  addWallShelfAndCraftDecor(model);
  return model.finish();
};

/**
 * Glazed ceramics, warm brass hardware, and wrought-iron hinges/fixtures
 * sharing a single subtle specular material.
 */
export const buildWorkshopAccents = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();

  // ── Exit Door Hardware: Wrought-Iron Strap Hinges, Brass Knob & Hanging Bell ──
  const leafFaceZ = BACK_WALL_Z + 0.115;
  for (const hy of [0.36, 2.18]) {
    model.add(createBoard(0.44, 0.084, 0.024, 0.005), '#3c3530', {
      position: [DOOR_X - 0.44, hy, leafFaceZ],
    });
    model.add(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 8), '#352f2a', {
      position: [DOOR_X - 0.64, hy, leafFaceZ + 0.01],
    });
    for (const bx of [-0.52, -0.34]) {
      model.add(new THREE.SphereGeometry(0.015, 6, 5), '#554d47', {
        position: [DOOR_X + bx, hy, leafFaceZ + 0.015],
      });
    }
  }
  // Warm brass knob + escutcheon plate.
  model.add(createBoard(0.09, 0.24, 0.018, 0.005), '#c49d56', {
    position: [DOOR_X + 0.46, 1.14, leafFaceZ],
  });
  model.add(new THREE.CylinderGeometry(0.02, 0.026, 0.06, 8), '#c9a45c', {
    position: [DOOR_X + 0.46, 1.14, leafFaceZ + 0.035],
    rotation: [Math.PI / 2, 0, 0],
  });
  model.add(new THREE.SphereGeometry(0.062, 10, 8), '#e2be72', {
    position: [DOOR_X + 0.46, 1.14, leafFaceZ + 0.08],
  });
  // Hanging brass bell above the wooden door charm.
  model.add(new THREE.TorusGeometry(0.024, 0.007, 5, 10), '#d3ae61', {
    position: [DOOR_X, 1.97, leafFaceZ + 0.04],
  });
  const bellProfile: [number, number][] = [
    [0.056, 0],
    [0.046, 0.03],
    [0.036, 0.08],
    [0.018, 0.105],
  ];
  model.add(createLathe(bellProfile, 12), '#dfc074', {
    position: [DOOR_X, 1.84, leafFaceZ + 0.045],
  });

  // ── Window Brass Curtain Rod & Round Finials ──
  const rodY = WINDOW_CENTER_Y + WINDOW_OPENING_H * 0.5 + 0.22;
  const rodZ = BACK_WALL_Z + 0.16;
  const rodLen = WINDOW_OPENING_W + 0.72;
  model.add(new THREE.CylinderGeometry(0.022, 0.022, rodLen, 10), '#b99352', {
    position: [WINDOW_CENTER_X, rodY, rodZ],
    rotation: [0, 0, Math.PI / 2],
  });
  for (const sx of [-1, 1]) {
    model.add(new THREE.SphereGeometry(0.052, 9, 7), '#d7b269', {
      position: [WINDOW_CENTER_X + sx * (rodLen * 0.5 + 0.03), rodY, rodZ],
    });
    model.beam(
      [WINDOW_CENTER_X + sx * (WINDOW_OPENING_W * 0.5 + 0.16), rodY, BACK_WALL_Z + 0.02],
      [WINDOW_CENTER_X + sx * (WINDOW_OPENING_W * 0.5 + 0.16), rodY, rodZ],
      0.016,
      0.016,
      '#9c7940',
      6,
    );
  }

  // ── Craft Table Brass Drawer Knob, Desk Lamp Arm & Glazed Ceramic Inkwell ──
  const [tx, , tz] = TABLE_POS;
  model.add(new THREE.SphereGeometry(0.032, 8, 6), '#d9b56c', {
    position: [tx + 0.06, TABLE_TOP_Y - 0.16, tz + (WORKSHOP_PROPS.boat.depth - 0.07) * 0.5 - 0.06],
  });

  // Curved brass goose-neck arm connecting wooden base to glowing lamp shade.
  const lampBase: Vec3 = [LAMP_SHADE_POS[0] - 0.14, TABLE_TOP_Y + 0.08, LAMP_SHADE_POS[2] - 0.04];
  model.add(
    createCord(
      [
        lampBase,
        [lampBase[0] - 0.02, TABLE_TOP_Y + 0.44, lampBase[2] - 0.02],
        [LAMP_SHADE_POS[0] - 0.03, LAMP_SHADE_POS[1] + 0.24, LAMP_SHADE_POS[2] - 0.02],
        [LAMP_SHADE_POS[0], LAMP_SHADE_POS[1] + 0.15, LAMP_SHADE_POS[2]],
      ],
      0.017,
      14,
      8,
    ),
    '#c7a059',
  );
  model.add(new THREE.CylinderGeometry(0.046, 0.064, 0.052, 12), '#b88f4c', {
    position: [LAMP_SHADE_POS[0], LAMP_SHADE_POS[1] + 0.14, LAMP_SHADE_POS[2]],
  });

  // Glazed dark-teal ceramic inkwell + resting dip pen.
  const inkPos: Vec3 = [tx + 0.34, TABLE_TOP_Y, tz - 0.36];
  const inkProfile: [number, number][] = [
    [0.058, 0],
    [0.072, 0.04],
    [0.068, 0.095],
    [0.036, 0.125],
    [0.042, 0.15],
    [0.028, 0.155],
  ];
  model.add(createLathe(inkProfile, 12), '#466c74', { position: inkPos });
  model.beam(
    [inkPos[0] + 0.09, TABLE_TOP_Y + 0.012, inkPos[2] + 0.08],
    [inkPos[0] + 0.24, TABLE_TOP_Y + 0.02, inkPos[2] - 0.09],
    0.008,
    0.011,
    '#5e4332',
    6,
  );

  // ── Windowsill Tiny Ceramic Teacup & Saucer ──
  const cupPos: Vec3 = [WINDOW_CENTER_X - 0.78, WINDOW_SILL_Y, BACK_WALL_Z + 0.46];
  const saucerProfile: [number, number][] = [
    [0.06, 0],
    [0.115, 0.016],
    [0.122, 0.026],
    [0.09, 0.018],
  ];
  model.add(createLathe(saucerProfile, 14), '#d8dfd2', { position: cupPos });
  const teacupProfile: [number, number][] = [
    [0.048, 0.018],
    [0.072, 0.062],
    [0.08, 0.118],
    [0.068, 0.122],
    [0.06, 0.06],
  ];
  model.add(createLathe(teacupProfile, 14), '#e5ebe0', { position: cupPos });
  // Warm amber tea inside the teacup.
  model.add(new THREE.CylinderGeometry(0.065, 0.06, 0.01, 12), '#b8763e', {
    position: [cupPos[0], cupPos[1] + 0.098, cupPos[2]],
  });
  // Curved teacup handle.
  model.add(new THREE.TorusGeometry(0.032, 0.009, 6, 10, Math.PI * 1.2), '#dce3d6', {
    position: [cupPos[0] + 0.075, cupPos[1] + 0.072, cupPos[2]],
    rotation: [0, 0, -Math.PI * 0.6],
  });

  // ── Floating Wall Shelf Glazed Ceramic Craft Jars ──
  const shelfY = 1.978;
  const shelfZ = BACK_WALL_Z + 0.2;
  const jar1Profile: [number, number][] = [
    [0.072, 0],
    [0.105, 0.09],
    [0.096, 0.21],
    [0.056, 0.26],
    [0.068, 0.295],
  ];
  model.add(createLathe(jar1Profile, 12), '#88a18e', { position: [0.74, shelfY, shelfZ] });

  const jar2Profile: [number, number][] = [
    [0.078, 0],
    [0.098, 0.07],
    [0.094, 0.16],
    [0.074, 0.19],
    [0.082, 0.21],
  ];
  model.add(createLathe(jar2Profile, 12), '#e3d7be', { position: [1.0, shelfY, shelfZ + 0.02] });

  return model.finish();
};

/**
 * Translucent glass & damp water-ring sheen: window panes, windowsill glass jar,
 * and the small water mark beside the wet paper boat on the craft table.
 */
export const buildWorkshopGlass = (): THREE.BufferGeometry => {
  const model = new WorkshopModel();

  // Subtle reflective glass pane inside the recessed window sash.
  model.box(
    [WINDOW_OPENING_W - 0.06, WINDOW_OPENING_H - 0.06, 0.016],
    '#d9efe8',
    [WINDOW_CENTER_X, WINDOW_CENTER_Y, BACK_WALL_Z - 0.13],
    undefined,
    0,
    0.94,
  );

  // Small translucent glass jar on the windowsill (holds dried blossom sprig).
  const jarPos: Vec3 = [WINDOW_CENTER_X + 0.66, WINDOW_SILL_Y, BACK_WALL_Z + 0.4];
  const glassJarProfile: [number, number][] = [
    [0.088, 0.004],
    [0.095, 0.04],
    [0.095, 0.22],
    [0.066, 0.27],
    [0.074, 0.295],
  ];
  model.add(createLathe(glassJarProfile, 14), '#cfe7e0', { position: jarPos, shadeBottom: 0.92 });

  // Small glistening water-ring puddle on the craft table under the damp paper boat tip.
  model.add(new THREE.CylinderGeometry(0.18, 0.19, 0.005, 16), '#a8c6c9', {
    position: [TABLE_POS[0] + 0.42, TABLE_TOP_Y + 0.004, TABLE_POS[2] + 0.2],
    scale: [1.2, 1, 0.85],
    shadeBottom: 0.98,
  });

  return model.finish();
};

/**
 * Handcrafted tapered lantern shade for the warm amber desk lamp.
 */
export const buildWorkshopLampShade = (): THREE.BufferGeometry => {
  const shadeProfile: [number, number][] = [
    [0.195, -0.14],
    [0.18, -0.04],
    [0.135, 0.08],
    [0.078, 0.145],
  ];
  const geometry = createLathe(shadeProfile, 16);
  geometry.translate(LAMP_SHADE_POS[0], LAMP_SHADE_POS[1], LAMP_SHADE_POS[2]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
};
