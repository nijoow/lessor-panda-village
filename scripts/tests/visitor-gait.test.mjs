import assert from "node:assert/strict";
import test from "node:test";
import { AnimationMixer, Quaternion, Raycaster, Vector3 } from "three";
import modelUrls from "../../src/constants/visitorLods.json" with { type: "json" };
import locomotion from "../../src/constants/playerLocomotion.json" with { type: "json" };
import { loadPlayerRig, weightedFeet, soleHeights } from "./helpers/player-contacts.mjs";
import { brushFrame } from "../visitor/classic-body.mjs";

test("the idle visitor rests its mittens beside the hips with soft elbows", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const mixer = new AnimationMixer(scene);
  const idle = animations.find((clip) => clip.name === "RepaIdle");
  mixer.clipAction(idle).play();
  for (let sample = 0; sample < 24; sample++) {
    mixer.setTime((idle.duration * sample) / 24);
    scene.updateMatrixWorld(true);
    for (const side of ["L", "R"]) {
      const position = (name) => scene.getObjectByName(name + side).getWorldPosition(new Vector3());
      const shoulder = position("arm"), elbow = position("forearm"), wrist = position("hand");
      const upper = elbow.clone().sub(shoulder), lower = wrist.clone().sub(elbow);
      const bend = (upper.angleTo(lower) * 180) / Math.PI;
      assert.ok(bend > 12 && bend < 34, "the elbow should have a small bend");
      assert.ok(Math.abs(wrist.z - shoulder.z) < 0.075, "the hand should follow the side of the body");
      assert.ok((elbow.y - wrist.y) / lower.length() > 0.87, "the short paw should hang beneath the elbow");
      assert.ok(Math.abs(wrist.x) > Math.abs(shoulder.x) + 0.055, "the paw should clear the chest");
    }
  }
});

test("the idle visitor's silhouette balances over its supporting pads throughout the breath", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const mixer = new AnimationMixer(scene), body = scene.getObjectByName("ClassicVisitorBody");
  const idle = animations.find(clip => clip.name === "RepaIdle");
  mixer.clipAction(idle).play();
  for (const [level, url] of Object.entries(modelUrls)) {
    if (level !== "near") body.geometry = (await loadPlayerRig(url)).scene.getObjectByName(body.name).geometry;
    const { index, attributes: { position } } = body.geometry;
    const feet = weightedFeet(scene);
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      mixer.setTime(idle.duration * phase);
      scene.updateMatrixWorld(true);
      const p = Array.from({length: position.count}, (_, i) => body.getVertexPosition(i, new Vector3()).applyMatrix4(body.matrixWorld));
      // A uniform-density volume centroid checks the visual balance of the actual skin, including the tail.
      let volume = 0, moment = 0;
      const cross = new Vector3();
      for (let i = 0; i < index.count; i += 3) {
        const a = p[index.getX(i)], b = p[index.getX(i+1)], c = p[index.getX(i+2)];
        const v = a.dot(cross.crossVectors(b, c));
        volume += v; moment += v * (a.z + b.z + c.z) / 4;
      }
      const center = moment / volume;
      for (const pad of feet) {
        const floor = Math.min(...pad.map(([,i]) => p[i].y));
        const contact = pad.map(([,i]) => p[i]).filter(v => v.y < floor + 0.025).map(v => v.z);
        const heel = Math.min(...contact), toe = Math.max(...contact);
        assert.ok(center > heel + 0.025 && center < toe - 0.025,
          `${level} center ${center.toFixed(3)} must sit inside pad ${heel.toFixed(3)} to ${toe.toFixed(3)}`);
      }
    }
  }
});

test("the rump and brush share a closed skin, with tapered hips and round hind paws at every distance", async () => {
  for (const [detail, url] of Object.entries(modelUrls)) {
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    const { index, attributes: { position } } = mesh.geometry;
    const neighbors = Array.from({ length: position.count }, () => new Map());
    for (let i=0; i<index.count; i+=3) {
      const triangle=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      for (let k=0; k<3; k++) {
        const a=triangle[k], b=triangle[(k+1)%3];
        neighbors[a].set(b,(neighbors[a].get(b) ?? 0)+1);
        neighbors[b].set(a,(neighbors[b].get(a) ?? 0)+1);
      }
    }
    let tip=0;
    for (let i=1; i<position.count; i++) if (position.getZ(i)<position.getZ(tip)) tip=i;
    const visited=new Set([tip]), pending=[tip];
    while (pending.length) {
      for (const [i,faces] of neighbors[pending.pop()]) {
        assert.equal(faces,2,detail+" fur must have two faces along each edge");
        if (!visited.has(i)) { visited.add(i); pending.push(i); }
      }
    }
    const hipsY = scene.getObjectByName("hips").getWorldPosition(new Vector3()).y;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const headJoint = mesh.skeleton.bones.indexOf(scene.getObjectByName("head"));
    let chin = Infinity;
    for (let i=0;i<position.count;i++) {
      if (skinIndex.getX(i)===headJoint && skinWeight.getX(i)>0.999) chin=Math.min(chin,position.getY(i));
    }
    assert.ok(Math.abs((chin-hipsY)/(1.50-hipsY)-0.75)<0.017, detail+" standing waist-to-neck proportion");
    for(let i=0;i<24;i++){
      const a = 2*Math.PI*i/24, dir = new Vector3(Math.sin(a),0,Math.cos(a));
      const center = new Vector3(0,1.255,-0.018);
      const cast = new Raycaster(center.clone().addScaledVector(dir,2),dir.clone().negate());
      const chest = cast.intersectObject(mesh).find(hit => visited.has(hit.face.a) && hit.distance>1.45 && hit.distance<2);
      assert.ok(chest && 2-chest.distance>0.317, detail+" shoulder volume under the scarf at "+i*15+" degrees");
    }
    const skin=[...visited].map(i => new Vector3().fromBufferAttribute(position,i));
    const width=points=>Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x));
    for (const side of [-1,1]) {
      const foot=skin.filter(p=>p.y<0.19 && p.x*side>0);
      assert.ok(foot.length>=12, detail+" must connect the brush to both soles");
      const depth=Math.max(...foot.map(p=>p.z))-Math.min(...foot.map(p=>p.z));
      assert.ok(width(foot)>depth*0.77, detail+" should have a wide, compact paw");
    }
    // At a distance a long triangle can span the whole measurement band.
    // Intersect the skin itself so the result does not depend on vertex placement.
    // Both arms now belong to the same component as the brush and feet.
    // Include the actual torso in section measurements, not a hanging arm.
    for (const side of ["L","R"]) {
      const hand = mesh.skeleton.bones.indexOf(scene.getObjectByName("hand"+side));
      assert.ok([...visited].some(i => skinIndex.getX(i)===hand && skinWeight.getX(i)>.9),
        detail+" shoulder should join the paw to the torso");
    }
    const arm = i => /^(arm|forearm|hand)/.test(mesh.skeleton.bones[skinIndex.getX(i)].name);
    const sectionAt = y => {
      const section=[];
      const a=new Vector3(), b=new Vector3();
      for (const i of visited) {
        a.fromBufferAttribute(position,i);
        for (const j of neighbors[i].keys()) {
          if (i>=j) continue;
          b.fromBufferAttribute(position,j);
          if ((a.y>y)===(b.y>y)) continue;
          const point=new Vector3().lerpVectors(a,b,(y-a.y)/(b.y-a.y));
          if (point.z>-.2 && !arm(i) && !arm(j)) section.push(point);
        }
      }
      assert.ok(section.length>=6,detail+" must expose a section through the torso");
      return section;
    };
    const middle=sectionAt(.92), hip=sectionAt(.63), ankle=sectionAt(.26), sole=sectionAt(.12);
    // Use the entire chin-to-ground span, including the chest under the scarf.
    const floor = Math.min(...skin.map(p => p.y));
    const underBelly = new Raycaster(new Vector3(0, floor, 0), new Vector3(0, 1, 0))
      .intersectObject(mesh).find(hit => visited.has(hit.face.a));
    assert.ok(underBelly, detail + " underside of the belly between the legs");
    const legShare = underBelly.distance / (chin - floor);
    assert.ok(legShare > .28 && legShare < .34, detail + " visible leg proportion " + legShare);
    const waistWidths = [.55, .59, .63, .67, .71, .75].map(y => width(sectionAt(y)));
    for (let i = 1; i < waistWidths.length; i++) {
      assert.ok(Math.abs(waistWidths[i] - waistWidths[i - 1]) < .04,
        detail + " has a sudden ledge at the top of the thigh");
    }
    assert.ok(width(ankle)<width(hip)*.90, detail+" haunch should taper into the ankle");
    assert.ok(width(sole)>width(ankle)*1.04, detail+" paws must support the narrower ankle");
    for (const side of [-1,1]) {
      const leg=ankle.filter(p=>p.x*side>0);
      assert.ok(leg.length && Math.min(...leg.map(p=>Math.abs(p.x)))>.04, detail+" separate shins");
    }
    assert.ok(Math.max(...middle.map(p=>p.z))<0.41, detail+" belly should follow the chest in profile");
  }
});

test("both visitor gaits roll from heel to toe, swing the opposite forepaw, and plant the visible sole", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const mixer = new AnimationMixer(scene);
  const soles = weightedFeet(scene);
  const bind = ["L", "R"].map((side) =>
    scene
      .getObjectByName("foot" + side)
      .getWorldQuaternion(new Quaternion())
      .invert(),
  );
  for (const [name, stance] of [
    ["RepaWalk", 0.5],
    ["RepaRun", 0.28],
  ]) {
    const running = name === "RepaRun";
    const clip = animations.find((a) => a.name === name);
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    const pitches = [[], []];
    const wristTravel = [[], []];
    const ankles = [[], []];
    let highestFlight = 0;
    for (let f = 0; f < 200; f++) {
      const phase = f / 200;
      mixer.setTime(phase * clip.duration);
      scene.updateMatrixWorld(true);
      const heights = soleHeights(soles);
      highestFlight = Math.max(highestFlight, Math.min(...heights));
      for (const [i, side] of ["L", "R"].entries()) {
        const joint = (n) => scene.getObjectByName(n + side);
        const ankle = joint("foot");
        const step = (phase + i / 2) % 1;
        const q = ankle.getWorldQuaternion(new Quaternion()).multiply(bind[i]);
        const forward = new Vector3(0, 0, 1).applyQuaternion(q);
        const pitch = (Math.atan2(-forward.y, forward.z) * 180) / Math.PI;
        pitches[i].push(pitch);
        assert.ok(heights[i] > -0.001, "visible pad penetrated the ground");
        if (step < stance) assert.ok(heights[i] < 0.001, "support pad floated above the path");
        if (step < 0.02) assert.ok(pitch < -4, "leading heel should be below the toes");
        if (Math.abs(step - stance) < 0.018) assert.ok(pitch > 19, "push-off should raise the heel");
        const position = (n) => joint(n).getWorldPosition(new Vector3());
        const upper = position("forearm").sub(position("arm"));
        const lower = position("hand").sub(position("forearm"));
        const bend = (upper.angleTo(lower) * 180) / Math.PI;
        assert.ok(bend > (running ? 35 : 18) && bend < (running ? 80 : 48), "elbow loses its soft flex");
        wristTravel[i].push(position("hand").z);
        ankles[i].push(position("foot").z);
      }
    }
    for (let i = 0; i < 2; i++) {
      assert.ok(Math.max(...pitches[i]) > (running ? 40 : 28));
      const hands = wristTravel[i],
        feet = ankles[i];
      const a = hands.reduce((s, x) => s + x, 0) / hands.length,
        b = feet.reduce((s, x) => s + x, 0) / feet.length;
      const covariance = hands.reduce((s, x, j) => s + (x - a) * (feet[j] - b), 0);
      assert.ok(covariance < 0, "arm and same-side leg should move in opposition");
    }
    if (running) assert.ok(highestFlight > 0.02, "run cycle needs a flight phase");
  }
});

test("the thigh, shoulder and wrist surfaces keep their shape through both strides", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const body = scene.getObjectByName("ClassicVisitorBody");
  const {
    index,
    attributes: { position },
  } = body.geometry;
  const rest = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
  const region = ({ x, y, z }) =>
    (y > 0.21 && y < 0.73 && Math.abs(x) < 0.62 && z > -0.29) ||
    (Math.abs(x) > 0.42 && y >= 0.66 && y < 1.38 && z > -0.25);
  const edges = new Map();
  for (let t = 0; t < index.count; t += 3) {
    for (let c = 0; c < 3; c++) {
      const a = index.getX(t + c),
        b = index.getX(t + ((c + 1) % 3));
      if (!region(rest[a]) || !region(rest[b])) continue;
      const length = rest[a].distanceTo(rest[b]);
      if (length >= 0.02) edges.set(Math.min(a, b) * rest.length + Math.max(a, b), { a, b, length });
    }
  }
  assert.ok(edges.size > 300, "expected thigh and calf attachment geometry");
  const points = new Map();
  for (const { a, b } of edges.values()) for (const i of [a, b]) points.set(i, new Vector3());
  const mixer = new AnimationMixer(scene);
  for (const clip of animations.filter((a) => a.name === "RepaWalk" || a.name === "RepaRun")) {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    for (let f = 0; f < 32; f++) {
      mixer.setTime((clip.duration * f) / 32);
      scene.updateMatrixWorld(true);
      for (const [i, p] of points) body.getVertexPosition(i, p);
      for (const { a, b, length } of edges.values()) {
        const posedLength = points.get(a).distanceTo(points.get(b));
        assert.ok(
          posedLength <= Math.max(length * 2.55, length + 0.06),
          `${clip.name} pulls a spike from the fur at ${a}/${b}`,
        );
      }
    }
  }
});

// Follow heel and toe vertices on the surface the player actually sees. A foot
// bone can rotate without carrying the visible pad with it.
for (const [level, url] of Object.entries(modelUrls)) {
  test(`the visible ${level} soles roll and stay planted at controller speed`, async () => {
    const { scene, animations } = await loadPlayerRig(modelUrls.near);
    const body = scene.getObjectByName("ClassicVisitorBody");
    if (level !== "near") {
      const lod = await loadPlayerRig(url);
      body.geometry = lod.scene.getObjectByName(body.name).geometry;
    }
    const mixer = new AnimationMixer(scene);
    const bind = body.geometry.attributes.position;
    const feet = weightedFeet(scene).map((vertices) => {
      const soles = vertices.map(([, i]) => i).filter((i) => bind.getY(i) < 0.12);
      const z = soles.map((i) => bind.getZ(i));
      return {
        soles,
        heel: soles.filter((i) => bind.getZ(i) < Math.min(...z) + 0.065),
        toe: soles.filter((i) => bind.getZ(i) > Math.max(...z) - 0.065),
      };
    });
    const p = new Vector3();
    const surface = (i) => body.getVertexPosition(i, p).applyMatrix4(body.matrixWorld);
    const center = (ids) => ids.reduce((sum, i) => sum.add(surface(i)), new Vector3()).divideScalar(ids.length);
    for (const { clip: name, speed, stance } of Object.values(locomotion)) {
      const clip = animations.find((a) => a.name === name);
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      for (const [side, { soles, heel, toe }] of feet.entries()) {
        let contact,
          previousZ,
          slide = 0,
          firstZ,
          lastZ,
          highestClearance = 0;
        const frames = 200;
        for (let f = 0; f < frames; f++) {
          const t = f / frames;
          mixer.setTime(((t + side / 2) % 1) * clip.duration);
          scene.updateMatrixWorld(true);
          let lowest = Infinity,
            next;
          for (const i of soles) {
            const y = surface(i).y;
            if (y < lowest) {
              lowest = y;
              next = i;
            }
          }
          if (t === 0 || Math.abs(t - stance) < 0.0001) {
            const forward = center(toe).sub(center(heel));
            const angle = (Math.atan2(forward.y, forward.z) * 180) / Math.PI;
            if (f === 0) {
              assert.ok(angle > 15, "toe rises on landing");
              firstZ = bind.getZ(next);
            } else {
              assert.ok(angle < -32, "heel peels off the ground");
              lastZ = bind.getZ(next);
            }
          }
          if (t < stance && contact !== undefined) {
            slide += Math.abs(surface(contact).z - previousZ + (speed * clip.duration) / frames);
          }
          highestClearance = Math.max(highestClearance, lowest);
          contact = next;
          previousZ = surface(contact).z;
        }
        assert.ok(lastZ - firstZ > 0.24, "contact travels from the back to the front of the paw");
        assert.ok(slide < 0.012, `${name} contact patch slid ${slide} world units`);
        assert.ok(highestClearance > 0.105, "the passing foot visibly clears the path");
      }
    }
  });
}

test("the brush has round cross-sections, a full middle and a rounded cap at every distance", async () => {
  for (const [detail, url] of Object.entries(modelUrls)) {
    const { scene } = await loadPlayerRig(url);
    const { index, attributes: { position } } = scene.getObjectByName("ClassicVisitorBody").geometry;
    const vertices = Array.from({length: position.count}, (_, i) => new Vector3().fromBufferAttribute(position, i));
    const radii = [0.32, 0.52, 0.72, 0.90, 0.96].map(t => {
      const { center, tangent, across, up } = brushFrame(t);
      const cut = [], hit = new Vector3(), plane = tangent.dot(center);
      for (let i = 0; i < index.count; i += 3) {
        for (let j = 0; j < 3; j++) {
          const a = vertices[index.getX(i+j)], b = vertices[index.getX(i+(j+1)%3)];
          const da = tangent.dot(a)-plane, db = tangent.dot(b)-plane;
          if ((da > 0) === (db > 0) || da === db) continue;
          hit.lerpVectors(a, b, da / (da-db)).sub(center);
          if (hit.length() < 0.40) cut.push([hit.dot(across), hit.dot(up)]);
        }
      }
      assert.ok(cut.length >= 12, detail + " brush has a closed section");
      const diameters = Array.from({length: 12}, (_, i) => {
        const angle = i * Math.PI / 12;
        const coordinates = cut.map(([x,y]) => x*Math.cos(angle) + y*Math.sin(angle));
        return Math.max(...coordinates)-Math.min(...coordinates);
      });
      assert.ok(Math.max(...diameters) / Math.min(...diameters) < 1.15, `${detail} brush flattens at ${t}`);
      return Math.max(...diameters) / 2;
    });
    assert.ok(radii[1] > 0.27 && radii[2] > 0.25 && radii[3] > radii[4], detail + " brush should taper smoothly");
    assert.ok(radii[4] > 0.12 && radii[4] < radii[1]*0.76, detail + " brush should have a rounded tip");
  }
});

test("the end of the striped brush follows its base with a measurable delay", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const body = scene.getObjectByName("ClassicVisitorBody"),
    hips = scene.getObjectByName("hips");
  const bind = body.geometry.attributes.position;
  const sections = [0.31,0.90].map(t => {
    const { center, tangent } = brushFrame(t);
    const indices = [], p = new Vector3();
    for (let i=0; i<bind.count; i++) {
      p.fromBufferAttribute(bind,i).sub(center);
      if (p.length()<0.37 && Math.abs(tangent.dot(p))<0.06) indices.push(i);
    }
    return indices;
  });
  assert.ok(sections.every((s) => s.length > 8));
  const mixer = new AnimationMixer(scene),
    p = new Vector3();
  for (const { clip: name } of Object.values(locomotion)) {
    const clip = animations.find((a) => a.name === name);
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    const motion = [[], []];
    for (let f = 0; f < 64; f++) {
      mixer.setTime((f * clip.duration) / 64);
      scene.updateMatrixWorld(true);
      sections.forEach((section, j) =>
        motion[j].push(
          section.reduce(
            (sum, i) => sum + hips.worldToLocal(body.getVertexPosition(i, p).applyMatrix4(body.matrixWorld)).x,
            0,
          ) / section.length,
        ),
      );
    }
    const [base, tip] = motion.map((xs) => xs.indexOf(Math.max(...xs)));
    const lag = (tip - base + 64) % 64;
    assert.ok(lag >= 2 && lag < 14);
    const sweep = Math.max(...motion[1]) - Math.min(...motion[1]);
    assert.ok(sweep > 0.35, `${name}: brush tip swept ${sweep.toFixed(3)} model units`);
  }
});

test("each stride transfers weight smoothly, counter-rotates the shoulders and steadies the gaze", async () => {
  const { scene, animations } = await loadPlayerRig(modelUrls.near);
  const mixer = new AnimationMixer(scene);
  const feet = weightedFeet(scene);
  const bone = name => scene.getObjectByName(name);
  const position = name => bone(name).getWorldPosition(new Vector3());
  const yaw = name => new Vector3(0, 0, 1).applyQuaternion(bone(name).getWorldQuaternion(new Quaternion())).x;
  for (const name of ["RepaWalk", "RepaRun"]) {
    const clip = animations.find(c => c.name === name);
    const heights = [], air = [], ribTurn = [], gaze = [];
    let counter = 0;
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    for (let i = 0; i < 80; i++) {
      mixer.setTime(clip.duration * i / 80);
      scene.updateMatrixWorld(true);
      heights.push(position("hips").y);
      air.push(Math.min(...soleHeights(feet)));
      ribTurn.push(Math.abs(yaw("spine")));
      gaze.push(Math.abs(yaw("head")));
      counter += yaw("spine") * yaw("hips");
    }
    assert.ok(counter < 0, "shoulders and pelvis should turn in opposition");
    assert.ok(Math.max(...gaze) < Math.max(...ribTurn) * 0.65);
    const bounce = Math.max(...heights) - Math.min(...heights);
    assert.ok(bounce > .03 && bounce < .10);
    for (const [i, y] of heights.entries()) {
      const acceleration = heights[(i + 79) % 80] + heights[(i + 1) % 80] - 2 * y;
      assert.ok(Math.abs(acceleration) < .0018, name + " sudden dip or loop pop at " + i);
    }
    if (name === "RepaRun") {
      assert.ok(air[heights.indexOf(Math.max(...heights))] > .008, "rise into flight after pushing off");
      assert.ok(air[heights.indexOf(Math.min(...heights))] < .001, "absorb the landing on a planted paw");
    }
  }
});
