// Synthetic artwork shared by the practice note and the ink samples.
export function Sketch() {
  return (
    <svg
      viewBox="0 0 320 166"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g opacity=".55">
        <circle cx="183" cy="43" r="23" />
        <path d="M12 88 69 39l28 21 39-44 56 57 38-36 83 62M48 67l20-18 6 11 8-4m17 2 25-17 11-17-2 25 8-4 9 11 7-9m44 19 26-21-3 15 8-4 11 16M25 87q70-46 112-13t142 2" />
      </g>
      <path d="M5 111q30-18 74-8t40 11m94 0q54-21 99-5m-190 7c8 11-34 15-23 23s82 2 58 22m44-44c-58 18 52 11 24 35M10 120l56-5m-42 13 23-4m207-7 47 5m-48 2 24 6m-32 4 12 4m-121-14 26 1m-41 10 43 2m17 5 20 2m-22 6 12 2" />
      <g strokeWidth="1.5">
        <path d="M92 113q68-50 136 0M92 118q68-49 136 0M98 109V96q62-43 124 0v13M113 102V87m16 8V81m15 10V77m16 13V73m16 18V77m15 18V81m16 21V87m-94 21v12m94-12v12" />
        {[
          [37, 100, 0.68],
          [62, 103, 1.13],
          [84, 104, 0.57],
          [252, 103, 0.82],
          [277, 103, 1.23],
          [296, 105, 0.51],
        ].map(([x, y, scale]) => (
          <path
            key={x}
            transform={`translate(${x} ${y}) scale(${scale})`}
            d="M0 0v-18m0-50-10 23 6-2-12 20 10-5-15 22 21-5 21 5-15-22 10 5-12-20 6 2ZM0-44l-4 8m4 5 7 10"
          />
        ))}
      </g>
      <path d="M19 38q5-2 9 4 2-7 10-7m-3-14q6 0 9 5 4-7 10-6m190 5q4-1 7 4 6-7 11-6" />
    </svg>
  );
}
