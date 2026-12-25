'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildingHeight, firstPosition, inBounds, localProjection, splitGeometry, type Geometry, type Layer, type PatnaAsset, type Position } from '../resqverse/lib/patna';
import { osmName } from '../resqverse/lib/road-viz';

export interface SceneOverlay {
  id: string;
  geometry: Geometry;
  color: string;
  selected?: boolean;
  weight?: number;
}

interface Props {
  asset: PatnaAsset;
  layers: ReadonlySet<Layer>;
  overlays: SceneOverlay[];
  view: '2d' | '3d';
  focus: { position?: Position; revision: number };
}

const colors = { ground: '#162632', water: '#17446b', waterLine: '#3782a6', parks: '#21423c',
  street: '#758997', mainRoad: '#aebbba', bridge: '#dbaf73', roof: '#a5bbc3', facade: '#537487',
  footprint: '#7299a8', facility: '#73f1ce', rail: '#b786a6' };
const mainRoad = /^(motorway|trunk|primary|secondary|tertiary)/;
const buildingDisplayScale = 5;

function mapExtent(asset: PatnaAsset) {
  const project = localProjection(asset.manifest.origin).forward;
  const [west, south, east, north] = asset.manifest.bounds;
  const [left, top] = project([west, north]);
  const [right, bottom] = project([east, south]);
  return { project, left, top, right, bottom, width: right - left, depth: bottom - top };
}

function roadStyle(highway = '') {
  if (mainRoad.test(highway)) return { color: colors.mainRoad, width: /^(trunk|motorway)/.test(highway) ? 17 : 12 };
  return { color: colors.street, width: /footway|steps|path/.test(highway) ? 2 : 5 };
}

function shapeOf([outer, ...holes]: Position[][], project: ReturnType<typeof mapExtent>['project']) {
  const vertices = (ring: Position[]) => ring.map((position) => {
    const [x, z] = project(position);
    return new THREE.Vector2(x, -z);
  });
  const shape = new THREE.Shape(vertices(outer));
  shape.holes = holes.map((ring) => new THREE.Path(vertices(ring)));
  return shape;
}

function polygonMesh(rings: Position[][], project: ReturnType<typeof mapExtent>['project'], elevation: number, height?: number) {
  const shape = shapeOf(rings, project);
  const mesh = height ? new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
  mesh.rotateX(-Math.PI / 2);
  mesh.translate(0, elevation, 0);
  mesh.clearGroups();
  return mesh;
}

function buildingMesh(polygon: Position[][], project: ReturnType<typeof mapExtent>['project'], metres: number) {
  const geometry = polygonMesh(polygon, project, 2, metres * buildingDisplayScale);
  const normals = geometry.getAttribute('normal');
  const vertexColors = new Float32Array(normals.count * 3);
  const roof = new THREE.Color(colors.roof);
  const facade = new THREE.Color(colors.facade);
  for (let index = 0; index < normals.count; index += 1) {
    (normals.getY(index) > 0.5 ? roof : facade).toArray(vertexColors, index * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(vertexColors, 3));
  return geometry;
}

function ribbon(points: Position[], project: ReturnType<typeof mapExtent>['project'], width: number, elevation: number) {
  const coordinates = points.map(project);
  const vertices: number[] = [];
  for (let i = 1; i < coordinates.length; i += 1) {
    const [ax, az] = coordinates[i - 1];
    const [bx, bz] = coordinates[i];
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.hypot(dx, dz);
    if (!length) continue;
    const x = -dz * width / (2 * length);
    const z = dx * width / (2 * length);
    vertices.push(ax + x, elevation, az + z, ax - x, elevation, az - z, bx + x, elevation, bz + z,
      ax - x, elevation, az - z, bx - x, elevation, bz - z, bx + x, elevation, bz + z);
  }
  if (!vertices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function pack(group: THREE.Group, parts: THREE.BufferGeometry[], material: THREE.Material) {
  if (parts.length) {
    const mixedIndices = parts.some((part) => part.index) && parts.some((part) => !part.index);
    const compatible = mixedIndices ? parts.map((part) => part.index ? part.toNonIndexed() : part) : parts;
    const geometry = mergeGeometries(compatible);
    if (geometry) group.add(new THREE.Mesh(geometry, material));
    else material.dispose();
    new Set([...parts, ...compatible]).forEach((part) => part.dispose());
  } else material.dispose();
}

function material(color: string, clippingPlanes: THREE.Plane[], opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, clippingPlanes, side: THREE.DoubleSide, transparent: opacity < 1,
    opacity, depthWrite: opacity === 1 });
}

function release(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      (Array.isArray(child.material) ? child.material : [child.material]).forEach((item) => item.dispose());
    }
  });
  object.clear();
}

function buildLayers(asset: PatnaAsset, extent: ReturnType<typeof mapExtent>, planes: THREE.Plane[]) {
  const groups = {} as Record<Layer, THREE.Group>;
  for (const layer of Object.keys(asset.layers) as Layer[]) {
    const group = new THREE.Group();
    groups[layer] = group;
    const primary: THREE.BufferGeometry[] = [];
    const secondary: THREE.BufferGeometry[] = [];
    for (const feature of asset.layers[layer]) {
      const { lines, polygons } = splitGeometry(feature.geometry);
      if (layer === 'facilities') {
        const position = firstPosition(feature.geometry);
        if (!position || !inBounds(position, asset.manifest.bounds)) continue;
        const [x, z] = extent.project(position);
        const pin = new THREE.BoxGeometry(22, 28, 22);
        pin.translate(x, 35, z);
        primary.push(pin);
        continue;
      }
      for (const polygon of polygons) {
        primary.push(layer === 'buildings' ? buildingMesh(polygon, extent.project, buildingHeight(feature.tags).metres) :
          polygonMesh(polygon, extent.project, layer === 'water' ? 1 : 2));
      }
      for (const line of lines) {
        if (layer === 'roads' && feature.tags.bridge && feature.tags.bridge !== 'no') continue;
        const major = mainRoad.test(feature.tags.highway ?? '');
        const width = layer === 'roads' ? roadStyle(feature.tags.highway).width : layer === 'bridges' ? (major ? 20 : 9) : 5;
        const part = ribbon(line, extent.project, width, layer === 'bridges' ? 12 : layer === 'water' ? 2 : 4);
        if (part) (layer === 'water' || layer === 'roads' && major ? secondary : primary).push(part);
      }
    }
    const base = { roads: colors.street, bridges: colors.bridge, water: colors.water, buildings: colors.roof,
      facilities: colors.facility, rail: colors.rail, parks: colors.parks }[layer];
    pack(group, primary, layer === 'buildings' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, clippingPlanes: planes }) : material(base, planes));
    pack(group, secondary, material(layer === 'water' ? colors.waterLine : colors.mainRoad, planes));
  }
  return groups;
}

function drawOverlays(group: THREE.Group, overlays: SceneOverlay[], extent: ReturnType<typeof mapExtent>, asset: PatnaAsset, planes: THREE.Plane[]) {
  release(group);
  for (const overlay of overlays) {
    const { points, lines, polygons } = splitGeometry(overlay.geometry);
    const shapes: THREE.BufferGeometry[] = [];
    const paths: THREE.BufferGeometry[] = [];
    for (const point of points) {
      if (!inBounds(point, asset.manifest.bounds)) continue;
      const [x, z] = extent.project(point);
      const size = overlay.selected ? 78 : 44;
      const marker = new THREE.OctahedronGeometry(size);
      marker.translate(x, size + 24, z);
      shapes.push(marker);
    }
    for (const polygon of polygons) shapes.push(polygonMesh(polygon, extent.project, 16));
    for (const line of [...lines, ...polygons.flat()]) {
      const path = ribbon(line, extent.project, overlay.weight ?? (overlay.selected ? 20 : 10), 24);
      if (path) paths.push(path);
    }
    pack(group, shapes, material(overlay.color, planes, polygons.length ? 0.26 : 1));
    pack(group, paths, material(overlay.color, planes));
  }
}

function mapLabels(asset: PatnaAsset) {
  const candidates = [
    ['water', asset.layers.water.find((item) => item.tags.name === 'Ganga' && item.geometry.type === 'LineString')],
    ['parks', asset.layers.parks.find((item) => item.tags.name?.includes('Gandhi Maidan'))],
    ['facilities', asset.layers.facilities.find((item) => item.tags.name?.startsWith('Patna Medical College'))],
    ['bridges', asset.layers.bridges.find((item) => item.tags.name === 'JP Ganga Path' && firstPosition(item.geometry) && inBounds(firstPosition(item.geometry)!, asset.manifest.bounds))],
    ['facilities', asset.layers.facilities.find((item) => item.tags.name?.startsWith('Tripolia'))],
  ] as const;
  return candidates.flatMap(([layer, feature]) => {
    if (!feature) return [];
    const { points, lines, polygons } = splitGeometry(feature.geometry);
    const usable = (polygon: Position[]) => polygon.filter((point) => inBounds(point, asset.manifest.bounds));
    const pool = points.length ? points : usable(lines[0] ?? polygons[0]?.[0] ?? []);
    if (!pool.length) return [];
    const centre: Position = [pool.reduce((sum, point) => sum + point[0], 0) / pool.length,
      pool.reduce((sum, point) => sum + point[1], 0) / pool.length];
    const distance = (point: Position) => Math.hypot(point[0] - centre[0], point[1] - centre[1]);
    const position = layer === 'water' ? pool.reduce((closest, point) => distance(point) < distance(closest) ? point : closest) : centre;
    return [{ id: feature.id, label: osmName(feature), position, layer }];
  });
}

function City2D({ asset, layers, overlays, focus }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useMemo(() => mapLabels(asset), [asset]);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const { project, width, depth } = mapExtent(asset);
    const focal = focus.position ? project(focus.position) : [0, 0];
    const draw = () => {
      const pixelRatio = Math.min(2, window.devicePixelRatio);
      element.width = element.clientWidth * pixelRatio;
      element.height = element.clientHeight * pixelRatio;
      const scale = Math.min(element.width / width, element.height / depth) * (focus.position ? 2 : 0.92);
      function screen(point: Position): [number, number] {
        const [x, z] = project(point);
        return [element!.width / 2 + (x - focal[0]) * scale, element!.height / 2 + (z - focal[1]) * scale];
      }
      context.fillStyle = '#0a141d';
      context.fillRect(0, 0, element.width, element.height);
      const left = element.width / 2 + (-width / 2 - focal[0]) * scale;
      const top = element.height / 2 + (-depth / 2 - focal[1]) * scale;
      context.save();
      context.beginPath();
      context.rect(left, top, width * scale, depth * scale);
      context.clip();
      context.fillStyle = colors.ground;
      context.fillRect(left, top, width * scale, depth * scale);
      function drawGeometry(geometry: Geometry, color: string, weight: number, overlay = false) {
        const { points, lines, polygons } = splitGeometry(geometry);
        const trace = (line: Position[]) => line.forEach((point, index) => index ? context!.lineTo(...screen(point)) : context!.moveTo(...screen(point)));
        const drawPoint = (point: Position) => {
          const [x, y] = screen(point);
          const radius = (overlay ? 6 : 2.6) * pixelRatio;
          context!.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        };
        context!.fillStyle = color;
        context!.strokeStyle = color;
        context!.lineWidth = Math.max(0.5, weight * scale);
        for (const polygon of polygons) {
          context!.beginPath();
          polygon.forEach((ring) => { trace(ring); context!.closePath(); });
          context!.globalAlpha = overlay ? 0.28 : 1;
          context!.fill('evenodd');
          context!.globalAlpha = 1;
          if (overlay) context!.stroke();
        }
        context!.beginPath();
        lines.forEach(trace);
        context!.stroke();
        points.forEach(drawPoint);
      }
      for (const layer of ['parks', 'water', 'rail', 'roads', 'bridges', 'buildings', 'facilities'] as const) {
        if (!layers.has(layer)) continue;
        for (const feature of asset.layers[layer]) {
          const style = layer === 'roads' ? roadStyle(feature.tags.highway) : { color: { water: colors.water,
            parks: colors.parks, bridges: colors.bridge, buildings: colors.footprint, facilities: colors.facility, rail: colors.rail }[layer], width: 8 };
          drawGeometry(feature.geometry, style.color, style.width);
        }
      }
      overlays.forEach((overlay) => drawGeometry(overlay.geometry, overlay.color, overlay.weight ?? 18, true));
      context.font = `600 ${11 * pixelRatio}px system-ui`;
      for (const label of labels) {
        if (!layers.has(label.layer)) continue;
        const [x, y] = screen(label.position);
        context.strokeStyle = '#111e27';
        context.lineWidth = 4 * pixelRatio;
        context.strokeText(label.label, x + 5, y - 5);
        context.fillStyle = '#d8efed';
        context.fillText(label.label, x + 5, y - 5);
      }
      context.restore();
    };
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    draw();
    return () => resize.disconnect();
  }, [asset, focus, labels, layers, overlays]);
  return <canvas ref={canvas} className="rv-map-canvas" aria-label="2D map of the Patna Central Study Area" />;
}

export default function PatnaCityScene(props: Props) {
  const { asset, layers, overlays, view, focus } = props;
  const host = useRef<HTMLDivElement>(null);
  const labels = useMemo(() => mapLabels(asset), [asset]);
  const labelRefs = useRef(new Map<string, HTMLSpanElement>());
  const [unavailable, setUnavailable] = useState(false);
  const state = useRef<{ render: () => void; move: (position?: Position) => void; groups: ReturnType<typeof buildLayers>;
    overlay: THREE.Group; extent: ReturnType<typeof mapExtent>; planes: THREE.Plane[] } | null>(null);

  useEffect(() => {
    const container = host.current;
    if (!container || view !== '3d' || unavailable) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setUnavailable(true);
      return;
    }
    const unavailableContext = (event: Event) => { event.preventDefault(); setUnavailable(true); };
    renderer.domElement.addEventListener('webglcontextlost', unavailableContext);
    renderer.domElement.className = 'rv-map-canvas';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D map of the Patna Central Study Area');
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
    container.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a141d');
    const extent = mapExtent(asset);
    const { width, depth, left, top, right, bottom } = extent;
    const planes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -left), new THREE.Plane(new THREE.Vector3(-1, 0, 0), right),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -top), new THREE.Plane(new THREE.Vector3(0, 0, -1), bottom)];
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 50000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minZoom = 0.55;
    controls.maxZoom = 8;
    controls.minPolarAngle = 0.1;
    controls.maxPolarAngle = Math.PI / 2.35;
    const ground = new THREE.Mesh(new THREE.BoxGeometry(width, 42, depth), material(colors.ground, []));
    ground.position.y = -21;
    scene.add(ground, new THREE.HemisphereLight('#e5edf4', '#304854', 1.85));
    const sun = new THREE.DirectionalLight('#ffecd0', 2.2);
    sun.position.set(-4800, 6300, 2300);
    scene.add(sun);
    const groups = buildLayers(asset, extent, planes);
    scene.add(...Object.values(groups));
    const overlay = new THREE.Group();
    scene.add(overlay);
    const render = () => {
      renderer.render(scene, camera);
      const viewportWidth = container.clientWidth;
      for (const label of labels) {
        const element = labelRefs.current.get(label.id);
        if (!element) continue;
        const [x, z] = extent.project(label.position);
        const point = new THREE.Vector3(x, 45, z).project(camera);
        const hidden = Math.abs(point.x) > 0.9 || Math.abs(point.y) > 0.80;
        element.style.visibility = hidden ? 'hidden' : 'visible';
        const left = (point.x + 1) * 50;
        element.style.left = `${left}%`;
        element.dataset.align = left / 100 * viewportWidth + element.offsetWidth + 16 > viewportWidth ? 'left' : 'right';
        element.style.top = `${(1 - point.y) * 50}%`;
      }
    };
    const move = (position?: Position) => {
      const [x, z] = position ? extent.project(position) : [0, depth * 0.08];
      controls.target.set(x, 0, z);
      camera.position.set(x + width * 0.2, depth * 0.68, z + depth * 1.26);
      camera.zoom = position ? 2.0 : 1;
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    const resize = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      const vertical = Math.max(depth * 0.62, width * 1.06 * h / w);
      renderer.setSize(w, h, false);
      camera.top = vertical / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * w / h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(container);
    controls.addEventListener('change', render);
    state.current = { render, move, groups, overlay, extent, planes };
    return () => {
      state.current = null;
      resize.disconnect();
      controls.dispose();
      release(scene);
      renderer.domElement.removeEventListener('webglcontextlost', unavailableContext);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [asset, labels, unavailable, view]);

  useEffect(() => {
    const active = state.current;
    if (!active) return;
    for (const layer of Object.keys(active.groups) as Layer[]) active.groups[layer].visible = layers.has(layer);
    drawOverlays(active.overlay, overlays, active.extent, asset, active.planes);
    active.render();
  }, [asset, layers, overlays, view]);

  useEffect(() => { state.current?.move(focus.position); }, [asset, focus, view]);

  if (view === '2d' || unavailable) return <>
    <City2D {...props} />
    {unavailable && view === '3d' && <span className="rv-render-note">WebGL unavailable · showing 2D</span>}
  </>;
  return <div ref={host} className="rv-map-host">{labels.filter(({ layer }) => layers.has(layer)).map(({ label, id }) => <span key={id}
    className="rv-map-label" ref={(node) => { if (node) labelRefs.current.set(id, node); else labelRefs.current.delete(id); }}>{label}</span>)}
    {layers.has('buildings') && <span className="rv-height-note">Building heights ×{buildingDisplayScale} for display</span>}
  </div>;
}
