"use client";
import type {FacialPose} from "@/lib/player/portraitExpressions";
const controls = {
  "Blink.L": "왼쪽 눈", "Blink.R": "오른쪽 눈", Smile: "미소", JawOpen: "입 벌리기",
  MouthRound: "입 오므리기", BrowUp: "눈썹 올리기",
} as const;
const rest: FacialPose = {"Blink.L":0,"Blink.R":0,Smile:0,JawOpen:0,MouthRound:0,BrowUp:0};
const samples: {label:string; pose: Partial<FacialPose>}[] = [
  {label:"기본",pose:{}},{label:"윙크",pose:{"Blink.L":1,Smile:.42}},
  {label:"웃음",pose:{Smile:.92,BrowUp:.54,"Blink.L":.16,"Blink.R":.16}},
  {label:"말하기",pose:{JawOpen:.88,MouthRound:.65,BrowUp:.28}},
];
export function PortraitExpressions({value,onChange}: {value:FacialPose|null;onChange:(next:FacialPose|null)=>void}) {
  return <details className="border-b border-stone-300/60 px-5 py-2 text-sm">
    <summary className="cursor-pointer">표정 조절 · {value ? "직접 설정" : "동작에 맞춰 재생"}</summary>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={!value} className="rounded border px-2 py-1" onClick={()=>onChange(null)}>동작에 맞춰 재생</button>
      {samples.map(({label,pose})=><button type="button" key={label} className="rounded border px-2 py-1" onClick={()=>onChange({...rest,...pose})}>{label}</button>)}
    </div>
    <div className="grid grid-cols-2 gap-x-5 gap-y-1 py-2 sm:grid-cols-3">
      {(Object.keys(controls) as (keyof FacialPose)[]).map(k=><label key={k} className="flex items-center justify-between gap-2">
        {controls[k]}<input aria-label={controls[k]} type="range" min="0" max="1" step=".02" value={value?.[k]??0}
        onChange={e=>onChange({...rest,...value,[k]:Number(e.target.value)})} className="min-w-0 w-24"/>
      </label>)}
    </div>
  </details>;
}
