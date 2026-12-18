import type { SouvenirId } from "@/domain/souvenirs";

const illustrations = {
  foldingSketch: <g transform="rotate(-7 24 24)">
    <path d="M5 5h34l4 5v33H5Z" fill="#fff1cd" stroke="#a58b67"/>
    <path d="m39 5-1 7 5-2" stroke="#bca783"/>
    <g stroke="#5f7778">
      <path d="M10 12h13v8H10z M10 20l13-8" strokeDasharray="2 1"/>
      <path d="m23 14 9-3 3 9-6-3m6 3 2-6" />
      <path d="m11 32 6-10 7 10m-15-2 10 10 16-12-12 4Z" fill="#d1dad1"/>
    </g>
  </g>,
  sticker: <g transform="rotate(-11 24 24)">
    <path d="M7 22c-3-7 2-13 8-13 3-6 11-7 15-2 5-2 11 2 11 8 5 6 1 13-3 16l-9 10-9 1C9 42 4 34 7 27Z" fill="#fff7df" stroke="#98674b"/>
    <path d="m29 41 1-9 8-1" fill="#eed4a5" stroke="#a47b54"/>
    <g fill="#aa593d">
      <path d="M13 29c0-3 4-5 5-8 2-2 5-2 7 0 2 3 7 4 7 8 0 4-4 6-8 4-2-1-3-1-5 0-4 1-6-1-6-4Z"/>
      <ellipse cx="12.3" cy="21.3" rx="2.6" ry="3.8" transform="rotate(-29 12.3 21.3)"/>
      <ellipse cx="18.2" cy="15.5" rx="2.7" ry="4" transform="rotate(-12 18.2 15.5)"/>
      <ellipse cx="25.8" cy="15.3" rx="2.7" ry="4" transform="rotate(11 25.8 15.3)"/>
      <ellipse cx="32" cy="19.8" rx="2.5" ry="3.5" transform="rotate(30 32 19.8)"/>
    </g>
  </g>,
  postcard: <g transform="rotate(-8 24 24)">
    <rect x="3.5" y="9.5" width="41" height="29" rx="2" fill="#fff1ce" stroke="#9c7652"/>
    <rect x="6.5" y="13" width="23.5" height="21" rx=".8" fill="#b9d0bf"/>
    <path d="m7 23 6-7 5 5 5-7 7 7v7H7Z" fill="#88a17b"/>
    <path d="M7 26q6-4 13-1t10-1v10H7Z" fill="#85b0ae"/>
    <path d="m8 29 19-4m-17 3v3m7-4v3m8-5v3m-17-4 19-4m-17 3v4m7-5v4m8-6v4" stroke="#855d42"/>
    <path d="M32 13v21" stroke="#cfb08b" strokeWidth="1"/>
    <path d="M35 14h6v7h-6Z" fill="#cb8369" stroke="#ac7359" strokeDasharray="1 1"/>
    <path d="m35 25 6-.4m-6 4 5-.3" stroke="#b1a186"/>
  </g>,
  pebble: <g>
    <path d="M4 30c1-6 8-13 17-16 8-3 15-1 19 4 3 4 5 10 3 13-5 7-27 10-36 4-2-1-3-3-3-5Z" fill="#819394" stroke="#526766"/>
    <path d="M5 31c9 5 28 3 38-5v3c0 10-31 14-37 5Z" fill="#667d7e"/>
    <path d="M13 36c9-3 14-9 17-15 2-4 2-6 2-8l3 1c1 7-4 18-16 23Z" fill="#f5e9c9"/>
    <path d="M11 25c3-4 7-7 14-8" fill="none" stroke="#aab9b0" strokeWidth="2"/>
    <path d="m28 32 2-1m5-10 1 1" stroke="#6c8585"/>
  </g>,
  bookmark: <g>
    <path d="M7 39c4-14 12-25 33-33-1 14-6 26-20 29Z" fill="#85a46e" stroke="#506d4c"/>
    <path d="m8 38 32-32-12 24-8 5Z" fill="#667f54"/>
    <path d="M12 34 39 8m-20 18 1-6m7-1 1-5m-9 16 8-3" fill="none" stroke="#c3ce9a"/>
    <path d="m14 32 7 2 7-5-6 10-5-3-3 1Z" fill="#b7bf81" stroke="#6e8155"/>
    <path d="m6 42 8-9" fill="none" stroke="#706b4a" strokeWidth="2"/>
  </g>,
  petalSail: <g transform="rotate(-8 24 24)">
    <path d="M21 35c-5-6-8-17-7-25 3 1 6 1 8-2 3 2 4 5 5 8 2 8 1 15-6 19Z" fill="#eaa7aa" stroke="#a16e6d"/>
    <path d="M21 34c2-10 7-18 14-23l1 4 4-1c0 8-6 15-19 20Z" fill="#f6cbca" stroke="#ac7b77"/>
    <path d="M21 33c-1-10-3-15-5-20m7 19c4-6 7-10 12-14" stroke="#c48283"/>
    <path d="m21 36 6-24" stroke="#866645" strokeWidth="2"/>
    <path d="M6 32q8 3 15 4 13-1 21-6l-9 9q-11 7-22-1Z" fill="#90a777" stroke="#596f51"/>
    <path d="m10 34 11 4 16-5m-15 5 1 3" stroke="#d2d5a5"/>
  </g>,
} satisfies Record<SouvenirId, React.ReactNode>;

export function SouvenirIllustration({ id }: { id: SouvenirId }) {
  return <svg aria-hidden="true" viewBox="0 0 48 48" width="48" height="48" fill="none"
    strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{illustrations[id]}</svg>;
}
