"use client";

import { Outlines } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { momentum } from "@/lib/board";
import type { Match, SideKey, Sport } from "@/lib/types";
import { paintField, paintScreen, type ScreenFonts } from "./paint";

const INK = "#0A0920";
const YOURS = "#FFD23F";
const FIELD_W = 6.4;
const FIELD_D = 3.8;
const TOP = 0.25;

let grad: THREE.DataTexture | null = null;
function gradient() {
  if (!grad) {
    grad = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
    grad.minFilter = grad.magFilter = THREE.NearestFilter;
    grad.generateMipmaps = false;
    grad.needsUpdate = true;
  }
  return grad;
}

function Toon({ color, emissive }: { color: string; emissive?: string }) {
  return (
    <meshToonMaterial
      color={color}
      gradientMap={gradient()}
      emissive={emissive ?? "#000000"}
      emissiveIntensity={emissive ? 1 : 0}
    />
  );
}

/** Repaints only when `key` changes; `paint` is read at that moment. */
function useCanvasTexture(paint: () => HTMLCanvasElement, key: string) {
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(paint());
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

/** Share of each side's price, so the three always add up to one. */
function shares(m: Match): Record<SideKey, number> {
  const out: Record<SideKey, number> = { home: 0, draw: 0, away: 0 };
  const total = m.sides.reduce((sum, s) => sum + (s.ask ?? 0), 0);
  if (total === 0) return { home: 0.5, draw: 0, away: 0.5 };
  for (const s of m.sides) out[s.key] = (s.ask ?? 0) / total;
  return out;
}

const ROWS = 3;
const PER_ROW = 18;

/** The far stand. Each fan wears the colour of a side, in proportion to its
    price, so the crowd itself shows who the market backs. */
function Crowd({ match, live }: { match: Match; live: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const share = shares(match);
  const home = match.sides[0].color;
  const away = match.sides[match.sides.length - 1].color;

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const c = new THREE.Color();
    const nHome = Math.round(PER_ROW * share.home);
    const nDraw = Math.round(PER_ROW * share.draw);
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < PER_ROW; i++) {
        const base = i < nHome ? home : i < nHome + nDraw ? "#D8D5F0" : away;
        c.set(base).offsetHSL(0, 0, ((i * 7 + r * 3) % 5) * 0.025 - 0.05);
        mesh.setColorAt(r * PER_ROW + i, c);
      }
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [share.home, share.draw, home, away]);

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < PER_ROW; i++) {
        const n = r * PER_ROW + i;
        const hop = live ? Math.abs(Math.sin(t * 3.4 + n * 1.9)) * 0.09 : 0;
        dummy.position.set(
          -2.72 + i * 0.32,
          TOP + 0.36 + r * 0.3 + hop,
          -FIELD_D / 2 - 0.42 - r * 0.3,
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, ROWS * PER_ROW]}>
      <sphereGeometry args={[0.115, 10, 8]} />
      <meshToonMaterial gradientMap={gradient()} />
    </instancedMesh>
  );
}

function Stand({
  color,
  position,
  rotation = 0,
  width,
}: {
  color: string;
  position: [number, number, number];
  rotation?: number;
  width: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[0, 1, 2].map((r) => (
        <mesh key={r} position={[0, 0.15 + r * 0.3, -r * 0.3]}>
          <boxGeometry args={[width, 0.3, 0.3]} />
          <Toon color={color} />
          {r === 2 && <Outlines thickness={0.03} color={INK} />}
        </mesh>
      ))}
    </group>
  );
}

const SQUAD: Record<Sport, number> = {
  soccer: 5,
  basketball: 4,
  tennis: 1,
  football: 5,
  hockey: 4,
  other: 3,
};

function Pawns({
  color,
  side,
  count,
  ballX,
  live,
}: {
  color: string;
  side: -1 | 1;
  count: number;
  ballX: React.RefObject<number>;
  live: boolean;
}) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const base = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: side * (0.7 + (i % 3) * 0.75 + (count === 1 ? 1.3 : 0)),
        z: count === 1 ? 0 : -1.3 + ((i * 2.6) / Math.max(1, count - 1)),
        phase: i * 1.7 + (side > 0 ? 3 : 0),
      })),
    [count, side],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    base.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const drift = live ? 1 : 0.25;
      g.position.x = THREE.MathUtils.clamp(
        b.x + (ballX.current ?? 0) * 0.45 + Math.sin(t * 0.9 + b.phase) * 0.35 * drift,
        -2.9,
        2.9,
      );
      g.position.z = b.z + Math.cos(t * 0.7 + b.phase * 1.3) * 0.3 * drift;
      g.position.y = TOP + 0.02 + (live ? Math.abs(Math.sin(t * 5 + b.phase)) * 0.05 : 0);
    });
  });
  return (
    <>
      {base.map((_, i) => (
        <group
          key={i}
          ref={(g) => {
            refs.current[i] = g;
          }}
        >
          <mesh position={[0, 0.22, 0]}>
            <capsuleGeometry args={[0.11, 0.2, 4, 10]} />
            <Toon color={color} />
            <Outlines thickness={0.022} color={INK} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.1, 12, 10]} />
            <Toon color="#FFE3C2" />
          </mesh>
        </group>
      ))}
    </>
  );
}

const BALL: Record<Sport, string> = {
  soccer: "#FFF8E7",
  basketball: "#F0782C",
  tennis: "#D7F23A",
  football: "#8A4B2A",
  hockey: "#20203A",
  other: "#FFF8E7",
};

function Flag({ position }: { position: [number, number, number] }) {
  const cloth = useRef<THREE.Mesh>(null);
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.95, -0.26);
    s.lineTo(0, -0.52);
    s.closePath();
    return s;
  }, []);
  useFrame(({ clock }) => {
    if (cloth.current) {
      cloth.current.rotation.y = Math.sin(clock.elapsedTime * 3.1 + position[0]) * 0.4;
    }
  });
  return (
    <group position={position}>
      <mesh position={[0, 1.15, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 2.3, 8]} />
        <Toon color="#FFF8E7" />
      </mesh>
      <mesh ref={cloth} position={[0.03, 2.28, 0]}>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial color={YOURS} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 2.34, 0]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshBasicMaterial color={YOURS} />
      </mesh>
    </group>
  );
}

const FLAG_AT: Record<SideKey, [number, number, number]> = {
  home: [-FIELD_W / 2 - 0.25, TOP, FIELD_D / 2 + 0.2],
  away: [FIELD_W / 2 + 0.25, TOP, FIELD_D / 2 + 0.2],
  draw: [0, TOP, FIELD_D / 2 + 0.55],
};

const SPARKS = 64;

/** Fireworks over the pitch when the score changes. */
function Burst({ trigger, colors }: { trigger: number; colors: string[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const state = useRef({ age: 99, v: [] as THREE.Vector3[], seen: trigger });

  useEffect(() => {
    if (trigger === state.current.seen) return;
    state.current.seen = trigger;
    state.current.age = 0;
    state.current.v = Array.from({ length: SPARKS }, (_, i) => {
      const a = (i / SPARKS) * Math.PI * 2 * 3;
      const up = 2.6 + ((i * 37) % 10) * 0.32;
      const out = 0.8 + ((i * 53) % 10) * 0.22;
      return new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out);
    });
    const mesh = ref.current;
    if (mesh) {
      const c = new THREE.Color();
      for (let i = 0; i < SPARKS; i++) mesh.setColorAt(i, c.set(colors[i % colors.length]));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [trigger, colors]);

  useFrame((_, dt) => {
    const mesh = ref.current;
    const s = state.current;
    if (!mesh) return;
    const active = s.age < 2.2;
    mesh.visible = active;
    if (!active) return;
    s.age += dt;
    const k = Math.max(0, 1 - s.age / 2.2);
    s.v.forEach((v, i) => {
      dummy.position.set(v.x * s.age, 1.2 + v.y * s.age - 2.4 * s.age * s.age, v.z * s.age);
      dummy.scale.setScalar(k * 1.2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, SPARKS]} visible={false}>
      <octahedronGeometry args={[0.11, 0]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}

export interface IslandProps {
  match: Match;
  selected: boolean;
  /** Sides you hold a seat on. */
  held: SideKey[];
  burst: number;
  fonts: ScreenFonts | null;
  sub: string;
  onSelect: () => void;
}

export function Island({ match, selected, held, burst, fonts, sub, onSelect }: IslandProps) {
  const home = match.sides[0];
  const away = match.sides[match.sides.length - 1];
  const live = match.live;
  const share = shares(match);

  const field = useCanvasTexture(
    () => paintField(match.sport, home.color, away.color),
    [match.sport, home.color, away.color].join("|"),
  );
  const screen = useCanvasTexture(
    () => paintScreen(match, fonts ?? { wide: "sans-serif", led: "monospace" }, sub),
    [match.score?.text, match.live, home.abbr, away.abbr, home.color, away.color, sub, fonts?.led].join("|"),
  );

  const ball = useRef<THREE.Mesh>(null);
  const ballX = useRef(0);
  const target = (momentum(match) - 0.5) * 2 * 2.5;

  useFrame(({ clock }, dt) => {
    ballX.current = THREE.MathUtils.damp(ballX.current, target, 2.5, dt);
    if (ball.current) {
      const t = clock.elapsedTime;
      const hop = Math.abs(Math.sin(t * (live ? 3.2 : 1.4)));
      ball.current.position.set(ballX.current, TOP + 0.3 + hop * (live ? 0.6 : 0.18), 0.2);
      ball.current.rotation.z = -t * 2;
    }
  });

  const boards = match.sides.map((s, i) => {
    const before = match.sides.slice(0, i).reduce((sum, p) => sum + share[p.key], 0);
    const w = FIELD_W * share[s.key];
    return { key: s.key, color: s.color, w, x: -FIELD_W / 2 + FIELD_W * before + w / 2 };
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect();
  };
  const burstColors = useMemo(() => [YOURS, home.color, away.color, "#FFF8E7"], [home.color, away.color]);

  return (
    <group
      onClick={click}
      onPointerOver={() => {
        if (!selected) document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      {/* The rock it floats on. */}
      <mesh position={[0, -1.95, 0]} scale={[1.2, 1, 0.86]}>
        <cylinderGeometry args={[3.7, 0.7, 3.3, 7]} />
        <meshToonMaterial color="#3B2F74" gradientMap={gradient()} />
        <Outlines thickness={0.05} color={INK} />
      </mesh>
      <mesh position={[0, 0, -0.35]}>
        <boxGeometry args={[8.6, 0.5, 6.6]} />
        <Toon color="#6A66BD" />
        <Outlines thickness={0.05} color={INK} />
      </mesh>

      <mesh position={[0, TOP + 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[FIELD_W, FIELD_D]} />
        <meshBasicMaterial map={field} />
      </mesh>

      {/* Stands: far side neutral, each end in its team's colour. */}
      <Stand color="#4A469C" position={[0, TOP, -FIELD_D / 2 - 0.35]} width={FIELD_W} />
      <Stand
        color={home.color}
        position={[-FIELD_W / 2 - 0.35, TOP, -0.2]}
        rotation={Math.PI / 2}
        width={FIELD_D - 0.6}
      />
      <Stand
        color={away.color}
        position={[FIELD_W / 2 + 0.35, TOP, -0.2]}
        rotation={-Math.PI / 2}
        width={FIELD_D - 0.6}
      />
      <Crowd match={match} live={live} />

      {/* Touchline boards, split by each side's share of the price. */}
      {boards.map((b) => (
        <mesh key={b.key} position={[b.x, TOP + 0.17, FIELD_D / 2 + 0.16]}>
          <boxGeometry args={[Math.max(0.02, b.w - 0.04), 0.3, 0.08]} />
          <meshBasicMaterial color={b.color} />
        </mesh>
      ))}

      {/* The big screen. */}
      <group position={[0, TOP + 2.25, -FIELD_D / 2 - 1.5]}>
        <mesh>
          <boxGeometry args={[3.5, 1.5, 0.22]} />
          <Toon color="#1C1A52" />
          <Outlines thickness={0.045} color={INK} />
        </mesh>
        <mesh position={[0, 0, 0.115]}>
          <planeGeometry args={[3.3, 1.29]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
        {[-1.2, 1.2].map((x) => (
          <mesh key={x} position={[x, -1.45, 0]}>
            <boxGeometry args={[0.14, 1.4, 0.14]} />
            <Toon color="#1C1A52" />
          </mesh>
        ))}
      </group>

      {/* Floodlights, lit while the match is on. */}
      {[
        [-FIELD_W / 2 - 0.5, FIELD_D / 2 + 0.3],
        [FIELD_W / 2 + 0.5, FIELD_D / 2 + 0.3],
        [-FIELD_W / 2 - 0.5, -FIELD_D / 2 - 1.5],
        [FIELD_W / 2 + 0.5, -FIELD_D / 2 - 1.5],
      ].map(([x, z], i) => (
        <group key={i} position={[x, TOP, z]}>
          <mesh position={[0, 1.6, 0]}>
            <cylinderGeometry args={[0.05, 0.07, 3.2, 8]} />
            <Toon color="#2A2766" />
          </mesh>
          <mesh position={[0, 3.25, 0]} rotation={[0.5 * Math.sign(z), 0, -0.35 * Math.sign(x)]}>
            <boxGeometry args={[0.5, 0.28, 0.12]} />
            <meshBasicMaterial color={live ? "#FFF4D6" : "#5B58A8"} />
          </mesh>
        </group>
      ))}

      <Pawns color={home.color} side={-1} count={SQUAD[match.sport]} ballX={ballX} live={live} />
      <Pawns color={away.color} side={1} count={SQUAD[match.sport]} ballX={ballX} live={live} />

      <mesh ref={ball}>
        <icosahedronGeometry args={[0.26, 1]} />
        <meshToonMaterial color={BALL[match.sport]} gradientMap={gradient()} />
        <Outlines thickness={0.03} color={INK} />
      </mesh>

      {held.map((k) => (
        <Flag key={k} position={FLAG_AT[k]} />
      ))}

      <Burst trigger={burst} colors={burstColors} />
    </group>
  );
}
