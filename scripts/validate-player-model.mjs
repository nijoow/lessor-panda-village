/**
 * 플레이어 리그/가중치/텍스처/애니메이션의 핵심 불변조건을 검사합니다.
 * 사용법: pnpm player:validate
 */
import {
  readGlb as parseGlb,
  accessorInfo,
  readComponent,
} from "./lib/glb.mjs";
import { validatePlayerLod } from "./lib/player-lod.mjs";
import { manifest, sourcePath, assetPath } from "./lib/assets.mjs";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import visitor from "../src/constants/visitorLods.json" with { type: "json" };
import transfers from "../src/constants/playerTransferFiles.json" with { type: "json" };

const SOURCE_BASE = sourcePath(manifest.player.sources.base);


const fail = (message) => {
  throw new Error(`플레이어 모델 검증 실패: ${message}`);
};

const source = parseGlb(SOURCE_BASE);
const sourceNodes = source.json.nodes ?? [];
const sourceNodeNames = new Set(
  sourceNodes.map((node) => node.name).filter(Boolean),
);
const requiredBones = [
  "Hips",
  "Spine",
  "Spine01",
  "Spine02",
  "neck",
  "Head",
  "LeftShoulder",
  "RightShoulder",
  "LeftArm",
  "RightArm",
  "Tail1",
  "Tail2",
  "Tail3",
  "Tail4",
];
for (const bone of requiredBones) {
  if (!sourceNodeNames.has(bone)) fail(`소스 리그에 ${bone} 본이 없음`);
}

if ((source.json.skins?.length ?? 0) !== 1)
  fail("소스 스킨은 정확히 1개여야 함");
const skin = source.json.skins[0];
if (skin.joints.length !== 28)
  fail(`예상 본 28개, 실제 ${skin.joints.length}개`);

const meshNode = sourceNodes.find(
  (node) => node.mesh !== undefined && node.skin !== undefined,
);
if (!meshNode) fail("소스에 스킨 메시 노드가 없음");
const primitive = source.json.meshes[meshNode.mesh].primitives[0];
for (const attribute of ["POSITION", "JOINTS_0", "WEIGHTS_0", "TEXCOORD_0"]) {
  if (primitive.attributes[attribute] === undefined)
    fail(`${attribute} 속성이 없음`);
}

const positionsInfo = accessorInfo(source, primitive.attributes.POSITION);
const jointsInfo = accessorInfo(source, primitive.attributes.JOINTS_0);
const weightsInfo = accessorInfo(source, primitive.attributes.WEIGHTS_0);
if (
  positionsInfo.accessor.componentType !== 5122 ||
  !positionsInfo.accessor.normalized
) {
  fail("소스 POSITION은 정규화 int16이어야 함");
}
if (jointsInfo.accessor.componentType !== 5121)
  fail("소스 JOINTS_0은 uint8이어야 함");
if (
  weightsInfo.accessor.componentType !== 5123 ||
  !weightsInfo.accessor.normalized
) {
  fail("소스 WEIGHTS_0은 정규화 uint16이어야 함");
}

const jointNames = skin.joints.map((nodeIndex) => sourceNodes[nodeIndex].name);
const tailRootIndex = jointNames.indexOf("Tail1");
const tailJointIndices = new Set(
  jointNames
    .map((name, index) => (name.startsWith("Tail") ? index : -1))
    .filter((index) => index >= 0),
);
let tailVertices = 0;
for (let vertex = 0; vertex < jointsInfo.accessor.count; vertex++) {
  const vertexJoints = [];
  const vertexWeights = [];
  let sum = 0;
  for (let influence = 0; influence < 4; influence++) {
    vertexJoints.push(readComponent(jointsInfo, vertex, influence));
    const weight = readComponent(weightsInfo, vertex, influence);
    vertexWeights.push(weight);
    sum += weight;
  }
  if (sum !== 65535) fail(`정규화되지 않은 가중치: vertex ${vertex}`);
  const hasTailInfluence = vertexJoints.some(
    (joint, influence) =>
      vertexWeights[influence] > 0 && tailJointIndices.has(joint),
  );
  if (!hasTailInfluence) continue;
  tailVertices++;
  if (vertexJoints[0] !== tailRootIndex || vertexWeights[0] !== 65535) {
    fail(`꼬리 강체 가중치 위반: vertex ${vertex}`);
  }
  for (let influence = 1; influence < 4; influence++) {
    if (vertexWeights[influence] !== 0)
      fail(`꼬리에 혼합 가중치가 남음: vertex ${vertex}`);
  }
}
if (tailVertices < 10000)
  fail(`꼬리 정점 범위가 비정상적으로 작음: ${tailVertices}`);

const image = source.json.images?.[0];
if (!image || image.mimeType !== "image/webp")
  fail("소스 베이스컬러가 WebP가 아님");
const imageView = source.json.bufferViews[image.bufferView];
if (imageView.byteLength < 300_000)
  fail("소스 텍스처가 과압축되었을 가능성이 큼");

// Public files must be the active, self-contained visitor and resident rigs.
const expected = new Set(transfers);
const lodPaths = new Map();
for (const [level, url] of Object.entries(visitor)) {
  const [pathname, version] = url.split("?v=");
  const file = pathname.replace(/^\/models\/player\//, "");
  const model = parseGlb(assetPath(pathname));
  const sha = createHash("sha256").update(model.glb).digest("hex");
  if (version !== sha.slice(0, 12)) fail(file + " 해시 불일치");
  lodPaths.set(level, model);
  expected.add(file);
}
const near = lodPaths.get("near").json;
const motion = parseGlb(sourcePath(manifest.player.sources.motion)).json;
const clips = (model) => model.animations.map(clip => clip.name).sort();
if (near.animations.length !== 9 || clips(near).join() !== clips(motion).join())
  fail("방문자 동작과 제작 리그가 다름");
for (const level of ["medium", "far"])
  validatePlayerLod(near, lodPaths.get(level), "ClassicVisitorBody");

const folder = assetPath("/models/player");
const files = readdirSync(folder, { recursive: true }).filter(f => f.endsWith(".glb"));
if (files.length !== expected.size || files.some(f => !expected.has(f.replaceAll("\\", "/"))))
  fail("공개 모델과 로딩 목록이 다름");
for (const file of expected) {
  const { json } = parseGlb(assetPath("/models/player/" + file));
  const resources = [...(json.buffers ?? []), ...(json.images ?? [])];
  if (resources.some(item => item.uri && !item.uri.startsWith("data:")))
    fail(file + " 외부 파일 참조");
  if (file.includes("/Atelier") && (json.animations?.length !== 11 || json.skins?.length !== 1))
    fail(file + " 주민 리그 또는 동작 누락");
}
console.log(`플레이어 검증 통과 · 방문자 3개, 주민 ${files.length - 3}개, 소스 본 ${skin.joints.length}개`);
