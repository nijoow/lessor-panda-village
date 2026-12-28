import { useRef, useMemo, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { VILLAGE } from "@/constants/world/village";
import { GRAPHICS_PRESETS } from "@/constants/rendering";
import { villageGust } from "@/domain/windChime";
import { frameLerp } from "@/utils/math";

// ─────────────────────────────────────────────
// 유틸리티 및 상수
// ─────────────────────────────────────────────
const getRandomPos = (spread: number) => (Math.random() - 0.5) * spread;

const PETAL_COUNT = 240;
const PETAL_SPREAD = 28;
const TREE_CENTER = VILLAGE.landmarkTrees?.[0] ?? { x: 0, z: 0 };
const CONCENTRATION_RADIUS = 7;
const PETAL_COLORS = [
  new THREE.Color("#ffb3c6"),
  new THREE.Color("#ffd6e7"),
  new THREE.Color("#ffcba4"),
  new THREE.Color("#fff0b3"),
  new THREE.Color("#e8b4f8"),
];

interface PetalData {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  phase: number;
  rotationSpeed: number;
  rotation: number;
  colorIndex: number;
}

interface FireflyData {
  position: THREE.Vector3;
  phase: number;
  speed: number;
  radius: number;
}

interface ParticleInitData {
  particles: PetalData[];
  randomOffsets: Float32Array;
}

const generateInitialPetalData = (): ParticleInitData => {
  const particles: PetalData[] = [];
  const randomOffsets = new Float32Array(PETAL_COUNT);

  for (let i = 0; i < PETAL_COUNT; i++) {
    const isConcentrated = Math.random() < 0.75;
    let x, z;

    if (isConcentrated) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * CONCENTRATION_RADIUS;
      x = TREE_CENTER.x + Math.cos(angle) * r;
      z = TREE_CENTER.z + Math.sin(angle) * r;
    } else {
      x = getRandomPos(PETAL_SPREAD);
      z = getRandomPos(PETAL_SPREAD);
    }

    particles.push({
      position: new THREE.Vector3(x, Math.random() * 8 + 1, z),
      velocity: new THREE.Vector3(
        getRandomPos(0.03),
        -(Math.random() * 0.012 + 0.006),
        getRandomPos(0.03),
      ),
      phase: Math.random() * Math.PI * 2,
      rotationSpeed: getRandomPos(0.08),
      rotation: Math.random() * Math.PI * 2,
      colorIndex: Math.floor(Math.random() * PETAL_COLORS.length),
    });
    randomOffsets[i] = Math.random();
  }
  return { particles, randomOffsets };
};

// ─────────────────────────────────────────────
// 하트 모양 꽃잎 지형 생성 함수
// ─────────────────────────────────────────────
const createHeartShape = () => {
  const shape = new THREE.Shape();
  const x = 0,
    y = 0;
  shape.moveTo(x, y + 0.3);
  shape.bezierCurveTo(x, y + 0.3, x - 0.3, y + 0.5, x - 0.5, y);
  shape.bezierCurveTo(x - 0.5, y - 0.5, x, y - 0.7, x, y - 0.7);
  shape.bezierCurveTo(x, y - 0.7, x + 0.5, y - 0.5, x + 0.5, y);
  shape.bezierCurveTo(x + 0.5, y + 0.5, x, y + 0.3, x, y + 0.3);
  return shape;
};

// ─────────────────────────────────────────────
// 꽃잎 파티클 (낮)
// ─────────────────────────────────────────────
interface ParticleProps {
  isNight: boolean;
}

export const PetalParticles = ({ isNight }: ParticleProps) => {
  const quality = useGraphicsStore((state) => state.quality);
  const count = Math.ceil(
    PETAL_COUNT * GRAPHICS_PRESETS[quality].particleRatio,
  );
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null!);

  const [{ particles }] = useState(() => generateInitialPetalData());
  const heartShape = useMemo(() => createHeartShape(), []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  // 꽃잎 색상은 변하지 않으므로 mount 시 1회만 설정
  useEffect(() => {
    if (!meshRef.current) return;
    particles.forEach((p, i) => {
      meshRef.current.setColorAt(i, PETAL_COLORS[p.colorIndex]);
    });
    if (meshRef.current.instanceColor)
      meshRef.current.instanceColor.needsUpdate = true;
  }, [particles]);

  useFrame((state, delta) => {
    if (!meshRef.current || !materialRef.current) return;
    const t = state.clock.elapsedTime;
    const speed = Math.min(delta, 0.1) * 60;

    // isNight 상태에 따라 불투명도 부드럽게 전환 (프레임레이트 보정)
    const targetOpacity = isNight ? 0 : 0.85;
    materialRef.current.opacity = THREE.MathUtils.lerp(
      materialRef.current.opacity,
      targetOpacity,
      frameLerp(0.02, Math.min(delta, 0.1)),
    );

    // 완전히 투명해지면 그리기/업데이트 모두 중단
    if (materialRef.current.opacity < 0.01) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    meshRef.current.count = count;

    const breeze = villageGust(t) * 0.023;
    particles.forEach((p, i) => {
      if (i >= count) return;
      // 펄럭이는 움직임 추가 (Fluttering)
      const flutter = Math.sin(t * 2 + p.phase) * 0.015;
      p.position.x += (p.velocity.x + flutter + breeze) * speed;
      p.position.y += p.velocity.y * speed;
      p.position.z +=
        (p.velocity.z + Math.cos(t * 1.5 + p.phase) * 0.015) * speed;

      // 회전 속도에 펄럭임 반영
      p.rotation += (p.rotationSpeed + Math.sin(t * 3) * 0.01) * speed;

      if (p.position.y < -0.5) {
        const isConcentrated = Math.random() < 0.75;
        if (isConcentrated) {
          const angle = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * CONCENTRATION_RADIUS;
          p.position.x = TREE_CENTER.x + Math.cos(angle) * r;
          p.position.z = TREE_CENTER.z + Math.sin(angle) * r;
        } else {
          p.position.x = getRandomPos(PETAL_SPREAD);
          p.position.z = getRandomPos(PETAL_SPREAD);
        }
        p.position.y = 8 + Math.random() * 4;
      }

      dummy.position.copy(p.position);
      // 입체적인 회전
      dummy.rotation.set(
        p.rotation + Math.sin(t + p.phase) * 0.5,
        p.rotation * 0.7,
        p.rotation * 0.5 + Math.cos(t * 0.8) * 0.3,
      );
      dummy.scale.setScalar(0.08 + Math.sin(t * 0.5 + p.phase) * 0.02);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, PETAL_COUNT]}>
      <shapeGeometry args={[heartShape]} />
      <meshStandardMaterial
        ref={materialRef}
        side={THREE.DoubleSide}
        transparent
        opacity={0.85}
        roughness={0.4}
      />
    </instancedMesh>
  );
};

// ─────────────────────────────────────────────
// 반딧불이 파티클 (밤)
// ─────────────────────────────────────────────
const FIREFLY_COUNT = 30;

const generateFireflyDataSync = (): FireflyData[] => {
  const temp: FireflyData[] = [];
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    temp.push({
      position: new THREE.Vector3(
        getRandomPos(24),
        Math.random() * 5 + 0.5,
        getRandomPos(24),
      ),
      phase: Math.random() * Math.PI * 2,
      speed: 0.3 + Math.random() * 0.4,
      radius: 0.1 + Math.random() * 0.8,
    });
  }
  return temp;
};

export const FireflyParticles = ({ isNight }: ParticleProps) => {
  const quality = useGraphicsStore((state) => state.quality);
  const count = Math.ceil(
    FIREFLY_COUNT * GRAPHICS_PRESETS[quality].particleRatio,
  );
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null!);
  const [fireflies] = useState(() => generateFireflyDataSync());

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    if (!meshRef.current || !materialRef.current) return;
    const t = state.clock.elapsedTime;

    // isNight 상태에 따라 밤에만 은은하게 나타남 (프레임레이트 보정)
    const targetOpacity = isNight ? 0.9 : 0;
    materialRef.current.opacity = THREE.MathUtils.lerp(
      materialRef.current.opacity,
      targetOpacity,
      frameLerp(0.02, Math.min(delta, 0.1)),
    );
    materialRef.current.emissiveIntensity = materialRef.current.opacity * 2.5;

    // 완전히 투명해지면 그리기/업데이트 모두 중단
    if (materialRef.current.opacity < 0.01) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    meshRef.current.count = count;

    fireflies.forEach((f, i) => {
      if (i >= count) return;
      const x = f.position.x + Math.sin(t * f.speed + f.phase) * f.radius;
      const y = f.position.y + Math.sin(t * f.speed * 1.3 + f.phase) * 0.4;
      const z = f.position.z + Math.cos(t * f.speed + f.phase) * f.radius;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(0.02 + Math.abs(Math.sin(t * 3 + f.phase)) * 0.04);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);

      const br = 0.5 + Math.abs(Math.sin(t * 3 + f.phase)) * 0.5;
      // 완전한 진한 노랑/주황 계열로 색상 반경 좁힘 (0.08-0.12 HSL)
      color.setHSL(0.09 + Math.sin(f.phase) * 0.01, 1.0, br * 0.7);
      meshRef.current.setColorAt(i, color);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor)
      meshRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, FIREFLY_COUNT]}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshStandardMaterial
        ref={materialRef}
        emissive="#ffa500"
        emissiveIntensity={2.5}
        transparent
        opacity={0.9}
        roughness={0}
      />
    </instancedMesh>
  );
};

// ─────────────────────────────────────────────
// 나비 파티클 (낮)
//
// NPC를 걷어낸 뒤 혼자 접속했을 때도 월드에 움직이는 것이 남아 있도록
// 하는 앰비언트 생물입니다. AI 없이 앵커 주위를 도는 궤도만 그리므로
// 길찾기 비용이 들지 않습니다.
// ─────────────────────────────────────────────
const BUTTERFLY_COUNT = 20;

// 존별로 흩어 두어 어느 구역에 있어도 한두 마리가 보인다
const BUTTERFLY_ANCHORS = [
  TREE_CENTER, // 마을 고목
  { x: 6, z: 8 }, // 마을 광장
  { x: 2, z: 28 }, // 남쪽 들판
  { x: 33, z: 31 }, // 대숲 공터
  { x: -30, z: 29 }, // 강가
];

const BUTTERFLY_COLORS = [
  new THREE.Color("#fff1a8"),
  new THREE.Color("#ffd0e0"),
  new THREE.Color("#cfe8ff"),
  new THREE.Color("#ffdaa8"),
];

interface ButterflyData {
  anchorX: number;
  anchorZ: number;
  angle: number;
  angularSpeed: number;
  radius: number;
  baseY: number;
  bobPhase: number;
  flapSpeed: number;
  colorIndex: number;
}

const generateButterflyData = (): ButterflyData[] => {
  const butterflies: ButterflyData[] = [];
  for (let i = 0; i < BUTTERFLY_COUNT; i++) {
    const anchor = BUTTERFLY_ANCHORS[i % BUTTERFLY_ANCHORS.length];
    butterflies.push({
      anchorX: anchor.x + getRandomPos(4),
      anchorZ: anchor.z + getRandomPos(4),
      angle: Math.random() * Math.PI * 2,
      // 방향이 섞이도록 절반은 반대로 돈다
      angularSpeed: (0.25 + Math.random() * 0.35) * (i % 2 === 0 ? 1 : -1),
      radius: 1.2 + Math.random() * 2.4,
      baseY: 0.8 + Math.random() * 1.4,
      bobPhase: Math.random() * Math.PI * 2,
      flapSpeed: 9 + Math.random() * 5,
      colorIndex: Math.floor(Math.random() * BUTTERFLY_COLORS.length),
    });
  }
  return butterflies;
};

export const ButterflyParticles = ({ isNight }: ParticleProps) => {
  const quality = useGraphicsStore((state) => state.quality);
  const count = Math.ceil(
    BUTTERFLY_COUNT * GRAPHICS_PRESETS[quality].particleRatio,
  );
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null!);
  const [butterflies] = useState(() => generateButterflyData());

  const dummy = useMemo(() => new THREE.Object3D(), []);

  // 색은 변하지 않으므로 mount 시 1회만 설정
  useEffect(() => {
    if (!meshRef.current) return;
    butterflies.forEach((b, i) => {
      meshRef.current.setColorAt(i, BUTTERFLY_COLORS[b.colorIndex]);
    });
    if (meshRef.current.instanceColor)
      meshRef.current.instanceColor.needsUpdate = true;
  }, [butterflies]);

  useFrame((state, delta) => {
    if (!meshRef.current || !materialRef.current) return;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.1);

    // 밤에는 반딧불이에게 자리를 내준다
    const targetOpacity = isNight ? 0 : 0.95;
    materialRef.current.opacity = THREE.MathUtils.lerp(
      materialRef.current.opacity,
      targetOpacity,
      frameLerp(0.02, dt),
    );

    if (materialRef.current.opacity < 0.01) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    meshRef.current.count = count;

    butterflies.forEach((b, i) => {
      if (i >= count) return;
      b.angle += b.angularSpeed * dt;

      dummy.position.set(
        b.anchorX + Math.cos(b.angle) * b.radius,
        b.baseY + Math.sin(t * 1.6 + b.bobPhase) * 0.35,
        b.anchorZ + Math.sin(b.angle) * b.radius,
      );
      // 진행 방향을 보게 하고, 진행축 회전으로 날갯짓을 흉내낸다
      dummy.rotation.set(0, -b.angle, Math.sin(t * b.flapSpeed) * 1.0);
      dummy.scale.setScalar(0.17);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, BUTTERFLY_COUNT]}>
      <planeGeometry args={[1, 0.62]} />
      <meshStandardMaterial
        ref={materialRef}
        side={THREE.DoubleSide}
        transparent
        opacity={0.95}
        roughness={0.6}
      />
    </instancedMesh>
  );
};
