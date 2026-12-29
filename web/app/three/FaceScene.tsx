"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { REGION_IDS, type RegionId } from "@/lib/regions";
import { convexHull, ROI_REGIONS } from "@/lib/roi";
import type { FaceProps } from "./Face3D";
import FaceMap from "./FaceMap";

type Mesh = { v: number[]; f: number[] };
let meshPromise: Promise<Mesh> | null = null;
const loadMesh = () =>
  (meshPromise ??= fetch("/models/face-mesh.json").then((r) => {
    if (!r.ok) throw new Error("mesh");
    return r.json() as Promise<Mesh>;
  }));

const GREEN = new THREE.Color("#339a31");
const DEEP = new THREE.Color("#0d4d12");
const LIME = new THREE.Color("#8fdc3c");
const WHITE = new THREE.Color(0xffffff);

/** Clip a triangle to a convex hull in the xy plane, keeping its depth. */
function clipToHull(tri: THREE.Vector3[], hull: { x: number; y: number }[]) {
  let poly = tri;
  for (let i = 0; i < hull.length && poly.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const side = (p: THREE.Vector3) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const next: THREE.Vector3[] = [];
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length];
      const sp = side(p), sq = side(q);
      if (sp >= 0) next.push(p);
      if (sp * sq < 0) next.push(p.clone().lerp(q, sp / (sp - sq)));
    });
    poly = next;
  }
  return poly;
}

export default function FaceScene(props: FaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    let disposed = false;
    let cleanup = () => {};
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    el.appendChild(renderer.domElement);

    loadMesh().then(
      ({ v, f }) => {
        if (disposed) return;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(32, 1, 1, 200);
        camera.position.set(0, 0, 44);
        const rig = new THREE.Group();
        const head = new THREE.Group();
        rig.add(head);
        scene.add(rig);

        const ambient = new THREE.AmbientLight(0xffffff, 1.6);
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(0, 6, 20);
        scene.add(ambient, key);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
        geo.setIndex(f);
        geo.computeVertexNormals();
        const heat = Boolean(latest.current.heat);
        const skin = new THREE.MeshStandardMaterial({
          color: heat ? 0xffffff : 0xdff2dc, vertexColors: heat, roughness: 0.55, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
        });
        const heatColors = new Float32Array(v.length);
        if (heat) geo.setAttribute("color", new THREE.BufferAttribute(heatColors, 3));
        head.add(new THREE.Mesh(geo, skin));

        const wire = new THREE.WireframeGeometry(geo);
        head.add(new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: heat ? 0x1b2a3a : GREEN, transparent: true, opacity: heat ? 0.12 : 0.22 })));

        const n = v.length / 3;
        const colors = new Float32Array(n * 3);
        const dots = new THREE.BufferGeometry();
        dots.setAttribute("position", geo.getAttribute("position"));
        dots.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        if (!heat) head.add(new THREE.Points(dots, new THREE.PointsMaterial({ size: 0.32, vertexColors: true, depthTest: false, transparent: true })));

        const P = (i: number) => new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
        const regions = REGION_IDS.map((id) => {
          const hull = convexHull(ROI_REGIONS[id].map((i) => ({ x: v[i * 3], y: v[i * 3 + 1] })));
          const pos: number[] = [];
          for (let t = 0; t < f.length; t += 3) {
            const poly = clipToHull([P(f[t]), P(f[t + 1]), P(f[t + 2])], hull);
            for (let k = 1; k + 1 < poly.length; k++) for (const p of [poly[0], poly[k], poly[k + 1]]) pos.push(p.x, p.y, p.z);
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          const m = new THREE.MeshBasicMaterial({
            color: GREEN, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          });
          const mesh = new THREE.Mesh(g, m);
          mesh.userData.region = id;
          head.add(mesh);
          const center = ROI_REGIONS[id].reduce((s, i) => s.add(P(i)), new THREE.Vector3()).divideScalar(ROI_REGIONS[id].length);
          return { id, mesh, m, center };
        });

        const camPos = new THREE.Vector3(0, 0, 17);
        const cam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 1.4), new THREE.MeshStandardMaterial({ color: DEEP }));
        cam.position.set(0, 0, 18.2);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 16), new THREE.MeshStandardMaterial({ color: LIME }));
        lens.rotation.x = Math.PI / 2;
        lens.position.z = -1.2;
        cam.add(lens);
        head.add(cam);
        const rayGeo = new THREE.BufferGeometry();
        rayGeo.setAttribute("position", new THREE.Float32BufferAttribute(
          regions.flatMap((g) => [camPos.x, camPos.y, camPos.z, g.center.x, g.center.y, g.center.z]), 3));
        const rays = new THREE.LineSegments(rayGeo, new THREE.LineBasicMaterial({ color: GREEN, transparent: true, opacity: 0.7 }));
        head.add(rays);
        const sparkGeo = new THREE.SphereGeometry(0.28, 8, 8);
        const sparkMat = new THREE.MeshBasicMaterial({ color: DEEP });
        const sparks = regions.map(() => {
          const s = new THREE.Mesh(sparkGeo, sparkMat);
          head.add(s);
          return s;
        });
        const spread = regions.map((g) => Float32Array.from({ length: n }, (_, i) =>
          Math.min(1, 1.6 * Math.exp(-((v[i * 3] - g.center.x) ** 2 + (v[i * 3 + 1] - g.center.y) ** 2) / 9))));

        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(18, 0.12),
          new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.7, depthTest: false }),
        );
        plane.position.z = 9;
        head.add(plane);

        const box = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(17, 19, 11)),
          new THREE.LineBasicMaterial({ color: DEEP, transparent: true, opacity: 0.6 }),
        );
        box.position.z = 2;
        head.add(box);

        const resize = () => {
          const w = el.clientWidth || 1, h = el.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.position.z = (w / h < 0.9 ? 52 : 44) + (latest.current.rays ? 3 : 0);
          camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();

        const canvas = renderer.domElement;
        const ray = new THREE.Raycaster();
        const pick = (e: PointerEvent): RegionId | null => {
          const r = canvas.getBoundingClientRect();
          ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
          return (ray.intersectObjects(regions.map((g) => g.mesh))[0]?.object.userData.region as RegionId) ?? null;
        };
        let drag: { x: number; y: number; moved: number } | null = null;
        let hover: RegionId | null = null;
        const restY = latest.current.rays ? -0.75 : 0, restX = latest.current.rays ? 0.18 : 0;
        if (latest.current.rays) head.position.z = -7;
        let ry = restY, rx = restX, vy = 0, vx = 0, tx = 0, ty = 0;
        const down = (e: PointerEvent) => {
          drag = { x: e.clientX, y: e.clientY, moved: 0 };
          canvas.setPointerCapture(e.pointerId);
        };
        const move = (e: PointerEvent) => {
          if (drag) {
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            drag.moved += Math.abs(dx) + Math.abs(dy);
            ry = THREE.MathUtils.clamp(ry + dx * 0.01, restY - 1.2, restY + 1.2);
            rx = THREE.MathUtils.clamp(rx + dy * 0.008, restX - 0.6, restX + 0.6);
            drag.x = e.clientX;
            drag.y = e.clientY;
            return;
          }
          hover = pick(e);
          canvas.style.cursor = hover && latest.current.onSelect ? "pointer" : "grab";
          if (latest.current.follow) {
            const r = canvas.getBoundingClientRect();
            ty = ((e.clientX - r.left) / r.width - 0.5) * 0.5;
            tx = ((e.clientY - r.top) / r.height - 0.5) * 0.3;
          }
        };
        const up = (e: PointerEvent) => {
          if (drag && drag.moved < 6) {
            const hit = pick(e);
            if (hit) latest.current.onSelect?.(hit);
          }
          drag = null;
        };
        const leave = () => {
          hover = null;
          tx = ty = 0;
        };
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", () => {
          drag = null;
          leave();
        });
        canvas.addEventListener("pointerleave", leave);

        let visible = true;
        const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
        io.observe(el);

        const col = new THREE.Color();
        let frame = 0;
        let last = performance.now();
        const loop = (now: number) => {
          frame = requestAnimationFrame(loop);
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (!visible || document.hidden) return;
          const p = latest.current;
          const t = still ? 0 : now / 1000;

          if (!drag) {
            const gy = restY + ty + (still ? 0 : Math.sin(t * 0.5) * 0.2);
            vy += ((gy - ry) * 40 - vy * 9) * dt;
            vx += ((restX + tx - rx) * 40 - vx * 9) * dt;
            ry += vy * dt;
            rx += vx * dt;
          }
          rig.rotation.set(rx, ry, 0);

          const beat = still ? 0.5 : Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.2)), 3);
          for (let i = 0; !heat && i < n; i++) {
            const y = v[i * 3 + 1];
            const wave = still ? 0 : Math.max(0, Math.sin(y * 0.45 - t * 4));
            col.copy(GREEN).lerp(LIME, wave * 0.8);
            colors.set([col.r, col.g, col.b], i * 3);
          }
          dots.attributes.color.needsUpdate = true;

          if (heat) {
            const level = regions.map((g) => (p.scores ? p.scores[g.id] / 100 : p.active === g.id ? 1 : 0.45));
            for (let i = 0; i < n; i++) {
              let h = p.whole ? 0.35 + 0.5 * Math.max(0, Math.sin(v[i * 3 + 1] * 0.5 - t * 3)) : 0;
              if (!p.whole) spread.forEach((w, k) => (h = Math.max(h, w[i] * level[k])));
              col.setHSL((220 - 220 * h) / 360, 0.85, 0.52, THREE.SRGBColorSpace);
              heatColors.set([col.r, col.g, col.b], i * 3);
            }
            geo.attributes.color.needsUpdate = true;
          }
          for (const g of regions) {
            g.mesh.visible = !p.whole && (!heat || p.active === g.id || hover === g.id);
            const on = p.active === g.id || hover === g.id;
            const base = p.scores ? 0.15 + (p.scores[g.id] / 100) * 0.7 : p.active ? 0.25 : 0.45;
            g.m.color.copy(heat ? WHITE : on ? LIME : GREEN);
            g.m.opacity = heat ? 0.25 : on ? 0.95 : Math.min(1, base + beat * 0.15);
          }
          skin.emissive.copy(GREEN).multiplyScalar(heat ? 0 : p.whole ? 0.18 + beat * 0.1 : beat * 0.04);
          box.visible = Boolean(p.whole);

          const lx = p.light ?? 0;
          key.position.set(lx * 20, 6, 20 - Math.abs(lx) * 14);
          key.intensity = 2.2 - Math.abs(lx) * 1.4;
          ambient.intensity = 1.6 - Math.abs(lx) * 0.9;

          plane.visible = !still && !heat && p.light === undefined;
          plane.position.y = Math.sin(t * 1.2) * 9;

          const showRays = Boolean(p.rays);
          cam.visible = rays.visible = showRays;
          regions.forEach((g, i) => {
            sparks[i].visible = showRays;
            sparks[i].position.lerpVectors(camPos, g.center, still ? 0.5 : (t * 0.7 + i / 3) % 1);
          });
          renderer.render(scene, camera);
        };
        frame = requestAnimationFrame(loop);

        cleanup = () => {
          cancelAnimationFrame(frame);
          ro.disconnect();
          io.disconnect();
          scene.traverse((o) => {
            const m = o as THREE.Mesh;
            m.geometry?.dispose();
            (m.material as THREE.Material | undefined)?.dispose();
          });
        };
      },
      () => {
        if (disposed) return;
        renderer.domElement.style.display = "none";
        setFailed(true);
      },
    );

    return () => {
      disposed = true;
      cleanup();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div ref={host} className="fh-face-canvas">
      {failed && <FaceMap active={props.active} scores={props.scores} onSelect={props.onSelect} heat={props.heat} />}
    </div>
  );
}
