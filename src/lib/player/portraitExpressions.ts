import {Mesh, type Object3D} from "three";
export type FacialPose = Record<"Blink.L" | "Blink.R" | "Smile" | "JawOpen" | "MouthRound" | "BrowUp", number>;

// Own only the preview clone's morph values. Restore the baked pose before
// advancing the mixer: Three skips writes when a track's value is unchanged.
export class PortraitPoseOverride {
  private readonly bindings: {values:number[]; index:number; key:keyof FacialPose; baked:number}[] = [];
  private active = false;
  constructor(scene:Object3D) {
    scene.traverse(object => {
      if (!(object instanceof Mesh) || !object.morphTargetDictionary || !object.morphTargetInfluences) return;
      const values=object.morphTargetInfluences;
      for (const [key,index] of Object.entries(object.morphTargetDictionary)) {
        if (!["Blink.L","Blink.R","Smile","JawOpen","MouthRound","BrowUp"].includes(key)) continue;
        this.bindings.push({values,index,key:key as keyof FacialPose,baked:values[index]});
      }
    });
  }
  restore() {
    if (!this.active) return;
    for (const b of this.bindings) b.values[b.index]=b.baked;
    this.active=false;
  }
  apply(pose:FacialPose) {
    for (const b of this.bindings) {b.baked=b.values[b.index];b.values[b.index]=pose[b.key];}
    this.active=true;
  }
}
