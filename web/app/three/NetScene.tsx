"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const NET_STEP_S = 2.5;
const STEPS = 6;

/** 3D walkthrough of the neural-network reading, driven by a shared clock in seconds. */
export default function NetScene({ clock }: { clock: React.RefObject<number> }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    scene.add(new THREE.AmbientLight(0xffffff, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(4, 8, 10);
    scene.add(key);

    const green = new THREE.Color("#339a31"), deep = new THREE.Color("#0d4d12"), lime = new THREE.Color("#8fdc3c");
    const mat = (c: THREE.Color | number, o = 1) => new THREE.MeshStandardMaterial({ color: c, transparent: o < 1, opacity: o, roughness: 0.5 });
    const stages = Array.from({ length: STEPS }, (_, i) => {
      const g = new THREE.Group();
      g.position.x = i * 7;
      scene.add(g);
      return g;
    });

    // 1. Face frames
    const card = new THREE.BoxGeometry(2.4, 3, 0.06);
    const cardEdge = new THREE.EdgesGeometry(card);
    const frames = Array.from({ length: 5 }, (_, i) => {
      const f = new THREE.Group();
      f.add(new THREE.Mesh(card, mat(0xdff2dc, 0.7)));
      f.add(new THREE.LineSegments(cardEdge, new THREE.LineBasicMaterial({ color: deep })));
      f.position.z = -i * 0.7;
      stages[0].add(f);
      return f;
    });
    let gone = false;
    fetch("/models/face-mesh.json")
      .then((r) => r.json() as Promise<{ v: number[]; f: number[] }>)
      .then(({ v, f }) => {
        if (gone) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
        g.setIndex(f);
        g.computeVertexNormals();
        const m = new THREE.MeshStandardMaterial({ color: 0x8fcf86, side: THREE.DoubleSide });
        for (const fr of frames) {
          const face = new THREE.Mesh(g, m);
          face.scale.set(0.13, 0.13, 0.04);
          face.position.z = 0.15;
          fr.add(face);
        }
      })
      .catch(() => {});

    // 2. Colour changes
    const tiles = Array.from({ length: 36 }, (_, i) => {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.2), mat(0xffffff));
      t.position.set((i % 6) * 0.48 - 1.2, Math.floor(i / 6) * 0.48 - 1.2, 0);
      stages[1].add(t);
      return t;
    });

    // 3. Network layers
    const layers = [4, 6, 6, 3].map((count, l) =>
      Array.from({ length: count }, (_, k) => {
        const a = (k / count) * Math.PI * 2;
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mat(green));
        node.position.set(l * 1.1 - 1.65, Math.cos(a) * 1.3, Math.sin(a) * 1.3);
        stages[2].add(node);
        return node;
      }),
    );
    const edges: number[] = [];
    layers.slice(1).forEach((layer, l) =>
      layers[l].forEach((a) => layer.forEach((b) => edges.push(...a.position.toArray(), ...b.position.toArray()))),
    );
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(edges, 3));
    stages[2].add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: green, transparent: true, opacity: 0.25 })));
    const pulses = Array.from({ length: 9 }, (_, i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: lime }));
      s.userData.k = i;
      stages[2].add(s);
      return s;
    });

    // 4. Pulse wave
    const wavePts = Array.from({ length: 80 }, (_, i) => {
      const ph = (i % 26) / 26;
      return new THREE.Vector3(i / 79 * 4 - 2, 1.4 * Math.exp(-((ph - 0.25) ** 2) / 0.01) + 0.5 * Math.exp(-((ph - 0.55) ** 2) / 0.015) - 0.5, 0);
    });
    const waveGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wavePts), 160, 0.08, 8);
    stages[3].add(new THREE.Mesh(waveGeo, mat(deep)));

    // 5. Frequency peak
    const bars = [0.4, 0.7, 0.5, 2.8, 0.8, 0.45, 0.3].map((h, i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1, 0.4), mat(i === 3 ? deep : green));
      b.position.x = i * 0.55 - 1.65;
      b.userData.h = h;
      stages[4].add(b);
      return b;
    });

    // 6. Heart rate
    const shape = new THREE.Shape();
    shape.moveTo(0, -1.3);
    shape.bezierCurveTo(-2.2, 0.1, -1.4, 1.9, 0, 0.8);
    shape.bezierCurveTo(1.4, 1.9, 2.2, 0.1, 0, -1.3);
    const heartGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 4 });
    heartGeo.center();
    const heart = new THREE.Mesh(heartGeo, mat(green));
    stages[5].add(heart);

    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      const t = clock.current;
      const step = Math.min(STEPS - 1, Math.floor(t / NET_STEP_S));
      const local = t - step * NET_STEP_S;
      const glide = step ? Math.min(1, local / 0.6) : 1;
      const x = (step - 1 + glide * glide * (3 - 2 * glide)) * 7;
      const k = Math.min(1, Math.max(0, local - 0.3) / (NET_STEP_S * 0.5));
      const ease = 1 - (1 - k) ** 3;
      const dist = camera.aspect < 1 ? 9.5 : 8;
      camera.position.set(x + 1.6, 1.2, dist);
      camera.lookAt(x, 0, 0);
      stages.forEach((g, i) => (g.visible = Math.abs(i * 7 - x) < 7));

      frames.forEach((f, i) => {
        f.position.x = (i - 2) * 0.5 * (step === 0 ? ease : 1);
        f.rotation.y = -0.5;
      });
      tiles.forEach((m, i) => {
        const v = 0.5 + 0.5 * Math.sin(t * 4 + (i % 6) * 0.8 + Math.floor(i / 6) * 0.5);
        m.material.color.setHSL((220 - 220 * v) / 360, 0.8, 0.55, THREE.SRGBColorSpace);
        m.scale.z = 0.5 + v * 2;
      });
      stages[2].rotation.x = t * 0.6;
      pulses.forEach((s, i) => {
        const u = (t * 0.8 + i / pulses.length) % 1;
        const seg = Math.min(2, Math.floor(u * 3));
        const a = layers[seg][i % layers[seg].length].position;
        const b = layers[seg + 1][(i + 1) % layers[seg + 1].length].position;
        s.position.lerpVectors(a, b, u * 3 - seg);
      });
      waveGeo.setDrawRange(0, step === 3 ? Math.floor(waveGeo.index!.count * ease) : Infinity);
      bars.forEach((b) => {
        const h = Math.max(0.01, b.userData.h * (step === 4 ? ease : 1));
        b.scale.y = h;
        b.position.y = h / 2 - 1.4;
      });
      heart.scale.setScalar(1 + 0.12 * Math.max(0, Math.sin(t * Math.PI * 2.4)) ** 3);
      heart.rotation.y = Math.sin(t) * 0.4;
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [clock]);

  return (
    <div ref={host} className="fh-face-canvas">
      {failed && <p className="fh-net-fallback">3D view is unavailable on this device. Follow the steps beside it.</p>}
    </div>
  );
}
