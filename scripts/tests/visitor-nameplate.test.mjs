import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { loadSource } from "./helpers/load-source.mjs";

const { placeNameplate } = loadSource("src/components/world/VisitorNameplate.tsx");

test("visitors' badges share a baseline at spawn and return to their anchors after separation", () => {
  for (const viewport of [390, 1440]) {
    const anchor = viewport / 2;
    const first = { left: anchor - 34, right: anchor + 34, y: 260 };
    const second = placeNameplate(anchor, 260, 90, viewport, [first]);
    assert.notEqual(second, null);
    assert.ok(second + 45 < first.left || second - 45 > first.right);
    assert.equal(placeNameplate(anchor - 90, 260, 90, viewport, [first]), anchor - 90);
    assert.equal(placeNameplate(anchor, 290, 90, viewport, [first]), anchor);
    const edge = { left: 1, right: 69, y: 260 };
    assert.ok(placeNameplate(35, 260, 90, viewport, [edge]) > edge.right + 45);
    assert.equal(placeNameplate(25, 260, 90, 50, [edge]), null);
  }
  const fractional = { left: 150.02 - 52, right: 150.02 + 52, y: 260 };
  assert.ok(placeNameplate(150.02, 260, 108, 390, [fractional]) > fractional.right);
});

test("the rendered sprite retains its projected size and disappears with its visitor", async () => {
  let badge = null, clean, frame, cursor;
  const refs = [];
  const fills = [];
  const drawnNames = [];
  const ctx = {
    measureText: () => ({ width: 36 }), scale() {}, beginPath() {}, roundRect() {}, stroke() {}, arc() {},
    fill() { fills.push(this.fillStyle); },
    fillText(name) { fills.push(this.fillStyle); drawnNames.push(name); },
  };
  const { VisitorNameplate } = loadSource("src/components/world/VisitorNameplate.tsx", {
    react: {
      useRef: initial => refs[cursor++] ??= { current: initial },
      useEffect: effect => { clean ??= effect(); },
      useState: () => [badge, value => { badge = value; }],
    },
    "@react-three/fiber": { useFrame: callback => { frame = callback; }, useThree: select => select({ size: { width: 390 } }) },
  }, {
    document: {
      fonts: { load: async () => [] },
      createElement: () => ({ getContext: () => ctx }),
    },
  });
  const render = () => { cursor = 0; return VisitorNameplate({ id: "visitor", nickname: "꽃 구경하는 다람쥐" }); };
  render();
  await new Promise(resolve => setImmediate(resolve));
  const tree = render(), sprite = new THREE.Sprite();
  tree.props.ref.current = sprite;
  assert.ok(tree.props.renderOrder > 3, "draw after the river surface and wake");
  assert.equal(tree.props.children.props.sizeAttenuation, false);
  const texture = tree.props.children.props.map;
  assert.equal(texture.image.width, badge.width * 3);
  assert.equal(texture.image.height, 19 * 3);
  assert.equal(texture.generateMipmaps, false);
  assert.equal(texture.minFilter, THREE.LinearFilter);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.match(ctx.font, /13px/);
  assert.equal(fills.length, 3);
  assert.deepEqual(drawnNames, ["꽃 구경하는 다람쥐"]);
  assert.notEqual(fills[1], fills[2], "the identity accent is separate from the text");
  const scene = new THREE.Scene();
  const visitor = new THREE.Group();
  scene.add(visitor);
  visitor.add(sprite);
  let elapsedTime = 0;
  for (const [width, height, fov] of [[1440, 900, 43], [390, 844, 50]]) {
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 100);
    for (const depth of [6, 20, 54]) {
      visitor.position.z = -depth;
      frame({ scene, camera, clock: { elapsedTime: elapsedTime++ }, size: { width, height } });
      assert.equal(sprite.visible, true);
      const upper = new THREE.Vector3(0, sprite.scale.y * depth / 2, -depth).project(camera);
      const lower = new THREE.Vector3(0, -sprite.scale.y * depth / 2, -depth).project(camera);
      assert.ok(Math.abs((upper.y - lower.y) * height / 2 - 19) < 1e-8);
    }
    visitor.visible = false;
    frame({ scene, camera, clock: { elapsedTime: elapsedTime++ }, size: { width, height } });
    assert.equal(sprite.visible, false);
    visitor.visible = true;
  }
  clean();
});
