"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { RegionId, RegionScores } from "@/lib/regions";

export type FaceProps = {
  active?: RegionId | null;
  onSelect?: (r: RegionId) => void;
  scores?: RegionScores;
  rays?: boolean;
  whole?: boolean;
  light?: number;
  follow?: boolean;
  heat?: boolean;
};

const FaceScene = dynamic(() => import("./FaceScene"), {
  ssr: false,
  loading: () => <div className="fh-face-loading" />,
});

export default function Face3D(props: FaceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="fh-face3d">
      {near ? <FaceScene {...props} /> : <div className="fh-face-loading" />}
    </div>
  );
}
