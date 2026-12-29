import { heatColor, REGION_IDS, REGION_LABEL, type RegionId, type RegionScores } from "@/lib/regions";

const SHAPES: Record<RegionId, string> = {
  forehead: "M62 62 Q100 40 138 62 L132 84 Q100 74 68 84 Z",
  left_malar: "M58 122 Q74 112 88 122 Q90 142 72 148 Q56 142 58 122 Z",
  right_malar: "M142 122 Q126 112 112 122 Q110 142 128 148 Q144 142 142 122 Z",
};

/** Flat face diagram used during scanning and when WebGL is unavailable. */
export default function FaceMap({
  active,
  scores,
  onSelect,
  heat,
}: {
  heat?: boolean;
  active?: RegionId | null;
  scores?: RegionScores;
  onSelect?: (r: RegionId) => void;
}) {
  return (
    <svg className="fh-facemap" viewBox="30 20 140 200" role="img" aria-label="Face diagram showing the forehead and both cheeks">
      <path d="M100 30 C145 30 160 70 158 115 C156 165 130 205 100 210 C70 205 44 165 42 115 C40 70 55 30 100 30 Z" className="fh-facemap-head" style={heat ? { fill: heatColor(0), fillOpacity: 0.5 } : undefined} />
      <path d="M70 106 q10 -6 20 0 M110 106 q10 -6 20 0 M100 112 v28 h-6 M86 165 q14 8 28 0" className="fh-facemap-line" />
      {REGION_IDS.map((r) => (
        <path
          key={r}
          d={SHAPES[r]}
          className={`fh-facemap-region${active === r ? " on" : ""}`}
          style={
            heat
              ? { fill: heatColor(scores ? scores[r] : active === r ? 100 : 45), fillOpacity: 0.9 }
              : scores
                ? { fillOpacity: 0.2 + (scores[r] / 100) * 0.7 }
                : undefined
          }
          onClick={onSelect ? () => onSelect(r) : undefined}
        >
          <title>{REGION_LABEL[r]}</title>
        </path>
      ))}
    </svg>
  );
}
