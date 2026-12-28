import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "./helpers/load-source.mjs";

test("the gate remains usable with a pending resident and requests only the arrival device's rigs", () => {
  const pending = new Promise(() => {});
  const requested = [];
  let width = 1440, now = 1000, slowResident = "Repa";
  const empty = () => null;
  const { World } = loadSource("src/components/world/World.tsx", {
    "@react-three/fiber": { useFrame() {}, useThree: select => select({ get: () => ({ size: { width } }) }) },
    "@react-three/drei": {},
    "@/components/world/Environment": { Environment: empty },
    "@/components/world/Ground": { Ground: () => "ground-ready" },
    "@/components/world/Player": { Player: () => "visitor-ready" },
    "@/components/world/House": { House: empty },
    "@/components/world/NoticeBoard": { NoticeBoards: empty },
    "@/components/world/Particles": { PetalParticles: empty, FireflyParticles: empty, ButterflyParticles: empty },
    "@/components/world/RemotePlayer": { RemotePlayer: empty },
    "./PetalBoat": { PetalBoat: empty },
    "./PetalLanding": { PetalLanding: empty },
    "@/runtime/villageClock": { villageNow: () => now },
    "@/stores/souvenirStore": { useSouvenirs: select => select({ owned: ["pebble", "bookmark"] }) },
    "./PandaModel": {
      usePandaModel(_group, _remote, profile) {
        const url = profile.urls[0];
        requested.push(url);
        if (url.includes(slowResident)) throw pending;
        return { profile, getCurrentAction: () => "idle" };
      },
      PandaBody: ({ profile }) => profile.urls[0],
    },
  }, { window: { matchMedia: () => ({ matches: false }) } });
  const render = entryReady => {
    requested.length = 0;
    return renderToStaticMarkup(createElement(World, {
      nickname: "산책", entryReady, inputLocked: true, remotePlayerIds: [],
    }));
  };

  assert.match(render(false), /ground-ready.*visitor-ready/);
  assert.equal(requested.length, 1);
  assert.match(requested[0], /v9\.4\/AtelierRepa\.glb/);
  assert.match(render(true), /v9\.4\/AtelierRemi\.glb/);
  assert.equal(requested.length, 2);
  assert.ok(requested.every(url => !url.includes("/distance/")));

  // Remi passes closer to the gate at the end of the same routine.
  width = 390;
  now = 73000;
  slowResident = "Remi";
  assert.match(render(false), /ground-ready.*visitor-ready/);
  assert.equal(requested.length, 1);
  assert.match(requested[0], /distance\/AtelierRemi\.glb/);
  assert.match(render(true), /distance\/AtelierRepa\.glb/);
  assert.equal(requested.length, 2);
  assert.ok(requested.every(url => url.includes("/distance/")));
});
