import { BookMarked } from "lucide-react";

export function RepoIcon({ name, size = 19 }) {
  const props = { width: size, height: size, viewBox: "0 0 32 32", "aria-hidden": true };
  switch (name) {
    case "vercel/next.js":
      return (
        <svg {...props}>
          <circle cx="16" cy="16" r="16" fill="currentColor" />
          <path d="M9 23V9l15 19M22 9v11" stroke="var(--paper)" strokeWidth="2.2" fill="none" />
        </svg>
      );
    case "facebook/react":
      return (
        <svg {...props} fill="none" stroke="#08b7dc" strokeWidth="1.65">
          {[0, 60, 120].map((a) => (
            <ellipse key={a} cx="16" cy="16" rx="15" ry="5.6" transform={"rotate(" + a + " 16 16)"} />
          ))}
          <circle cx="16" cy="16" r="2.3" fill="#08b7dc" />
        </svg>
      );
    case "tailwindlabs/tailwindcss":
      return (
        <svg {...props} fill="#06b8d8">
          <path d="M8 12Q10 4 17 5c6 0 6 5 10 5q3 0 5-2-2 8-9 7c-6 0-6-5-10-5q-3 0-5 2ZM0 22q2-8 9-7c6 0 6 5 10 5q3 0 5-2-2 8-9 7c-6 0-6-5-10-5q-3 0-5 2Z" />
        </svg>
      );
    case "vitejs/vite":
      return (
        <svg {...props}>
          <path fill="#8e4aff" d="M0 4 16 7 32 4 16 32Z" />
          <path fill="#4abaff" d="m0 4 16 3-2 22Z" />
          <path fill="#ffce05" d="M13 2 24 0l-4 10 4-1-12 18 3-12-5 1Z" />
        </svg>
      );
    default:
      return <BookMarked size={size} />;
  }
}

export function CodeStack() {
  return (
    <svg className="code-stack" viewBox="0 0 620 186" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="plate" x1="0" x2=".92" y1=".2" y2=".85">
          <stop stopColor="#c4acff" />
          <stop offset=".25" stopColor="#ad89ff" />
          <stop offset=".66" stopColor="#8757ff" />
          <stop offset="1" stopColor="#6032ef" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#b9a1ff" />
          <stop offset=".08" stopColor="#9561fa" />
          <stop offset=".46" stopColor="#6932ef" />
          <stop offset=".51" stopColor="#5822dc" />
          <stop offset=".94" stopColor="#7f4bff" />
          <stop offset="1" stopColor="#b39aff" />
        </linearGradient>
        <linearGradient id="glass" x2=".85" y2=".65">
          <stop stopColor="#fbfaff" />
          <stop offset=".54" stopColor="#ebe4ff" />
          <stop offset="1" stopColor="#ccbaff" />
        </linearGradient>
        <linearGradient id="edge2">
          <stop stopColor="#dfd2ff" />
          <stop offset=".46" stopColor="#b79aff" />
          <stop offset=".52" stopColor="#936bf7" />
          <stop offset="1" stopColor="#d9caff" />
        </linearGradient>
        <radialGradient id="fade">
          <stop stopColor="white" />
          <stop offset=".58" stopColor="white" stopOpacity=".58" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <pattern id="mesh" width="72" height="36" patternUnits="userSpaceOnUse" x="22" y="4">
          <path d="M0 0 72 36M0 36 72 0" stroke="currentColor" strokeOpacity=".15" strokeWidth=".8" />
          <circle cx="36" cy="18" r="1.25" fill="currentColor" opacity=".34" />
        </pattern>
        <mask id="stencil">
          <ellipse cx="310" cy="99" rx="308" ry="90" fill="url(#fade)" />
        </mask>
        <path
          id="face"
          d="M-65 -7 -13 -34Q0 -41 13 -34L65 -7Q78 0 65 7L13 34Q0 41 -13 34L-65 7Q-78 0 -65 -7Z"
        />
        <path id="side" d="M-71.5 0V8Q-71.5 12 -65 15L-13 42Q0 49 13 42L65 15Q71.5 12 71.5 8V0L0 29Z" />
        <g id="base">
          <use href="#side" fill="url(#edge2)" stroke="#a282fb" strokeWidth=".7" />
          <use href="#face" fill="url(#glass)" stroke="#b396ff" />
          <use href="#face" transform="scale(.96 .94)" stroke="#fff" strokeOpacity=".8" />
        </g>
      </defs>
      <g mask="url(#stencil)">
        <rect width="620" height="186" fill="url(#mesh)" />
      </g>
      <g stroke="currentColor" strokeDasharray="3 4" strokeWidth="1.2" opacity=".64">
        <path d="m275 90-71-35-73 36-33-16M343 88l69-35 42 21 43-22M254 102l-72 36-39-20M369 105l70 35 70-35" />
      </g>
      {[
        [131, 91],
        [204, 55],
        [182, 138],
        [412, 53],
        [454, 74],
        [509, 105],
        [439, 140],
      ].map(([x, y], i) => (
        <g transform={"translate(" + x + " " + y + ")"} key={x}>
          <circle r={i % 2 ? 7 : 5} fill="#af8cff" opacity=".19" />
          <circle r={i % 2 ? 3.8 : 2.7} stroke="#fbfaff" fill={i % 2 ? "#9a6cff" : "#b199fa"} />
        </g>
      ))}
      <ellipse
        cx="310"
        cy="135"
        rx="113"
        ry="50"
        fill="url(#fade)"
        style={{ filter: "blur(6px)", opacity: ".15" }}
      />
      <use href="#base" transform="translate(310 114)" />
      <use href="#base" transform="translate(310 88)" />
      <g transform="translate(310 60)">
        <use href="#side" fill="url(#edge)" stroke="#7b45ea" strokeWidth=".7" />
        <use href="#face" fill="url(#plate)" stroke="#9067f8" />
        <use href="#face" transform="scale(.965 .94)" stroke="#fcf9ff" strokeOpacity=".56" />
        <path
          d="M-15-8-29 0l14 8M15-8 29 0 15 8M5-12-5 12"
          stroke="#fff"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="5"
        />
      </g>
      {[
        [231, 29, 7],
        [377, 26, 5],
        [401, 106, 8],
        [148, 63, 4],
        [217, 115, 4],
        [472, 119, 4],
      ].map(([x, y, s]) => (
        <path
          key={x}
          transform={"translate(" + x + " " + y + ") scale(" + s / 10 + ")"}
          d="M0-10Q1-1 10 0Q1 1 0 10Q-1 1-10 0Q-1-1 0-10"
          fill="#a079ff"
        />
      ))}
    </svg>
  );
}
