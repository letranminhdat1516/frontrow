"use client";

import { Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { kickoff } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useLive, useUI } from "@/lib/store";
import type { Match, Seat, SideKey } from "@/lib/types";
import { Island } from "./Island";
import type { ScreenFonts } from "./paint";

const RADIUS = 21;
const MIN_SLOTS = 9;
const FOG = "#4A2F86";

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  void main() {
    float h = vDir.y;
    vec3 top = vec3(0.075, 0.065, 0.29);
    vec3 mid = vec3(0.26, 0.17, 0.56);
    vec3 glow = vec3(1.0, 0.46, 0.36);
    vec3 deep = vec3(0.12, 0.08, 0.31);
    vec3 up = mix(mid, top, smoothstep(0.18, 0.75, h));
    vec3 c = h > 0.0
      ? mix(glow, up, smoothstep(0.0, 0.22, h))
      : mix(glow, deep, smoothstep(0.0, -0.3, h));
    gl_FragColor = vec4(c, 1.0);
  }
`;

function Sky() {
  return (
    <>
      <mesh scale={90}>
        <sphereGeometry args={[1, 32, 24]} />
        <shaderMaterial vertexShader={SKY_VERT} fragmentShader={SKY_FRAG} side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>
      {/* The sun going down behind the far stand. */}
      <mesh position={[0, -1.5, -80]}>
        <circleGeometry args={[15, 48]} />
        <meshBasicMaterial color="#FFC857" fog={false} />
      </mesh>
      <Stars radius={70} depth={20} count={700} factor={2.6} saturation={0} fade speed={0.4} />
    </>
  );
}

function Clouds() {
  const group = useRef<THREE.Group>(null);
  const puffs = useMemo(
    () =>
      [
        [-22, 7, -34, 1.3],
        [18, 10, -40, 1.6],
        [-9, 13, -52, 2],
        [30, 5, -30, 1.1],
        [-34, 3, -44, 1.5],
      ] as const,
    [],
  );
  useFrame((_, dt) => {
    group.current?.children.forEach((c) => {
      c.position.x += dt * 0.35;
      if (c.position.x > 48) c.position.x = -48;
    });
  });
  return (
    <group ref={group}>
      {puffs.map(([x, y, z, s], i) => (
        <group key={i} position={[x, y, z]} scale={s}>
          {[
            [0, 0, 0, 2.2],
            [2.1, -0.2, 0.3, 1.6],
            [-2, -0.3, -0.2, 1.5],
          ].map(([px, py, pz, r], j) => (
            <mesh key={j} position={[px, py, pz]} scale={[r, r * 0.55, r * 0.8]}>
              <sphereGeometry args={[1, 14, 10]} />
              <meshBasicMaterial color="#F7B7B0" transparent opacity={0.9} fog={false} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Frames the selected pitch for the screen shape, and leans the camera a
    little toward the pointer so the islands shift against the sky. */
function Rig() {
  const still = useRef(false);
  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  useFrame(({ camera, size, pointer }, dt) => {
    const tall = size.width / size.height < 0.8;
    const cam = camera as THREE.PerspectiveCamera;
    const fov = tall ? 50 : 34;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const lean = still.current || tall ? 0 : 1;
    const x = pointer.x * 0.9 * lean;
    const y = (tall ? 10 : 9.2) + pointer.y * 0.35 * lean;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, x, 3, dt);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, y, 3, dt);
    cam.position.z = tall ? 25 : 20;
    cam.lookAt(0, tall ? 1.2 : -1.3, 0);
  });
  return null;
}

const FLOOR = 46;

/** A sea of cloud far below, so the islands read as floating. */
function CloudFloor() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < FLOOR; i++) {
      const a = i * 2.399963;
      const r = 9 + Math.sqrt(i) * 8.5;
      const s = 1.9 + ((i * 13) % 7) * 0.42;
      dummy.position.set(Math.cos(a) * r, -15 - ((i * 5) % 4) * 0.9, Math.sin(a) * r - 16);
      dummy.scale.set(s * 1.7, s * 0.42, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, c.set(i % 3 === 0 ? "#5F45A6" : i % 3 === 1 ? "#553D99" : "#6C50B4"));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, FLOOR]}>
      <sphereGeometry args={[1, 14, 10]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}

function Slot({
  index,
  count,
  angle,
  children,
  selected,
}: {
  index: number;
  count: number;
  angle: React.RefObject<number>;
  selected: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const step = (Math.PI * 2) / Math.max(count, MIN_SLOTS);
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const a = index * step + (angle.current ?? 0);
    g.position.set(
      Math.sin(a) * RADIUS,
      // Islands further round the ring sit lower, clear of the top bar.
      Math.sin(clock.elapsedTime * 0.7 + index * 1.3) * 0.14 - (1 - Math.cos(a)) * 3.6,
      Math.cos(a) * RADIUS - RADIUS,
    );
    const s = THREE.MathUtils.damp(g.scale.x, selected ? 1 : 0.82, 5, dt);
    g.scale.setScalar(s);
  });
  return <group ref={ref}>{children}</group>;
}

function Ring({
  matches,
  selectedId,
  held,
  fonts,
  now,
}: {
  matches: Match[];
  selectedId: string | null;
  held: Record<string, SideKey[]>;
  fonts: ScreenFonts | null;
  now: number;
}) {
  const bursts = useLive((s) => s.bursts);
  const select = useUI((s) => s.select);
  const angle = useRef(0);
  const count = matches.length;
  const step = (Math.PI * 2) / Math.max(count, MIN_SLOTS);
  const sel = Math.max(0, matches.findIndex((m) => m.id === selectedId));

  useFrame((_, dt) => {
    // Turn the short way round.
    let want = -sel * step;
    const full = Math.PI * 2;
    while (want - angle.current > Math.PI) want -= full;
    while (want - angle.current < -Math.PI) want += full;
    angle.current = THREE.MathUtils.damp(angle.current, want, 3.2, dt);
  });

  return (
    <>
      {matches.map((m, i) => (
        <Slot key={m.id} index={i} count={count} angle={angle} selected={m.id === selectedId}>
          <Island
            match={m}
            selected={m.id === selectedId}
            held={held[m.id] ?? []}
            burst={bursts[m.id] ?? 0}
            fonts={fonts}
            sub={
              m.live
                ? m.score?.clock || "Live"
                : kickoff(m.beginAt, now).replace(/^Starts (in )?/, "")
            }
            onSelect={() => select(m.id)}
          />
        </Slot>
      ))}
    </>
  );
}

/** Canvas text needs the web fonts loaded first, or it paints in a fallback. */
function useScreenFonts(): ScreenFonts | null {
  const [fonts, setFonts] = useState<ScreenFonts | null>(null);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const wide = css.getPropertyValue("--font-archivo").trim() || "sans-serif";
    const led = css.getPropertyValue("--font-doto").trim() || "monospace";
    Promise.all([
      document.fonts.load(`italic 900 76px ${wide}`),
      document.fonts.load(`900 150px ${led}`),
    ])
      .catch(() => null)
      .then(() => setFonts({ wide, led }));
  }, []);
  return fonts;
}

export function World({ seats }: { seats: Seat[] }) {
  const board = useLive((s) => s.board);
  const matches = useMemo(() => board?.matches ?? [], [board]);
  const selectedId = useUI((s) => s.selectedId);
  const fonts = useScreenFonts();
  const now = useNow();

  const held = useMemo(() => {
    const out: Record<string, SideKey[]> = {};
    for (const seat of seats) {
      if (seat.settled) continue;
      const match = matches.find((m) => m.id === seat.matchId);
      const side = match?.sides.find((s) => s.marketId === seat.marketId);
      if (match && side) (out[match.id] ??= []).push(side.key);
    }
    return out;
  }, [seats, matches]);

  return (
    <Canvas
      flat
      dpr={[1, 2]}
      camera={{ fov: 34, position: [0, 9.2, 20], near: 0.1, far: 220 }}
      onPointerMissed={() => {
        document.body.style.cursor = "";
      }}
    >
      <fog attach="fog" args={[FOG, 24, 62]} />
      <Rig />
      <Sky />
      <Clouds />
      <CloudFloor />
      <hemisphereLight args={["#C9C4FF", "#3A2260", 1.5]} />
      <directionalLight position={[-7, 12, 9]} intensity={2.4} color="#FFE9C4" />
      <Ring matches={matches} selectedId={selectedId} held={held} fonts={fonts} now={now} />
    </Canvas>
  );
}
