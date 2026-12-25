'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuildingFootprint, FloodResult, ResponseAsset, RoadEdge, RoadNode, RouteResult } from './lib/simulationTypes';
import { GRID_CELL_SIZE } from './lib/floodModel';
import { geographicOffsetToScene, extractBoundaryRings } from './lib/coordinateTransform';

type SceneMode = 'simulation' | 'live';

export interface LiveSceneFocus {
  id: string;
  label: string;
  lat: number;
  lng: number;
  boundaryGeoJson: string | null;
}

interface ResqverseSceneProps {
  mode: SceneMode;
  flood: FloodResult;
  nodes: RoadNode[];
  edges: RoadEdge[];
  closedRoadIds: ReadonlySet<string>;
  buildings: BuildingFootprint[];
  assets: ResponseAsset[];
  selectedAssetId: string;
  baselineRoute: RouteResult | null;
  safeRoute: RouteResult | null;
  showFlood: boolean;
  showRoads: boolean;
  showAssets: boolean;
  showRoutes: boolean;
  showBuildings: boolean;
  liveFocus: LiveSceneFocus | null;
  onSelectAsset: (assetId: string) => void;
}

interface Vec3 { x: number; y: number; z: number }
type BatchName = 'ground' | 'river' | 'roads' | 'closedRoads' | 'buildings' | 'assets' | 'baseline' | 'safe' | 'flood' | 'boundary' | 'marker';
type Batches = Record<BatchName, number[]>;

const PALETTE: Record<BatchName, [number, number, number, number]> = {
  ground: [0.105, 0.17, 0.19, 1],
  river: [0.035, 0.29, 0.38, 1],
  roads: [0.31, 0.39, 0.43, 1],
  closedRoads: [0.93, 0.39, 0.29, 1],
  buildings: [0.34, 0.43, 0.48, 1],
  assets: [0.18, 0.82, 0.62, 1],
  baseline: [0.95, 0.52, 0.31, 0.95],
  safe: [0.16, 0.82, 0.88, 1],
  flood: [0.06, 0.48, 0.82, 0.42],
  boundary: [0.95, 0.69, 0.24, 1],
  marker: [0.98, 0.36, 0.24, 1],
};

function emptyBatches(): Batches {
  return { ground: [], river: [], roads: [], closedRoads: [], buildings: [], assets: [], baseline: [], safe: [], flood: [], boundary: [], marker: [] };
}

function pushTriangle(batch: number[], a: Vec3, b: Vec3, c: Vec3) {
  batch.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function pushQuad(batch: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  pushTriangle(batch, a, b, c);
  pushTriangle(batch, a, c, d);
}

function box(batch: number[], x: number, y: number, z: number, width: number, height: number, depth: number) {
  const x0 = x - width / 2; const x1 = x + width / 2;
  const y0 = y; const y1 = y + height;
  const z0 = z - depth / 2; const z1 = z + depth / 2;
  const p000 = { x: x0, y: y0, z: z0 }; const p100 = { x: x1, y: y0, z: z0 };
  const p110 = { x: x1, y: y1, z: z0 }; const p010 = { x: x0, y: y1, z: z0 };
  const p001 = { x: x0, y: y0, z: z1 }; const p101 = { x: x1, y: y0, z: z1 };
  const p111 = { x: x1, y: y1, z: z1 }; const p011 = { x: x0, y: y1, z: z1 };
  pushQuad(batch, p000, p100, p110, p010);
  pushQuad(batch, p101, p001, p011, p111);
  pushQuad(batch, p001, p000, p010, p011);
  pushQuad(batch, p100, p101, p111, p110);
  pushQuad(batch, p010, p110, p111, p011);
  pushQuad(batch, p001, p101, p100, p000);
}

function flatTile(batch: number[], x: number, z: number, size: number, y: number) {
  const half = size / 2;
  pushQuad(batch,
    { x: x - half, y, z: z - half },
    { x: x + half, y, z: z - half },
    { x: x + half, y, z: z + half },
    { x: x - half, y, z: z + half }
  );
}

function roadStrip(batch: number[], from: RoadNode, to: RoadNode, width: number, y: number) {
  const dx = to.x - from.x; const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  const px = (-dz / length) * width / 2; const pz = (dx / length) * width / 2;
  pushQuad(batch,
    { x: from.x + px, y, z: from.z + pz },
    { x: to.x + px, y, z: to.z + pz },
    { x: to.x - px, y, z: to.z - pz },
    { x: from.x - px, y, z: from.z - pz }
  );
}

function addRoute(batch: number[], route: RouteResult | null, nodeMap: Map<string, RoadNode>) {
  if (!route?.found) return;
  const nodeIds = route.nodeIds;
  for (let i = 0; i < nodeIds.length - 1; i += 1) {
    const from = nodeMap.get(nodeIds[i]); const to = nodeMap.get(nodeIds[i + 1]);
    if (from && to) roadStrip(batch, from, to, 0.18, 0.62);
  }
  // Distinguish a route's start and end with small vertical markers.
  const start = nodeMap.get(nodeIds[0]); const end = nodeMap.get(nodeIds[nodeIds.length - 1]);
  if (start) box(batch, start.x, 0.28, start.z, 0.34, 0.42, 0.34);
  if (end) box(batch, end.x, 0.28, end.z, 0.44, 0.7, 0.44);
}

function createSceneBatches(props: ResqverseSceneProps): Batches {
  const batches = emptyBatches();
  if (props.mode === 'live') {
    // Live mode deliberately renders no synthetic terrain, streets or assets.
    // The grid is a coordinate reference only; the point/boundary are real API data.
    for (let i = -8; i <= 8; i += 1) {
      roadStrip(batches.ground,
        { id: 'a', label: 'a', kind: 'intersection', x: i * 1.3, z: -10 },
        { id: 'b', label: 'b', kind: 'intersection', x: i * 1.3, z: 10 }, 0.012, 0.005);
      roadStrip(batches.ground,
        { id: 'a', label: 'a', kind: 'intersection', x: -10, z: i * 1.3 },
        { id: 'b', label: 'b', kind: 'intersection', x: 10, z: i * 1.3 }, 0.012, 0.005);
    }
    if (props.liveFocus) {
      box(batches.marker, 0, 0.12, 0, 0.7, 1.15, 0.7);
      const rings = extractBoundaryRings(props.liveFocus.boundaryGeoJson);
      rings.forEach((ring) => {
        const points = ring.map((point) => geographicOffsetToScene(point, { lat: props.liveFocus!.lat, lng: props.liveFocus!.lng }));
        for (let i = 0; i < points.length; i += 1) {
          const [x1, z1] = points[i]; const [x2, z2] = points[(i + 1) % points.length];
          const a = { id: 'a', label: 'a', kind: 'intersection' as const, x: x1, z: z1 };
          const b = { id: 'b', label: 'b', kind: 'intersection' as const, x: x2, z: z2 };
          roadStrip(batches.boundary, a, b, 0.12, 0.2);
        }
      });
    }
    return batches;
  }

  // Terrain cells are a deliberately simplified procedural height-field.
  props.flood.cells.forEach((cell) => {
    flatTile(batches.ground, cell.x, cell.z, GRID_CELL_SIZE * 0.98, 0.02 + cell.elevation * 0.055);
    if (cell.riverSource) flatTile(batches.river, cell.x, cell.z, GRID_CELL_SIZE, 0.105);
    if (props.showFlood && cell.inundated && !cell.riverSource) {
      flatTile(batches.flood, cell.x, cell.z, GRID_CELL_SIZE * 0.98, 0.11 + props.flood.waterLevel * 0.025);
    }
  });

  const nodeMap = new Map(props.nodes.map((node) => [node.id, node]));
  if (props.showRoads) {
    props.edges.forEach((edge) => {
      const from = nodeMap.get(edge.from); const to = nodeMap.get(edge.to);
      if (!from || !to) return;
      roadStrip(props.closedRoadIds.has(edge.id) ? batches.closedRoads : batches.roads, from, to, props.closedRoadIds.has(edge.id) ? 0.32 : 0.24, 0.23);
    });
    props.nodes.forEach((node) => box(batches.roads, node.x, 0.24, node.z, 0.22, 0.08, 0.22));
  }

  if (props.showBuildings) {
    props.buildings.forEach((building) => {
      const isAffected = props.flood.cells.some((cell) => cell.inundated && Math.hypot(cell.x - building.x, cell.z - building.z) < GRID_CELL_SIZE * 0.75);
      box(batches.buildings, building.x, 0.19, building.z, building.width, building.height, building.depth);
      if (isAffected) box(batches.marker, building.x, 0.2 + building.height, building.z, 0.09, 0.12, 0.09);
    });
  }

  if (props.showAssets) {
    props.assets.forEach((asset) => {
      const node = nodeMap.get(asset.nodeId);
      if (!node) return;
      const chosen = asset.id === props.selectedAssetId;
      const scale = chosen ? 1.16 : 1;
      if (asset.type === 'Rescue boat') {
        box(batches.assets, node.x, 0.28, node.z, 0.86 * scale, 0.18, 0.46 * scale);
        box(batches.assets, node.x, 0.46, node.z, 0.34 * scale, 0.22, 0.32 * scale);
      } else if (asset.type === 'Ambulance') {
        box(batches.assets, node.x, 0.28, node.z, 0.62 * scale, 0.32, 0.88 * scale);
        box(batches.assets, node.x, 0.60, node.z - 0.16, 0.52 * scale, 0.19, 0.38 * scale);
        box(batches.assets, node.x, 0.83, node.z - 0.16, 0.12, 0.08, 0.28);
      } else {
        box(batches.assets, node.x, 0.28, node.z, 0.68 * scale, 0.35, 0.58 * scale);
        box(batches.assets, node.x, 0.63, node.z, 0.56 * scale, 0.24, 0.48 * scale);
      }
      if (chosen) box(batches.assets, node.x, 0.92, node.z, 0.11, 0.28, 0.11);
    });
  }

  if (props.showRoutes) {
    addRoute(batches.baseline, props.baselineRoute, nodeMap);
    addRoute(batches.safe, props.safeRoute, nodeMap);
  }
  return batches;
}

function normalize3(v: [number, number, number]): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: [number, number, number], b: [number, number, number]): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect; out[5] = f;
  out[10] = (far + near) / (near - far); out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function lookAt(eye: [number, number, number], target: [number, number, number]): Float32Array {
  const z = normalize3([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = normalize3(cross([0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

function multiply4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] = a[row] * b[col * 4]
        + a[4 + row] * b[col * 4 + 1]
        + a[8 + row] * b[col * 4 + 2]
        + a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function project(point: [number, number, number], matrix: Float32Array, width: number, height: number): [number, number] | null {
  const x = point[0], y = point[1], z = point[2];
  const cx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const cy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const cz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
  const cw = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (cw <= 0) return null;
  return [(cx / cw * 0.5 + 0.5) * width, (1 - (cy / cw * 0.5 + 0.5)) * height + cz * 0];
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vertex || !fragment) throw new Error('Unable to allocate WebGL shaders');
  gl.shaderSource(vertex, `attribute vec3 aPosition; uniform mat4 uMatrix; varying float vHeight; void main(){ gl_Position=uMatrix*vec4(aPosition,1.0); vHeight=clamp(0.78+aPosition.y*0.035,0.72,1.08); }`);
  gl.shaderSource(fragment, `precision mediump float; uniform vec4 uColor; varying float vHeight; void main(){ gl_FragColor=vec4(uColor.rgb*vHeight,uColor.a); }`);
  gl.compileShader(vertex); gl.compileShader(fragment);
  if (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(vertex) || 'Vertex shader compilation failed');
  if (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fragment) || 'Fragment shader compilation failed');
  const program = gl.createProgram();
  if (!program) throw new Error('Unable to allocate WebGL program');
  gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'WebGL program link failed');
  gl.deleteShader(vertex); gl.deleteShader(fragment);
  return program;
}

export default function ResqverseScene(props: ResqverseSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const scenePropsRef = useRef(props);
  const drawRef = useRef<(() => void) | null>(null);
  const onSelectAssetRef = useRef(props.onSelectAsset);
  scenePropsRef.current = props;
  onSelectAssetRef.current = props.onSelectAsset;

  const assetPositions = useMemo(() => new Map(props.assets.map((asset) => {
    const node = props.nodes.find((item) => item.id === asset.nodeId);
    return [asset.id, node ? [node.x, 0.85, node.z] as [number, number, number] : [0, 0, 0] as [number, number, number]] as const;
  })), [props.assets, props.nodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      gl = null;
    }
    if (!gl) {
      setWebglError('WebGL is unavailable in this browser or device. The scenario controls and calculated metrics remain available below.');
      return;
    }
    setWebglError(null);

    let program: WebGLProgram;
    try { program = createProgram(gl); }
    catch (error) {
      setWebglError(error instanceof Error ? error.message : 'The 3D renderer could not start.');
      return;
    }
    const positionLocation = gl.getAttribLocation(program, 'aPosition');
    const matrixLocation = gl.getUniformLocation(program, 'uMatrix');
    const colorLocation = gl.getUniformLocation(program, 'uColor');
    const buffer = gl.createBuffer();
    if (!buffer || !matrixLocation || !colorLocation) {
      setWebglError('The 3D renderer could not allocate its drawing resources.');
      gl.deleteProgram(program);
      return;
    }

    const camera = { angle: 0.72, pitch: 0.96, distance: 30, targetX: 0, targetZ: 0 };
    let activePointer: number | null = null;
    let lastX = 0; let lastY = 0; let didMove = false;
    let lastMatrix: Float32Array = new Float32Array(16);

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.8);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width * dpr));
      const height = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      gl!.viewport(0, 0, width, height);
      gl!.clearColor(0.025, 0.052, 0.073, 1);
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
      gl!.enable(gl!.DEPTH_TEST);
      gl!.depthFunc(gl!.LEQUAL);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);
      const horizontal = camera.distance * Math.sin(camera.pitch);
      const eye: [number, number, number] = [
        camera.targetX + Math.cos(camera.angle) * horizontal,
        camera.distance * Math.cos(camera.pitch),
        camera.targetZ + Math.sin(camera.angle) * horizontal,
      ];
      const projection = perspective(0.72, width / height, 0.1, 150);
      const view = lookAt(eye, [camera.targetX, 0, camera.targetZ]);
      const matrix = multiply4(projection, view);
      lastMatrix = matrix;
      const batches = createSceneBatches(scenePropsRef.current);
      gl!.useProgram(program);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
      gl!.enableVertexAttribArray(positionLocation);
      gl!.vertexAttribPointer(positionLocation, 3, gl!.FLOAT, false, 0, 0);

      const order: BatchName[] = ['ground', 'river', 'roads', 'closedRoads', 'buildings', 'assets', 'baseline', 'safe', 'boundary', 'marker', 'flood'];
      order.forEach((name) => {
        const positions = batches[name];
        if (!positions.length) return;
        gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(positions), gl!.DYNAMIC_DRAW);
        const color = name === 'assets'
          ? [0.16, 0.82, 0.62, 1]
          : name === 'buildings' && scenePropsRef.current.flood.inundatedCount > 0
            ? [0.34, 0.43, 0.48, 1]
            : PALETTE[name];
        gl!.uniformMatrix4fv(matrixLocation, false, matrix);
        gl!.uniform4fv(colorLocation, color);
        if (name === 'flood') gl!.depthMask(false);
        gl!.drawArrays(gl!.TRIANGLES, 0, positions.length / 3);
        if (name === 'flood') gl!.depthMask(true);
      });
    };
    drawRef.current = draw;
    draw();

    const resizeObserver = new ResizeObserver(draw);
    resizeObserver.observe(canvas);
    const pointerDown = (event: PointerEvent) => {
      activePointer = event.pointerId; lastX = event.clientX; lastY = event.clientY; didMove = false;
      canvas.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return;
      const dx = event.clientX - lastX; const dy = event.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) didMove = true;
      if (event.shiftKey || event.buttons === 2) {
        camera.targetX -= dx * camera.distance * 0.0014;
        camera.targetZ += dy * camera.distance * 0.0014;
      } else {
        camera.angle -= dx * 0.006;
        camera.pitch = Math.max(0.42, Math.min(1.28, camera.pitch + dy * 0.004));
      }
      lastX = event.clientX; lastY = event.clientY; draw();
    };
    const pointerUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return;
      if (!didMove && scenePropsRef.current.mode === 'simulation' && scenePropsRef.current.showAssets) {
        const rect = canvas.getBoundingClientRect();
        const clickX = event.clientX - rect.left; const clickY = event.clientY - rect.top;
        let closest: string | null = null; let closestDistance = 30;
        assetPositions.forEach((position, id) => {
          const projected = project(position, lastMatrix, rect.width, rect.height);
          if (!projected) return;
          const distance = Math.hypot(projected[0] - clickX, projected[1] - clickY);
          if (distance < closestDistance) { closestDistance = distance; closest = id; }
        });
        if (closest) onSelectAssetRef.current(closest);
      }
      activePointer = null;
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      camera.distance = Math.max(17, Math.min(56, camera.distance * (event.deltaY > 0 ? 1.08 : 0.92)));
      draw();
    };
    const contextMenu = (event: MouseEvent) => event.preventDefault();
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', contextMenu);

    const handleReset = () => { camera.angle = 0.72; camera.pitch = 0.96; camera.distance = 30; camera.targetX = 0; camera.targetZ = 0; draw(); };
    canvas.addEventListener('resqverse-reset-camera', handleReset as EventListener);

    return () => {
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', contextMenu);
      canvas.removeEventListener('resqverse-reset-camera', handleReset as EventListener);
      gl!.deleteBuffer(buffer);
      gl!.deleteProgram(program);
      drawRef.current = null;
    };
    // Canvas renderer lifecycle is intentionally mounted once; current props are read from a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { drawRef.current?.(); }, [props]);

  const resetCamera = useCallback(() => {
    canvasRef.current?.dispatchEvent(new Event('resqverse-reset-camera'));
  }, []);

  return (
    <div className="relative h-full min-h-[360px] w-full overflow-hidden rounded-xl border border-white/10 bg-[#07111a]">
      <canvas
        ref={canvasRef}
        className="h-full min-h-[360px] w-full cursor-grab touch-none active:cursor-grabbing"
        aria-label={props.mode === 'simulation' ? 'Interactive 3D synthetic flood-response district. Drag to orbit, shift-drag to pan, scroll to zoom.' : 'Interactive 3D event focus view using the selected INDRAM event coordinates and any supplied boundary geometry.'}
      />
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07111a]/95 p-6 text-center">
          <div className="max-w-sm">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10 text-amber-300">!</div>
            <p className="text-sm font-semibold text-white">3D view unavailable</p>
            <p className="mt-2 text-xs leading-5 text-slate-400">{webglError}</p>
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        <span className="rounded-md border border-white/10 bg-slate-950/75 px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] text-slate-200">
          {props.mode === 'simulation' ? 'PROCEDURAL DISTRICT · 3D' : 'LIVE EVENT COORDINATE FRAME'}
        </span>
        {props.mode === 'simulation' && <span className="rounded-md border border-cyan-300/20 bg-cyan-950/70 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-cyan-200">SYNTHETIC TERRAIN</span>}
      </div>
      {props.mode === 'simulation' && <div className="pointer-events-none absolute bottom-3 right-3 flex flex-wrap justify-end gap-2 rounded-md border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-[9px] text-slate-300"><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-sky-400" />Flooded</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-orange-400" />Closed road</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Response unit</span></div>}
      <div className="absolute bottom-3 left-3 rounded-md border border-white/10 bg-slate-950/75 px-2.5 py-1.5 text-[10px] text-slate-400">
        Drag to orbit <span className="mx-1 text-slate-600">·</span> Shift-drag to pan <span className="mx-1 text-slate-600">·</span> Scroll to zoom
      </div>
      <button onClick={resetCamera} className="absolute right-3 top-3 rounded-md border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400">Reset camera</button>
    </div>
  );
}
