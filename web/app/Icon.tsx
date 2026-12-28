const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 7v6M12 17h.01",
  circle: "",
  down: "M6 9l6 6 6-6",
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
      {name === "down" ? (
        <path d={PATHS.down} />
      ) : (
        <>
          <circle cx="12" cy="12" r="10" />
          {name !== "circle" && <path d={PATHS[name]} transform="translate(3.6 3.6) scale(0.7)" strokeWidth={2.85} />}
        </>
      )}
    </svg>
  );
}
