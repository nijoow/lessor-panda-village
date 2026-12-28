'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { OrbitControls } from 'three-stdlib';
import { useKeyboardControls } from '@react-three/drei';
import type { Group } from 'three';
import { Controls, PLAYER_MOTION } from '@/domain/player';
import { PlayerController } from '@/domain/player/controller';
import type { PlayerAnimType } from '@/constants/playerAnimations';
import type { PlayerModelProfile } from '@/domain/player/modelProfile';
import { BAMBOO, BENCHES, NOTICE_BOARDS, walkSurfaceHeight, zoneAt } from '@/constants/world';
import { nearbyPlaceTarget } from "@/constants/world/places";
import { MARSH_ZONE, marshCollision } from "@/constants/world/marsh";
import { workshopCollision } from "@/constants/world/workshop";
import { usePlaceStore } from "@/stores/placeStore";
import { checkWorldCollision } from '@/lib/worldCollision';
import { findPath } from '@/utils/pathfinder';
import { audio } from '@/lib/audio';
import { worldFrameState } from '@/runtime/worldFrameState';
import { useMoveTargetStore } from '@/stores/moveTargetStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { useGuestbookStore } from '@/stores/guestbookStore';
import { useHarvestStore } from '@/stores/harvestStore';
import { usePetalBoatStore } from '@/stores/petalBoatStore';
import { useZoneStore } from '@/stores/zoneStore';


interface AnimationAdapter {
  playAction(
    anim: PlayerAnimType,
    fade?: number,
    timeScaleFactor?: number,
    airborne?: boolean,
  ): void;
  getCurrentAction(): PlayerAnimType;
  profile?: PlayerModelProfile;
}

/** Translates a domain frame result into the application's external effects. */
export const usePlayerController = (
  group: RefObject<Group>,
  disabled: boolean,
  animation: AnimationAdapter,
) => {
  const [subscribeKeys, getKeys] = useKeyboardControls<Controls>();
  const interactPress = useRef(0);
  useEffect(() => {
    if (disabled) return;
    // A short tap can begin and end between two WebGL frames.
    return subscribeKeys(keys => keys.interact, down => {
      if (down) interactPress.current++;
    });
  }, [disabled, subscribeKeys]);
  const controller = useRef<PlayerController | null>(null);
  const placeId = usePlaceStore(s => s.placeId);
  const village = placeId === "village";
  if (controller.current === null) {
    const collision = { village: checkWorldCollision, workshop: workshopCollision, marsh: marshCollision }[placeId];
    controller.current = new PlayerController({
      benches: village ? BENCHES : [],
      bamboo: village ? BAMBOO : [],
      boards: village ? NOTICE_BOARDS : [],
      isHarvested: (index) => useHarvestStore.getState().isHarvested(index),
      placeTarget: (x, z) => nearbyPlaceTarget(placeId, x, z),
      collision,
      findPath: (start, end) => findPath(start, end, collision),
    }, usePlaceStore.getState().arrival, {
      keys: getKeys(),
      commands: {
        boat: useInteractionStore.getState().boatRequestId,
        move: useMoveTargetStore.getState().request, sit: useInteractionStore.getState().toggleSitRequestId,
        harvest: useHarvestStore.getState().harvestRequestId, emote: useInteractionStore.getState().emoteRequest,
      },
    });
  }
  useEffect(
    () => () => {
      worldFrameState.resetPlayer();
      useInteractionStore.getState().setSitting(false);
      useInteractionStore.getState().setNearbyBench(null);
      useHarvestStore.getState().setNearbyBamboo(null);
      useGuestbookStore.getState().setNearbyBoard(null);
    },
    [],
  );

  useFrame((state, delta) => {
    if (!group.current || !controller.current) return;
    const interactions = useInteractionStore.getState();
    const harvest = useHarvestStore.getState();
    const guestbook = useGuestbookStore.getState();
    const boat = usePetalBoatStore.getState();
    const keys = getKeys();
    const speeds = animation.profile?.speeds;
    const speedMultiplier = speeds
      ? (keys.run ? speeds.run / PLAYER_MOTION.runSpeed : speeds.walk / PLAYER_MOTION.walkSpeed)
      : 1;
    const frame = controller.current.step({
      delta,
      camera: state.camera.position,
      cameraTarget: state.controls instanceof OrbitControls ? state.controls.target : undefined,
      keys,
      disabled,
      boatAvailable: boat.launchPosition !== null && boat.run === null,
      speedMultiplier,
      footstepDistance: animation.profile?.stepLengths?.[keys.run ? 'run' : 'walk'],
      commands: {
        move: useMoveTargetStore.getState().request,
        sit: interactions.toggleSitRequestId,
        interact: interactPress.current,
        harvest: harvest.harvestRequestId,
        boat: interactions.boatRequestId,
        emote: interactions.emoteRequest,
      },
    });
    const { pose } = frame;
    // Match the rendered stride to the smoothed travel, including a short
    // tap or a glancing slide along a fence. Never speed up a jump or emote.
    const dt = Math.min(delta, PLAYER_MOTION.maxDelta);
    const travel = Math.hypot(pose.x - group.current.position.x, pose.z - group.current.position.z);
    const pace = frame.walked && speeds && dt > 0 && pose.y <= 0.06
      ? Math.min(1.15, travel / (dt * (keys.run ? speeds.run : speeds.walk)))
      : 1;
    group.current.position.set(pose.x, pose.y + (village ? walkSurfaceHeight(pose.x, pose.z) : 0), pose.z);
    group.current.rotation.set(0, pose.ry, 0);
    group.current.updateMatrixWorld();
    animation.playAction(
      frame.animation.anim,
      frame.animation.fade,
      pace,
      pose.y > 0.06,
    );
    interactions.setSitting(frame.sitting);
    interactions.setNearbyBench(frame.nearby.bench);
    harvest.setNearbyBamboo(frame.nearby.bamboo);
    guestbook.setNearbyBoard(frame.nearby.board);
    const place = usePlaceStore.getState();
    if (place.placeId !== placeId) return;
    if (frame.walked && !useZoneStore.getState().hasWalked) useZoneStore.setState({ hasWalked: true });
    place.setNearby(nearbyPlaceTarget(placeId, pose.x, pose.z));
    const zone = village ? zoneAt(pose.x, pose.z) :
      placeId === "marsh" ? MARSH_ZONE : { id: "workshop", name: "강 건너 작은 작업실" };
    useZoneStore.getState().setZone(zone?.id ?? null, zone?.name ?? null);
    worldFrameState.publishPlayer(
      group.current.position,
      pose.ry,
      animation.getCurrentAction(),
      frame.emoting,
      state.clock.elapsedTime,
    );
    for (const event of frame.events) {
      switch (event.kind) {
        case "place":
          place.setNearby(event.target);
          place.interact();
          break;
        case "jump":
          audio.jump();
          break;
        case "land":
          audio.land();
          break;
        case "footstep":
          audio.footstep(event.running);
          break;
        case "harvest":
          harvest.harvest(event.index);
          audio.harvestPop();
          break;
        case "boat":
          boat.launch(performance.now());
          break;
        case "guestbook":
          guestbook.open();
          break;
      }
    }
  });
}
