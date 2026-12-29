const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 7v6M12 17h.01",
  circle: "",
  down: "M6 9l6 6 6-6",
  heart: "M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  report: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
};

export default function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {name !== "check" && name !== "alert" && name !== "circle" ? (
        <path d={PATHS[name]} />
      ) : (
        <>
          <circle cx="12" cy="12" r="10" />
          {name !== "circle" && <path d={PATHS[name]} transform="translate(3.6 3.6) scale(0.7)" strokeWidth={2.85} />}
        </>
      )}
    </svg>
  );
}
