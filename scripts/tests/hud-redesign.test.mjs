import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const walkTree = (node) => {
  if (Array.isArray(node)) return node.flatMap(walkTree);
  if (node && typeof node === "object" && node.props) {
    return [node, ...walkTree(node.props.children)];
  }
  return [];
};

const textOf = (node) => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && node.props) return textOf(node.props.children);
  return "";
};

test("Minimap renders direct clickable pins and a collapsed-by-default 길 안내 guide calling exact coordinates", () => {
  const moves = [];
  const states = [];
  let cursor = 0;
  const react = {
    useEffect() {},
    useRef: (current) => ({ current }),
    useState(initial) {
      const idx = cursor++;
      if (!(idx in states)) states[idx] = typeof initial === "function" ? initial() : initial;
      return [
        states[idx],
        (next) => {
          states[idx] = typeof next === "function" ? next(states[idx]) : next;
        },
      ];
    },
  };
  const { Minimap } = loadSource(
    "src/components/ui/Minimap.tsx",
    {
      react,
      "@/stores/moveTargetStore": {
        useMoveTargetStore: (select) => select({ requestMove: (x, z) => moves.push([x, z]) }),
      },
    },
    { window: { matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} } } },
  );
  const { PETAL_LANDING_CENTER } = loadSource("src/constants/world/petalLanding.ts");
  const { VILLAGE_QUAY } = loadSource("src/constants/world/marsh.ts");
  const { NOTICE_BOARDS } = loadSource("src/constants/world/index.ts");

  const render = () => {
    cursor = 0;
    return walkTree(Minimap());
  };

  let nodes = render();
  const pins = nodes.filter((el) => el.type === "button" && el.props.className === "minimap-pin");
  assert.equal(pins.length, 3);
  assert.deepEqual(
    pins.map((p) => p.props["aria-label"]),
    ["꽃잎 배 나루로 이동", "저녁 나루로 이동", "방명록 게시판으로 이동"],
  );

  const guideToggle = nodes.find((el) => el.props.className === "minimap-guide-toggle");
  assert.ok(guideToggle);
  assert.equal(guideToggle.props["aria-expanded"], false);
  const guideList = nodes.find((el) => el.props.id === "minimap-guide-list");
  assert.equal(guideList.props.hidden, true);

  // Clicking pins moves to exact coordinates
  pins.forEach((p) => p.props.onClick());
  const board = NOTICE_BOARDS[0];
  const distance = board.range * 0.75;
  assert.deepEqual(moves, [
    [PETAL_LANDING_CENTER.x, PETAL_LANDING_CENTER.z],
    [VILLAGE_QUAY.x, VILLAGE_QUAY.z],
    [board.x + Math.sin(board.rotation) * distance, board.z + Math.cos(board.rotation) * distance],
  ]);

  // Expand guide, verify place-only labels, and click collapses cleanly
  guideToggle.props.onClick();
  nodes = render();
  assert.equal(nodes.find((el) => el.props.id === "minimap-guide-list").props.hidden, false);
  const links = nodes.filter((el) => el.props.className === "minimap-link");
  assert.deepEqual(
    links.map((l) => textOf(l)),
    ["꽃잎 배 나루", "저녁 나루", "방명록 게시판", "강가 벤치", "작은 작업실", "대숲 고개", "처마 바람종"],
  );
  moves.length = 0;
  links[1].props.onClick();
  assert.deepEqual(moves, [[VILLAGE_QUAY.x, VILLAGE_QUAY.z]]);
  nodes = render();
  assert.equal(nodes.find((el) => el.props.id === "minimap-guide-list").props.hidden, true);
});

test("VillageHeader and ZoneBanner render borderless typography without stacking in workshop or marsh", () => {
  const zone = { hasWalked: false, currentZoneId: "riverside", currentZoneName: "강가 산책로" };
  const { VillageHeader } = loadSource("src/components/ui/VillageHeader.tsx", {
    "@/stores/zoneStore": { useZoneStore: (select) => select(zone) },
  });

  const villageNodes = walkTree(VillageHeader({ isNight: false, place: "village" }));
  assert.equal(
    villageNodes.some((el) => typeof el.props.className === "string" && el.props.className.includes("hud-surface")),
    false,
  );
  assert.equal(textOf(villageNodes.find((el) => el.type === "h1")), "레파빌리지");
  assert.ok(villageNodes.find((el) => el.props.className === "movement-hint"));

  zone.hasWalked = true;
  const currentLocation = () => walkTree(VillageHeader({ isNight: false, place: "village" }))
    .find(el => el.props.role === "status");
  assert.equal(textOf(currentLocation()), "강가 산책로");
  zone.currentZoneName = null;
  assert.equal(textOf(currentLocation()), "");
  zone.currentZoneId = "workshop";
  zone.currentZoneName = "강 건너 작은 작업실";
  assert.equal(textOf(currentLocation()), "");

  const workshopNodes = walkTree(VillageHeader({ isNight: false, place: "workshop" }));
  assert.equal(textOf(workshopNodes.find((el) => el.type === "h1")), "—강 건너 작은 작업실—");
  assert.equal(workshopNodes.some((el) => el.props.className === "movement-hint"), false);

  const marshNodes = walkTree(VillageHeader({ isNight: true, place: "marsh" }));
  assert.equal(textOf(marshNodes.find((el) => el.type === "h1")), "—반딧불 습지—");

  let placeId = "village";
  let chimes = 0;
  const { ZoneBanner } = loadSource("src/components/ui/ZoneBanner.tsx", {
    react: { useEffect: (fn) => fn() },
    "framer-motion": { motion: { div: "motion-div" } },
    "@/stores/placeStore": { usePlaceStore: (select) => select({ placeId }) },
    "@/stores/zoneStore": {
      useZoneStore: (select) => select({ currentZoneName: "꽃잎 배 나루", enterCount: 2 }),
    },
    "@/lib/audio": { audio: { zoneChime: () => { chimes += 1; } } },
  });

  const bannerVillage = walkTree(ZoneBanner());
  assert.equal(chimes, 1);
  assert.ok(bannerVillage.some((el) => el.props.className === "zone-toast-label"));
  assert.equal(
    bannerVillage.some((el) => typeof el.props.className === "string" && el.props.className.includes("hud-surface")),
    false,
  );

  placeId = "workshop";
  assert.equal(ZoneBanner(), null);
  assert.equal(chimes, 2);

  placeId = "marsh";
  assert.equal(ZoneBanner(), null);
  assert.equal(chimes, 3);
});

test("InteractionPrompt uses warm cream paper note for inspected props and terracotta CTA for actions", () => {
  const { InteractionPrompt } = loadSource("src/components/ui/InteractionPrompt.tsx", {
    "framer-motion": {
      AnimatePresence: ({ children }) => children,
      motion: { button: "motion-button" },
    },
    "@/stores/interactionStore": {
      useInteractionStore: (select) => select({ nearbyBenchIndex: null, isSitting: false }),
    },
    "@/stores/harvestStore": { useHarvestStore: (select) => select({ nearbyBambooIndex: null }) },
    "@/stores/guestbookStore": { useGuestbookStore: (select) => select({ nearbyBoardIndex: null }) },
    "@/stores/windChimeStore": { useWindChimeStore: (select) => select({ nearby: false }) },
    "@/stores/petalBoatStore": { usePetalBoatStore: (select) => select({ launchPosition: null }) },
    "@/stores/placeStore": {
      usePlaceStore: () => ({ nearby: "sketch", inspected: "sketch", interact() {} }),
    },
    "@/stores/photoStore": { usePhotoStore: { getState: () => ({ select() {} }) } },
  });

  const nodes = walkTree(InteractionPrompt({ inputLocked: false }));
  const note = nodes.find((el) => el.props.role === "status");
  assert.ok(note);
  assert.match(note.props.className, /\bpaper-note\b/);
  assert.doesNotMatch(note.props.className, /\bhud-surface\b/);
  assert.match(textOf(note), /발견한 쪽지/);

  const cta = nodes.find((el) => el.type === "motion-button");
  assert.ok(cta);
  assert.match(cta.props.className, /\bhud-cta\b/);
  assert.doesNotMatch(cta.props.className, /\bhud-surface\b/);
  assert.match(textOf(cta), /의자 밑 살펴보기/);
});

test("WorldHUD tucks 조작법 inside 마을 설정 and handles Escape and outside dismissal cleanly", () => {
  let panelState = null;
  let focusedTrigger = false;
  let panelOpenNotified = null;
  const listeners = new Map();
  const win = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  const refs = [
    { current: { contains: () => false } }, // containerRef
    { current: { focus: () => { focusedTrigger = true; } } }, // settingsTrigger
    { current: { focus() {} } }, // settingsPanelRef
    { current: { focus() {} } }, // guidePanelRef
  ];
  let refIdx = 0;

  const { WorldHUD } = loadSource(
    "src/components/ui/WorldHUD.tsx",
    {
      react: {
        useCallback: (fn) => fn,
        useEffect: (fn) => { fn(); },
        useRef: () => refs[refIdx++ % refs.length],
        useState: (initial) => [
          panelState ?? initial,
          (next) => { panelState = typeof next === "function" ? next(panelState) : next; },
        ],
      },
      "@/components/ui/SoundToggle": { SoundToggle: () => null },
    },
    { window: win, Node: class FakeNode {} },
  );

  const render = () => {
    refIdx = 0;
    return walkTree(
      WorldHUD({
        onlineCount: 1,
        connectionStatus: "connected",
        onPanelOpenChange: (open) => { panelOpenNotified = open; },
      }),
    );
  };

  // Initially only 1 trigger button (설정) — no top-level 조작법 pill
  let nodes = render();
  const topButtons = nodes.filter((el) => el.type === "button");
  assert.equal(topButtons.length, 1);
  assert.match(topButtons[0].props.className, /\bsettings-trigger\b/);
  assert.doesNotMatch(topButtons[0].props.className, /\bhud-surface\b/);

  // Open settings -> find 조작법 보기 row inside 마을 설정
  topButtons[0].props.onClick();
  assert.equal(panelState, "settings");
  assert.equal(panelOpenNotified, true);
  nodes = render();
  const guideRow = nodes.find((el) => el.props.className?.includes("guide-row-trigger"));
  assert.ok(guideRow);
  assert.match(textOf(guideRow), /조작법 보기/);

  // Click 조작법 보기 -> opens VillageGuide, back returns to settings
  guideRow.props.onClick();
  assert.equal(panelState, "guide");
  nodes = render();
  const guideComponent = nodes.find((el) => typeof el.type === "function" && el.type.name === "VillageGuide");
  assert.ok(guideComponent);
  const guideNodes = walkTree(guideComponent.type(guideComponent.props));
  assert.ok(guideNodes.find((el) => el.props.id === "village-guide"));
  const backBtn = guideNodes.find((el) => el.props.className === "guide-back");
  assert.ok(backBtn);
  backBtn.props.onClick();
  assert.equal(panelState, "settings");

  // Re-open guide, then Escape closes and returns focus to settings trigger
  guideRow.props.onClick();
  assert.equal(panelState, "guide");
  render();
  listeners.get("keydown")({ key: "Escape", defaultPrevented: false, isComposing: false });
  assert.equal(panelState, null);
  assert.equal(panelOpenNotified, false);
  assert.equal(focusedTrigger, true);
});

test("globals.css enforces 44px touch targets, workshop contrast, cream paper toast, and terracotta CTA", () => {
  const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.minimap-guide-toggle[\s\S]*min-height:\s*44px/);
  assert.match(css, /\[data-place="workshop"\]\s+\.village-masthead\s+\.village-wordmark[\s\S]*#4a3525/);
  assert.match(css, /\.bag-notice span\s*\{[\s\S]*background:\s*#fffbef/);
  assert.match(css, /\.hud-cta\s*\{[\s\S]*background:\s*#b95e3d/);
});
