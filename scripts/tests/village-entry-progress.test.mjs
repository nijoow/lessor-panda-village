import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const origin = "https://village.example/";
const { ENTRY_ASSETS } = loadSource("src/constants/villageEntryAssets.ts");

function entry() {
  let count = 0;
  let previousReady;
  let unsubscribe;
  let listener;
  let state = { item: "", loaded: 0, errors: [] };
  const { useVillageEntryProgress } = loadSource("src/hooks/useVillageEntryProgress.ts", {
    react: {
      useState: () => [count, value => { count = value; }],
      useEffect(effect, [ready]) {
        if (ready === previousReady) return;
        previousReady = ready;
        unsubscribe?.();
        unsubscribe = effect();
      },
    },
    "@react-three/drei": { useProgress: {
      subscribe(callback) {
        listener = callback;
        return () => { listener = undefined; };
      },
    } },
  }, { URL, window: { location: { href: origin } } });

  return {
    progress: useVillageEntryProgress,
    update(item, completed = true, errors = []) {
      const next = { item, loaded: state.loaded + Number(completed), errors };
      listener?.(next, state);
      state = next;
    },
  };
}

test("entry counts each required asset once across batches, then waits for a playable frame", () => {
  const load = entry();
  const progress = () => load.progress(true, false);
  assert.ok(load.progress(false, false) < progress());
  const beforeAssets = progress();
  load.update(ENTRY_ASSETS[0], false); // onStart
  load.update(ENTRY_ASSETS[0], true, [ENTRY_ASSETS[0]]);
  load.update("blob:https://village.example/embedded-texture");
  load.update("/models/player/optional-resident.glb");
  assert.equal(progress(), beforeAssets);

  for (const asset of ENTRY_ASSETS) {
    const before = progress();
    load.update(asset);
    const after = progress();
    assert.ok(after > before && after < 100);
    load.update(new URL(asset, origin).href);
    assert.equal(progress(), after);
  }
  assert.equal(load.progress(true, true), 100);
});

test("a cached world can finish on its first playable frame without new downloads", () => {
  const load = entry();
  assert.ok(load.progress(true, false) < 100);
  assert.equal(load.progress(true, true), 100);
});
