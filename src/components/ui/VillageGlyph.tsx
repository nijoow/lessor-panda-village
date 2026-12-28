const paths = {
  guide: "M12 6q-4-3-9-2v14q5-1 9 2 4-3 9-2V4q-5-1-9 2zm0 0v14",
  boat: "M3 13q9 6 18-2-2 8-10 8-5 0-8-6z M8 15q-2-7 8-11 2 7-5 11 M11 14l4-7",
  map: "M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15m6-12v15",
  bag: "M5 10h14l1 10H4z M8 10V8a4 4 0 018 0v2 M5 14q7 3 14 0 M11 15h2",
  sound: "M3 9h4l5-4v14l-5-4H3z M15 8q4 4 0 8 M18 5q7 7 0 14",
  soundOff: "M3 9h4l5-4v14l-5-4H3z M16 9l5 6m0-6-5 6",
  chat: "M7 4h10a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4h-6l-5 4v-4a4 4 0 0 1-3-4V8a4 4 0 0 1 4-4z M8 10h8",
  send: "M12 19V5m-6 6 6-6 6 6",
  close: "m6 6 12 12M18 6 6 18",
  settings: "M3 7h6m4 0h8M3 17h10m4 0h4 M9 4v6m4-6v6H9V4z M13 14h4v6h-4z",
  bamboo: "M8 21 15 3m-6 12 4 1m-2-8 4 1 M13 11q6 0 7-6-6 0-7 6z M10 16q-6-1-6-7 6 1 6 7z",
  wave: "M7 13 5 9q0-2 2-1l3 4-3-8q0-2 2-1l3 7-2-8q1-2 2 0l3 8-1-7q1-2 2 0l2 9 1-4q2-2 2 1l-1 7q-1 5-6 5-4 0-7-4l-4-5q0-2 2-1z",
  dance: "M9 17V6l11-3v12 M9 9l11-3 M9 17c0 4-6 5-6 2 0-2 4-4 6-2z M20 15c0 4-6 5-6 2 0-2 4-4 6-2z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z",
  moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z",
  back: "M15 18l-6-6 6-6",
  chevronRight: "M9 6l6 6-6 6",
} as const;

export function VillageGlyph({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
