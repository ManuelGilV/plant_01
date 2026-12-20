import type {
  Hazard,
  HazardKind,
  Point2D,
  Room,
  RoomFurniture,
  Wall,
  Window as WindowModel,
} from '@/domain/types';

const DEFAULT_GRID_SIZE_M = 0.5;
const DEFAULT_WALL_HEIGHT_M = 2.5;

interface RoomPlanSurface {
  identifier?: string;
  dimensions?: number[];
  transform?: number[];
  category?: Record<string, unknown>;
}

type RoomPlanObject = RoomPlanSurface;

interface RoomPlanRoom {
  walls?: RoomPlanSurface[];
  windows?: RoomPlanSurface[];
  floors?: RoomPlanSurface[];
  objects?: RoomPlanObject[];
}

interface OrientedSegment {
  identifier: string;
  startWorld: Point2D;
  endWorld: Point2D;
  heightM: number;
  centerHeightM: number;
}

export function roomPlanJsonToRoom(
  value: unknown,
  roomId: string,
  roomName: string,
): Room {
  const capturedRoom = getCapturedRoom(value);
  const rawWalls = (capturedRoom.walls ?? [])
    .map(toWallSegment)
    .filter((wall): wall is OrientedSegment => wall !== null);

  if (rawWalls.length < 3) {
    throw new Error('El escaneo no reconoció al menos tres paredes. Repite el recorrido cubriendo las esquinas.');
  }

  const orderedSegments = orderWallSegments(rawWalls);
  const wallSegments = orderedSegments ?? makeBoundingRectangle(rawWalls);
  const allBoundaryPoints = wallSegments.flatMap((wall) => [wall.startWorld, wall.endWorld]);
  const minX = Math.min(...allBoundaryPoints.map((point) => point.xM));
  const minY = Math.min(...allBoundaryPoints.map((point) => point.yM));
  const toRoomPoint = (point: Point2D): Point2D => ({
    xM: point.xM - minX,
    yM: point.yM - minY,
  });

  const walls: Wall[] = wallSegments.map((segment, index) => ({
    id: `${roomId}-wall-${index + 1}`,
    start: toRoomPoint(segment.startWorld),
    end: toRoomPoint(segment.endWorld),
    heightM: segment.heightM || DEFAULT_WALL_HEIGHT_M,
  }));

  const floorY = findFloorHeight(capturedRoom.floors ?? [], rawWalls);
  const windows = makeWindows(capturedRoom.windows ?? [], wallSegments, walls, toRoomPoint, floorY, roomId);
  const { hazards, furniture } = makeObjects(capturedRoom.objects ?? [], toRoomPoint, roomId);

  return {
    id: roomId,
    name: roomName,
    createdAtISO: new Date().toISOString(),
    walls,
    gridCellSizeM: DEFAULT_GRID_SIZE_M,
    location: null,
    orientation: {
      planYAxisTrueBearingDeg: null,
      manualCorrectionDeg: 0,
      lastTrueHeadingDeg: null,
      compassAccuracy: null,
      calibratedAtISO: null,
    },
    windows,
    hazards,
    furniture,
    referencePhotos: [],
  };
}

function getCapturedRoom(value: unknown): RoomPlanRoom {
  const root = asRecord(value);
  const rooms = asArray(root.rooms);
  if (rooms.length > 0) return asRecord(rooms[0]) as RoomPlanRoom;

  if (root.capturedRoom) return asRecord(root.capturedRoom) as RoomPlanRoom;
  if (root.room) return asRecord(root.room) as RoomPlanRoom;
  return root as RoomPlanRoom;
}

function toWallSegment(surface: RoomPlanSurface): OrientedSegment | null {
  const dimensions = surface.dimensions;
  const transform = surface.transform;
  if (!dimensions || !transform || dimensions.length < 2 || transform.length < 16) return null;

  const widthM = positiveNumber(dimensions[0]);
  const heightM = positiveNumber(dimensions[1]);
  const centerX = finiteNumber(transform[12]);
  const centerZ = finiteNumber(transform[14]);
  const axis = normalizedVector(finiteNumber(transform[0]), finiteNumber(transform[2]));
  if (!widthM || !axis || centerX === null || centerZ === null) return null;

  const halfWidth = widthM / 2;
  return {
    identifier: surface.identifier ?? `wall-${Math.round(centerX * 1000)}-${Math.round(centerZ * 1000)}`,
    startWorld: { xM: centerX - axis.xM * halfWidth, yM: centerZ - axis.yM * halfWidth },
    endWorld: { xM: centerX + axis.xM * halfWidth, yM: centerZ + axis.yM * halfWidth },
    heightM: heightM ?? DEFAULT_WALL_HEIGHT_M,
    centerHeightM: finiteNumber(transform[13]) ?? 0,
  };
}

function orderWallSegments(segments: OrientedSegment[]): OrientedSegment[] | null {
  let best: { chain: OrientedSegment[]; score: number; closingGap: number } | null = null;

  for (let startIndex = 0; startIndex < segments.length; startIndex += 1) {
    const start = segments[startIndex];
    if (!start) continue;
    for (const reverseStart of [false, true]) {
      const first = reverseStart ? reverseSegment(start) : start;
      const chain = [first];
      const used = new Set([startIndex]);
      let joinScore = 0;

      while (used.size < segments.length) {
        const current = chain[chain.length - 1];
        if (!current) break;

        let candidate: { index: number; segment: OrientedSegment; gap: number } | null = null;
        for (let index = 0; index < segments.length; index += 1) {
          const segment = segments[index];
          if (!segment || used.has(index)) continue;
          const gapToStart = pointDistance(current.endWorld, segment.startWorld);
          const gapToEnd = pointDistance(current.endWorld, segment.endWorld);
          const oriented = gapToStart <= gapToEnd ? segment : reverseSegment(segment);
          const gap = Math.min(gapToStart, gapToEnd);
          if (!candidate || gap < candidate.gap) candidate = { index, segment: oriented, gap };
        }

        if (!candidate) break;
        used.add(candidate.index);
        chain.push(candidate.segment);
        joinScore += candidate.gap;
      }

      const last = chain[chain.length - 1];
      const closingGap = last ? pointDistance(last.endWorld, first.startWorld) : Number.POSITIVE_INFINITY;
      const score = joinScore + closingGap * 1.5;
      if (used.size === segments.length && (!best || score < best.score)) {
        best = { chain, score, closingGap };
      }
    }
  }

  if (!best || best.closingGap > 1.25) return null;
  return closeSegmentGaps(best.chain);
}

function closeSegmentGaps(chain: OrientedSegment[]): OrientedSegment[] {
  return chain.map((segment, index) => {
    const previous = chain[(index - 1 + chain.length) % chain.length];
    const next = chain[(index + 1) % chain.length];
    if (!previous || !next) return segment;
    return {
      ...segment,
      startWorld: midpoint(previous.endWorld, segment.startWorld),
      endWorld: midpoint(segment.endWorld, next.startWorld),
    };
  });
}

function makeBoundingRectangle(segments: OrientedSegment[]): OrientedSegment[] {
  const points = segments.flatMap((segment) => [segment.startWorld, segment.endWorld]);
  const minX = Math.min(...points.map((point) => point.xM));
  const maxX = Math.max(...points.map((point) => point.xM));
  const minY = Math.min(...points.map((point) => point.yM));
  const maxY = Math.max(...points.map((point) => point.yM));
  const averageHeight = segments.reduce((sum, segment) => sum + segment.heightM, 0) / segments.length;
  const corners = [
    { xM: minX, yM: minY },
    { xM: maxX, yM: minY },
    { xM: maxX, yM: maxY },
    { xM: minX, yM: maxY },
  ];

  return corners.map((startWorld, index) => ({
    identifier: `fallback-wall-${index + 1}`,
    startWorld,
    endWorld: corners[(index + 1) % corners.length] ?? startWorld,
    heightM: averageHeight || DEFAULT_WALL_HEIGHT_M,
    centerHeightM: 0,
  }));
}

function makeWindows(
  surfaces: RoomPlanSurface[],
  wallSegments: OrientedSegment[],
  roomWalls: Wall[],
  toRoomPoint: (point: Point2D) => Point2D,
  floorY: number,
  roomId: string,
): WindowModel[] {
  return surfaces.flatMap((surface, index) => {
    const transform = surface.transform;
    const dimensions = surface.dimensions;
    if (!transform || !dimensions || transform.length < 16 || dimensions.length < 2) return [];

    const centerX = finiteNumber(transform[12]);
    const centerZ = finiteNumber(transform[14]);
    const widthM = positiveNumber(dimensions[0]);
    const heightM = positiveNumber(dimensions[1]);
    if (centerX === null || centerZ === null || !widthM || !heightM) return [];
    const center = { xM: centerX, yM: centerZ };

    const nearest = findNearestWall(center, wallSegments);
    if (!nearest || nearest.distanceM > 1.0) return [];
    const roomWall = roomWalls[nearest.index];
    const wallSegment = wallSegments[nearest.index];
    if (!roomWall || !wallSegment) return [];

    const wallLength = pointDistance(wallSegment.startWorld, wallSegment.endWorld);
    const actualWidth = Math.min(widthM, wallLength);
    const offsetAlongWallM = clamp(nearest.alongM - actualWidth / 2, 0, Math.max(0, wallLength - actualWidth));
    const centerHeightM = finiteNumber(transform[13]) ?? floorY + heightM / 2 + 0.9;
    const windowBottomY = centerHeightM - heightM / 2;
    const sillHeightM = Math.max(0, windowBottomY - floorY);
    return [{
      id: surface.identifier ?? `${roomId}-window-${index + 1}`,
      wallId: roomWall.id,
      offsetAlongWallM,
      widthM: actualWidth,
      sillHeightM,
      heightM,
      covering: { kind: 'other', lightTransmission: 0.8 },
      exteriorObstruction: { kind: 'unknown', lightTransmission: 0.7, distanceM: null },
    }];
  });
}

function makeObjects(
  objects: RoomPlanObject[],
  toRoomPoint: (point: Point2D) => Point2D,
  roomId: string,
): { hazards: Hazard[]; furniture: RoomFurniture[] } {
  const hazards: Hazard[] = [];
  const furniture: RoomFurniture[] = [];

  objects.forEach((item, index) => {
    const transform = item.transform;
    const dimensions = item.dimensions;
    if (!transform || !dimensions || transform.length < 16 || dimensions.length < 3) return;
    const centerX = finiteNumber(transform[12]);
    const centerZ = finiteNumber(transform[14]);
    if (centerX === null || centerZ === null) return;

    const widthM = positiveNumber(dimensions[0]) ?? 0.4;
    const depthM = positiveNumber(dimensions[2]) ?? 0.4;
    const axisX = normalizedVector(finiteNumber(transform[0]), finiteNumber(transform[2])) ?? { xM: 1, yM: 0 };
    const axisZ = normalizedVector(finiteNumber(transform[8]), finiteNumber(transform[10])) ?? { xM: 0, yM: 1 };
    const footprint = orientedRectangle({ xM: centerX, yM: centerZ }, axisX, axisZ, widthM, depthM)
      .map(toRoomPoint);
    const kind = categoryName(item.category);
    const hazardKind = detectHazard(kind);

    if (hazardKind) {
      hazards.push({
        id: item.identifier ?? `${roomId}-${hazardKind}-${index + 1}`,
        kind: hazardKind,
        footprint,
        influenceRadiusM: 0.75,
        severity: 2,
        notes: 'Detectado durante el escaneo; comprueba el tipo y la posición.',
      });
      return;
    }

    furniture.push({
      id: item.identifier ?? `${roomId}-furniture-${index + 1}`,
      kind: furnitureKind(kind),
      footprint,
      rotationDeg: Math.atan2(axisX.yM, axisX.xM) * (180 / Math.PI),
      label: kind || null,
    });
  });

  return { hazards, furniture };
}

function findFloorHeight(floors: RoomPlanSurface[], walls: OrientedSegment[]): number {
  const floor = floors.find((item) => item.transform && item.transform.length >= 16);
  if (floor?.transform) {
    const floorY = finiteNumber(floor.transform[13]);
    if (floorY !== null) return floorY;
  }

  return Math.min(...walls.map((wall) => wall.centerHeightM - (wall.heightM || DEFAULT_WALL_HEIGHT_M) / 2));
}

function findNearestWall(point: Point2D, walls: OrientedSegment[]) {
  let nearest: { index: number; distanceM: number; alongM: number } | null = null;

  for (let index = 0; index < walls.length; index += 1) {
    const wall = walls[index];
    if (!wall) continue;
    const dx = wall.endWorld.xM - wall.startWorld.xM;
    const dy = wall.endWorld.yM - wall.startWorld.yM;
    const lengthM = Math.hypot(dx, dy);
    if (!lengthM) continue;
    const ratio = clamp(
      ((point.xM - wall.startWorld.xM) * dx + (point.yM - wall.startWorld.yM) * dy) / (lengthM * lengthM),
      0,
      1,
    );
    const projected = { xM: wall.startWorld.xM + dx * ratio, yM: wall.startWorld.yM + dy * ratio };
    const distanceM = pointDistance(point, projected);
    if (!nearest || distanceM < nearest.distanceM) nearest = { index, distanceM, alongM: ratio * lengthM };
  }

  return nearest;
}

function orientedRectangle(
  center: Point2D,
  axisX: Point2D,
  axisZ: Point2D,
  widthM: number,
  depthM: number,
): Point2D[] {
  const halfWidth = widthM / 2;
  const halfDepth = depthM / 2;
  return [
    corner(center, axisX, axisZ, -halfWidth, -halfDepth),
    corner(center, axisX, axisZ, halfWidth, -halfDepth),
    corner(center, axisX, axisZ, halfWidth, halfDepth),
    corner(center, axisX, axisZ, -halfWidth, halfDepth),
  ];
}

function corner(center: Point2D, axisX: Point2D, axisZ: Point2D, x: number, z: number): Point2D {
  return {
    xM: center.xM + axisX.xM * x + axisZ.xM * z,
    yM: center.yM + axisX.yM * x + axisZ.yM * z,
  };
}

function categoryName(category: Record<string, unknown> | undefined): string {
  return Object.keys(category ?? {})[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
}

function furnitureKind(category: string): RoomFurniture['kind'] {
  if (category.includes('sofa')) return 'sofa';
  if (category.includes('chair')) return 'chair';
  if (category.includes('table')) return 'table';
  if (category.includes('storage') || category.includes('cabinet')) return 'shelf';
  return 'other';
}

function detectHazard(category: string): HazardKind | null {
  if (category.includes('radiator') || category.includes('heater')) return 'radiator';
  if (category.includes('aircondition') || category.includes('airconditioner')) return 'air_conditioner';
  return null;
}

function reverseSegment(segment: OrientedSegment): OrientedSegment {
  return { ...segment, startWorld: segment.endWorld, endWorld: segment.startWorld };
}

function midpoint(first: Point2D, second: Point2D): Point2D {
  return { xM: (first.xM + second.xM) / 2, yM: (first.yM + second.yM) / 2 };
}

function pointDistance(first: Point2D, second: Point2D): number {
  return Math.hypot(second.xM - first.xM, second.yM - first.yM);
}

function normalizedVector(x: number | null, y: number | null): Point2D | null {
  if (x === null || y === null) return null;
  const length = Math.hypot(x, y);
  if (!length) return null;
  return { xM: x / length, yM: y / length };
}

function positiveNumber(value: unknown): number | null {
  const result = finiteNumber(value);
  return result !== null && result > 0 ? result : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
