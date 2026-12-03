import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const { NICKNAME_SUGGESTIONS: names, createNicknameSuggestions } = loadSource("src/domain/nicknameSuggestions.ts");
const { parseNickname } = loadSource("src/domain/world.ts");
const { decodeChat, decodeMove } = loadSource("src/lib/multiplayer/protocol.ts");

function findElement(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) {
    const match = findElement(child, predicate);
    if (match) return match;
  }
  return null;
}

function createHooks() {
  const slots = [];
  let cursor = 0;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = value; }];
    },
    useRef(initial) {
      const i = cursor++;
      return slots[i] ??= { current: initial };
    },
    useCallback(callback) { return callback; },
    useEffect(effect, dependencies) {
      const i = cursor++;
      const previous = slots[i];
      if (previous && dependencies?.every((value, j) => Object.is(value, previous.dependencies[j]))) return;
      previous?.cleanup?.();
      slots[i] = { dependencies, cleanup: effect() };
    },
  };
  return { react, render(fn) { cursor = 0; return fn(); } };
}

// Exercise the actual input and form handlers across renders without a browser IME.
function setup(onJoin) {
  const hooks = createHooks(), frames = new Map();
  let frameId = 0;
  let isPresent = true;
  const { NicknameOverlay } = loadSource("src/components/ui/NicknameOverlay.tsx", {
    react: hooks.react, "next/image": () => null,
    "framer-motion": { motion: { div: "div" }, useIsPresent: () => isPresent, useReducedMotion: () => false },
  }, {
    requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  return {
    tick() {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(fn => fn(0));
    },
    render(initialNickname = "", { loading, exiting = false } = {}) {
      isPresent = !exiting;
      const root = hooks.render(() => NicknameOverlay({ onJoin, initialNickname, loading }));
      return {
        root,
        input: findElement(root, e => e.type === "input").props,
        form: findElement(root, e => e.type === "form").props,
        suggest: findElement(root, e => e.type === "button" && e.props.type === "button").props,
        submit: findElement(root, e => e.type === "button" && e.props.type === "submit").props,
      };
    },
  };
}

test("all 80 curated names preserve spaces, the ten-character limit, and the visitor ID in chat and movement", () => {
  assert.equal(names.length, 80);
  assert.equal(new Set(names).size, 80);
  for (const example of ["딴청 피우는 밤톨", "물멍하는 수달", "다리 건너는 오리", "꽃 구경하는 다람쥐"]) {
    assert.ok(names.includes(example));
  }
  const sender = "ce753768-2812-41eb-b30a-83feae102cc9";
  for (const name of names) {
    assert.match(name, /^[가-힣]+(?: [가-힣]+)+$/u);
    assert.equal(parseNickname(name), name);
    const payload = { nickname: name, id: "another visitor", message: "안녕!" };
    for (const received of [decodeMove(sender, payload, 1), decodeChat(sender, payload, 1)]) {
      assert.equal(received.nickname, name);
      assert.equal(received.id, sender);
    }
  }
});

test("a draw at a cycle boundary avoids the last suggestion and the name currently in the input", () => {
  const next = createNicknameSuggestions(() => 0.99999);
  // An unchanged Fisher–Yates order makes the first candidate identical to the input.
  const first = next(names.at(-1));
  assert.notEqual(first, names.at(-1));
  let last = first;
  const drawn = new Set([first]);
  while (drawn.size < names.length) {
    const value = next(last);
    assert.ok(!drawn.has(value));
    drawn.add(value);
    last = value;
  }
  const edited = names[1];
  const following = next(edited);
  assert.notEqual(following, last);
  assert.notEqual(following, edited);
  assert.notEqual(createNicknameSuggestions(() => 0)(""), createNicknameSuggestions(() => 0.99999)(""));
});

test("the entry's automatic name and button traverse two complete shuffled cycles", () => {
  const ui = setup(async () => {});
  ui.render();
  ui.tick();
  let previous;
  for (let round = 0; round < 2; round++) {
    const seen = new Set();
    for (let i = 0; i < names.length; i++) {
      const { input, suggest } = ui.render();
      assert.notEqual(input.value, previous);
      assert.ok(!seen.has(input.value));
      seen.add(input.value);
      previous = input.value;
      suggest.onClick();
    }
    assert.deepEqual(seen, new Set(names));
  }
});

test("a saved name or a manual recommendation before the first animation frame consumes no hidden draw", () => {
  for (const restored of [undefined, "직접 지은 이름"]) {
    const ui = setup(async () => {});
    const mounted = ui.render();
    if (restored) {
      assert.equal(ui.render(restored).input.value, restored);
      ui.tick();
      ui.render(restored).suggest.onClick();
    } else {
      mounted.suggest.onClick();
      ui.tick();
    }
    const drawn = new Set();
    for (let i = 0; i < names.length; i++) {
      const { input, suggest } = ui.render(restored);
      drawn.add(input.value);
      suggest.onClick();
    }
    assert.deepEqual(drawn, new Set(names));
  }
});

test("the first suggested name arrives after mount and restoration never overwrites an edited name", () => {
  const ui = setup(async () => {});
  assert.equal(ui.render().input.value, "");
  ui.tick();
  const first = ui.render().input.value;
  assert(first.length > 0 && [...first].length <= 10);
  ui.render().suggest.onClick();
  assert.notEqual(ui.render().input.value, first);
  ui.render().input.onChange({ target: { value: "도토리" } });
  assert.equal(ui.render("어제 이름").input.value, "도토리");
  const returning = setup(async () => {});
  returning.render();
  returning.tick();
  assert.equal(returning.render("어제 이름").input.value, "어제 이름");
});

test("joining through the form saves the exact name and a renamed returning visitor keeps the same bag", async () => {
  const storage = new Map();
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  async function visit() {
    const hooks = createHooks(), cache = new Map();
    const deps = { react: hooks.react, "@/lib/supabase": { supabase: null } };
    const globals = { localStorage, window: { addEventListener() {}, removeEventListener() {} } };
    const source = path => loadSource(path, deps, globals, cache);
    const { useGlobalWorld } = source("src/hooks/useGlobalWorld.ts");
    const { useSouvenirs } = source("src/stores/souvenirStore.ts");
    const world = () => hooks.render(useGlobalWorld);
    world();
    await Promise.resolve();
    const { enterWorld, savedNickname } = world();
    const overlay = setup(enterWorld);
    const form = () => overlay.render(savedNickname);
    form();
    overlay.tick();
    useSouvenirs.getState().restore();
    return { world, form, bag: () => useSouvenirs.getState() };
  }
  const submit = { preventDefault() {} };
  const first = await visit();
  const initial = first.form().input.value;
  await first.form().form.onSubmit(submit);
  assert.equal(first.world().worldSession.nickname, initial);
  first.bag().collect("postcard");
  const id = first.world().worldSession.userId;
  const returning = await visit();
  assert.equal(returning.form().input.value, initial);
  returning.form().suggest.onClick();
  const renamed = returning.form().input.value;
  assert.notEqual(renamed, initial);
  await returning.form().form.onSubmit(submit);
  assert.equal(returning.world().worldSession.nickname, renamed);
  assert.equal(returning.world().worldSession.userId, id);
  assert.equal(localStorage.getItem("panda-village:nickname"), renamed);
  assert.deepEqual([...returning.bag().owned], ["postcard"]);
});

test("the loading card preserves the entry artwork, prevents resubmission and releases input on exit", async () => {
  const joined = [];
  const ui = setup(async name => { joined.push(name); });
  const idle = ui.render("도토리");
  const waiting = ui.render("도토리", { loading: "마을 불러오는 중" });
  const landscape = view => findElement(view.root, el => el.props.className === "entry-landscape");
  assert.equal(landscape(waiting).props.src, landscape(idle).props.src);
  assert.equal(idle.form.inert, false);
  assert.equal(waiting.form.inert, true);
  await waiting.form.onSubmit({ preventDefault() {} });
  assert.deepEqual(joined, []);
  assert.equal(waiting.root.props.inert, false);
  assert.equal(ui.render("도토리", { loading: "100%", exiting: true }).root.props.inert, true);
});

test("composition Enter waits for committed Korean text and duplicate submissions share the same entry", async () => {
  let release;
  const joined = [];
  const ui = setup(name => {
    joined.push(name);
    return new Promise(resolve => { release = resolve; });
  });
  ui.render();
  ui.tick();
  ui.render().input.onCompositionStart();
  const unfinished = "🐼".repeat(9) + "하ㄴ";
  ui.render().input.onChange({ target: { value: unfinished } });
  assert.equal(ui.render().input.value, unfinished);
  let prevented = false;
  ui.render().form.onKeyDown({ key: "Enter", nativeEvent: { isComposing: false, keyCode: 229 }, preventDefault() { prevented = true; } });
  assert(prevented);
  const event = { preventDefault() {} };
  await ui.render().form.onSubmit(event);
  assert.deepEqual(joined, []);
  const final = "🐼".repeat(9) + "한";
  ui.render().input.onCompositionEnd({ currentTarget: { value: final + "글" } });
  assert.equal(ui.render().input.value, final);
  const inFlight = ui.render().form.onSubmit(event);
  await ui.render().form.onSubmit(event);
  assert.deepEqual(joined, [final]);
  release();
  await inFlight;
});
