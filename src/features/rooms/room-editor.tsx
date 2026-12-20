import AsyncStorage from '@react-native-async-storage/async-storage';
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Hazard, HazardKind, Point2D, Room, RoomFurniture, Window as WindowModel } from '@/domain/types';

interface RoomEditorProps {
  roomId: string;
  roomName: string;
  onClose: () => void;
}

interface GridPoint {
  column: number;
  row: number;
}

type PlacementTool =
  | 'window'
  | 'radiator'
  | 'air_conditioner'
  | 'draft'
  | 'sofa'
  | 'chair'
  | 'table'
  | 'shelf';

const STORAGE_PREFIX = 'plant-place:room:v1:';
const CELL_SIZE_M = 0.5;
const VIEW_WIDTH = 360;
const VIEW_HEIGHT = 270;
const GRID_STEP = 24;
const GRID_ORIGIN_X = 36;
const GRID_ORIGIN_Y = 30;
const GRID_COLUMNS = 12;
const GRID_ROWS = 8;
const WALL_HEIGHT_M = 2.5;
const WINDOW_WIDTH_M = 0.8;
const WINDOW_HEIGHT_M = 1.2;
const HAZARD_SIZE_M = 0.35;
const placementTools: PlacementTool[] = [
  'window', 'radiator', 'air_conditioner', 'draft', 'sofa', 'chair', 'table', 'shelf',
];
const toolLabel: Record<PlacementTool, string> = {
  window: 'Ventana',
  radiator: 'Radiador',
  air_conditioner: 'Aire acondicionado',
  draft: 'Corriente',
  sofa: 'Sofá',
  chair: 'Silla',
  table: 'Mesa',
  shelf: 'Estantería',
};
const hazardLabel: Record<HazardKind, string> = {
  radiator: 'Radiador',
  draft: 'Corriente',
  air_conditioner: 'Aire acondicionado',
  other: 'Riesgo',
};
const furnitureLabel: Record<RoomFurniture['kind'], string> = {
  sofa: 'Sofá',
  chair: 'Silla',
  table: 'Mesa',
  shelf: 'Estantería',
  other: 'Mueble',
};
const furnitureGlyph: Record<RoomFurniture['kind'], string> = {
  sofa: 'S',
  chair: 'S',
  table: 'M',
  shelf: 'E',
  other: 'M',
};
const FURNITURE_SIZE: Record<Exclude<PlacementTool, 'window' | HazardKind>, { widthM: number; depthM: number }> = {
  sofa: { widthM: 1.6, depthM: 0.8 },
  chair: { widthM: 0.7, depthM: 0.7 },
  table: { widthM: 0.9, depthM: 0.6 },
  shelf: { widthM: 0.9, depthM: 0.35 },
};
const COLORS = {
  background: '#F6F4ED',
  card: '#FFFFFF',
  forest: '#124638',
  text: '#173B32',
  muted: '#74817B',
  line: '#E8E5DC',
  grid: '#DDE2DA',
};

export function RoomEditor({ roomId, roomName, onClose }: RoomEditorProps) {
  const { width: screenWidth } = useWindowDimensions();
  const canvasWidth = Math.max(280, Math.min(screenWidth - 36, 560));
  const canvasHeight = (canvasWidth * VIEW_HEIGHT) / VIEW_WIDTH;
  const storageKey = `${STORAGE_PREFIX}${roomId}`;

  const [vertices, setVertices] = useState<GridPoint[]>([]);
  const [isClosed, setIsClosed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [existingRoom, setExistingRoom] = useState<Room | null>(null);
  const [perimeterDirty, setPerimeterDirty] = useState(false);
  const [windows, setWindows] = useState<WindowModel[]>([]);
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [furniture, setFurniture] = useState<RoomFurniture[]>([]);
  const [placementTool, setPlacementTool] = useState<PlacementTool | null>(null);

  useEffect(() => {
    let active = true;

    AsyncStorage.getItem(storageKey)
      .then((storedRoom) => {
        if (!active || !storedRoom) return;

        try {
          const parsed = JSON.parse(storedRoom) as Room;
          if (!Array.isArray(parsed.walls) || parsed.walls.length < 3) return;

          const loadedVertices = parsed.walls.map((wall) => ({
            column: Math.round(wall.start.xM / CELL_SIZE_M),
            row: GRID_ROWS - Math.round(wall.start.yM / CELL_SIZE_M),
          }));

          setExistingRoom(parsed);
          setWindows(Array.isArray(parsed.windows) ? parsed.windows : []);
          setHazards(Array.isArray(parsed.hazards) ? parsed.hazards : []);
          setFurniture(Array.isArray(parsed.furniture) ? parsed.furniture : []);
          setVertices(loadedVertices);
          setIsClosed(true);
          setSaved(true);
        } catch {
          setLoadError(true);
        }
      })
      .catch(() => setLoadError(true))
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [storageKey]);

  const editorWalls = useMemo(() => {
    if (existingRoom && !perimeterDirty) return existingRoom.walls;
    const points = vertices.map(gridPointToMeters);
    return points.map((start, index) => ({
      id: `${roomId}-wall-${index + 1}`,
      start,
      end: points[(index + 1) % points.length] ?? start,
      heightM: WALL_HEIGHT_M,
    }));
  }, [existingRoom, perimeterDirty, roomId, vertices]);

  const svgPoints = useMemo(
    () => editorWalls.map((wall) => pointToSvgString(wall.start)).join(' '),
    [editorWalls],
  );

  const dimensions = useMemo(() => {
    if (existingRoom && !perimeterDirty) {
      const points = existingRoom.walls.map((wall) => wall.start);
      if (points.length < 2) return null;
      const xs = points.map((point) => point.xM);
      const ys = points.map((point) => point.yM);
      return {
        widthM: Math.max(...xs) - Math.min(...xs),
        depthM: Math.max(...ys) - Math.min(...ys),
      };
    }
    if (vertices.length < 2) return null;
    const columns = vertices.map((point) => point.column);
    const rows = vertices.map((point) => point.row);
    const widthM = (Math.max(...columns) - Math.min(...columns)) * CELL_SIZE_M;
    const depthM = (Math.max(...rows) - Math.min(...rows)) * CELL_SIZE_M;
    return { widthM, depthM };
  }, [existingRoom, perimeterDirty, vertices]);

  function addGridPoint(event: GestureResponderEvent) {
    if (isClosed || isLoading) return;

    const scale = canvasWidth / VIEW_WIDTH;
    const viewX = event.nativeEvent.locationX / scale;
    const viewY = event.nativeEvent.locationY / scale;
    const column = clamp(
      Math.round((viewX - GRID_ORIGIN_X) / GRID_STEP),
      0,
      GRID_COLUMNS,
    );
    const row = clamp(
      Math.round((viewY - GRID_ORIGIN_Y) / GRID_STEP),
      0,
      GRID_ROWS,
    );

    const firstVertex = vertices[0];
    if (
      vertices.length >= 3 &&
      firstVertex?.column === column &&
      firstVertex.row === row
    ) {
      if (Math.abs(signedArea(vertices)) < 1) {
        Alert.alert('Contorno inválido', 'Marca puntos que formen un área, sin dejarlos en línea recta.');
        return;
      }
      setIsClosed(true);
      setSaved(false);
      return;
    }

    if (vertices.some((point) => point.column === column && point.row === row)) return;
    setVertices((current) => [...current, { column, row }]);
    setPerimeterDirty(true);
    setSaved(false);
  }

  function handleCanvasPress(event: GestureResponderEvent) {
    if (!isClosed) {
      addGridPoint(event);
      return;
    }
    if (!placementTool || isLoading) return;

    const point = canvasEventToMeters(event, canvasWidth);
    const roomPoints = vertices.map(gridPointToMeters);
    if (!isPointInsidePolygon(point, roomPoints)) {
      Alert.alert('Fuera de la estancia', 'Coloca el elemento dentro del contorno del plano.');
      return;
    }

    if (placementTool === 'window') {
      const nearest = findNearestWall(point, roomPoints);
      if (!nearest || nearest.distanceM > 0.6) {
        Alert.alert('Ventana junto a una pared', 'Toca cerca de la pared donde está la ventana.');
        return;
      }
      if (nearest.lengthM < WINDOW_WIDTH_M) {
        Alert.alert('Pared demasiado corta', 'No cabe una ventana de 0,8 m en ese tramo.');
        return;
      }

      const offsetAlongWallM = clamp(nearest.alongM - WINDOW_WIDTH_M / 2, 0, nearest.lengthM - WINDOW_WIDTH_M);
      setWindows((current) => [
        ...current,
        {
          id: `${roomId}-window-${Date.now()}`,
          wallId: `${roomId}-wall-${nearest.index + 1}`,
          offsetAlongWallM,
          widthM: WINDOW_WIDTH_M,
          sillHeightM: 0.9,
          heightM: WINDOW_HEIGHT_M,
          covering: { kind: 'none', lightTransmission: 1 },
          exteriorObstruction: { kind: 'unknown', lightTransmission: 0.7, distanceM: null },
        },
      ]);
      setSaved(false);
      return;
    }

    if (isHazardTool(placementTool)) {
      const hazard = makeHazard(roomId, placementTool, point);
      setHazards((current) => [...current, hazard]);
    } else {
      const size = FURNITURE_SIZE[placementTool];
      setFurniture((current) => [
        ...current,
        {
          id: `${roomId}-${placementTool}-${Date.now()}`,
          kind: placementTool,
          footprint: rectangleAround(point, size.widthM, size.depthM),
          rotationDeg: 0,
          label: null,
        },
      ]);
    }
    setSaved(false);
  }

  function removeWindow(id: string) {
    setWindows((current) => current.filter((item) => item.id !== id));
    setSaved(false);
  }

  function removeHazard(id: string) {
    setHazards((current) => current.filter((item) => item.id !== id));
    setSaved(false);
  }

  function removeFurniture(id: string) {
    setFurniture((current) => current.filter((item) => item.id !== id));
    setSaved(false);
  }

  function closePerimeter() {
    if (vertices.length < 3) {
      Alert.alert('Faltan esquinas', 'Marca al menos tres puntos para cerrar la estancia.');
      return;
    }
    if (Math.abs(signedArea(vertices)) < 1) {
      Alert.alert('Contorno inválido', 'Marca puntos que formen un área, sin dejarlos en línea recta.');
      return;
    }
    setIsClosed(true);
    setSaved(false);
  }

  function undoLastPoint() {
    setVertices((current) => current.slice(0, -1));
    setIsClosed(false);
    setPerimeterDirty(true);
    setSaved(false);
  }

  function clearPerimeter() {
    setVertices([]);
    setIsClosed(false);
    setPerimeterDirty(true);
    setWindows([]);
    setHazards([]);
    setFurniture([]);
    setPlacementTool(null);
    setSaved(false);
  }

  async function saveRoom() {
    if (!isClosed || vertices.length < 3) {
      Alert.alert('Cierra el contorno', 'Cierra el perímetro antes de guardar el plano.');
      return;
    }

    const walls = existingRoom && !perimeterDirty
      ? existingRoom.walls
      : vertices.map(gridPointToMeters).map((start, index, roomPoints) => ({
          id: `${roomId}-wall-${index + 1}`,
          start,
          end: roomPoints[(index + 1) % roomPoints.length] ?? start,
          heightM: WALL_HEIGHT_M,
        }));

    const room: Room = {
      id: roomId,
      name: existingRoom?.name ?? roomName,
      createdAtISO: existingRoom?.createdAtISO ?? new Date().toISOString(),
      walls,
      gridCellSizeM: CELL_SIZE_M,
      location: existingRoom?.location ?? null,
      orientation: existingRoom?.orientation ?? {
        planYAxisTrueBearingDeg: null,
        manualCorrectionDeg: 0,
        lastTrueHeadingDeg: null,
        compassAccuracy: null,
        calibratedAtISO: null,
      },
      windows,
      hazards,
      furniture,
      referencePhotos: existingRoom?.referencePhotos ?? [],
    };

    setIsSaving(true);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(room));
      setExistingRoom(room);
      setPerimeterDirty(false);
      setSaved(true);
    } catch {
      Alert.alert('No se pudo guardar', 'Comprueba el espacio disponible e inténtalo de nuevo.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeGlyph}>‹</Text>
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>EDITOR DE ESTANCIA</Text>
              <Text style={styles.title}>{roomName}</Text>
            </View>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.instructionsCard}>
            <Text style={styles.instructionsTitle}>
              {isClosed ? 'Añade elementos y revisa el plano' : 'Dibuja el perímetro sobre la cuadrícula'}
            </Text>
            <Text style={styles.instructionsBody}>
              {isClosed
                ? 'Elige una ventana, un riesgo o un mueble y toca su posición. Para la ventana, toca junto a la pared correspondiente.'
                : 'Toca las esquinas en orden. Cada paso de cuadrícula representa 0,5 m. Evita cruzar las paredes.'}
            </Text>
          </View>

          <View style={styles.canvasCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isClosed ? 'Plano para colocar elementos de la estancia' : 'Cuadrícula para añadir esquinas del plano'}
              onPress={handleCanvasPress}
              style={[styles.canvasTouchArea, { width: canvasWidth, height: canvasHeight }]}>
              <Svg
                pointerEvents="none"
                width={canvasWidth}
                height={canvasHeight}
                viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}>
                <Polygon
                  points={svgPoints}
                  fill={isClosed ? 'rgba(86, 169, 125, 0.20)' : 'transparent'}
                  stroke={isClosed ? COLORS.forest : 'transparent'}
                  strokeWidth={3}
                  strokeLinejoin="round"
                />
                {!isClosed && vertices.length > 1 ? (
                  <Polyline
                    points={svgPoints}
                    fill="none"
                    stroke={COLORS.forest}
                    strokeWidth={3}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : null}
                {Array.from({ length: GRID_COLUMNS + 1 }, (_, index) => {
                  const x = GRID_ORIGIN_X + index * GRID_STEP;
                  return (
                    <Line
                      key={`vertical-${index}`}
                      x1={x}
                      y1={GRID_ORIGIN_Y}
                      x2={x}
                      y2={GRID_ORIGIN_Y + GRID_ROWS * GRID_STEP}
                      stroke={COLORS.grid}
                      strokeWidth={1}
                    />
                  );
                })}
                {Array.from({ length: GRID_ROWS + 1 }, (_, index) => {
                  const y = GRID_ORIGIN_Y + index * GRID_STEP;
                  return (
                    <Line
                      key={`horizontal-${index}`}
                      x1={GRID_ORIGIN_X}
                      y1={y}
                      x2={GRID_ORIGIN_X + GRID_COLUMNS * GRID_STEP}
                      y2={y}
                      stroke={COLORS.grid}
                      strokeWidth={1}
                    />
                  );
                })}
                {windows.map((windowItem) => {
                  const wallIdParts = windowItem.wallId.split('-wall-');
                  const wallIndex = Number(wallIdParts[wallIdParts.length - 1]) - 1;
                  const wall = editorWalls[wallIndex];
                  if (!wall) return null;

                  const lengthM = distance(wall.start, wall.end);
                  const from = pointAtDistance(wall.start, wall.end, windowItem.offsetAlongWallM, lengthM);
                  const to = pointAtDistance(wall.start, wall.end, windowItem.offsetAlongWallM + windowItem.widthM, lengthM);
                  const fromSvg = pointToSvg(from);
                  const toSvg = pointToSvg(to);
                  return (
                    <Line
                      key={windowItem.id}
                      x1={fromSvg.x}
                      y1={fromSvg.y}
                      x2={toSvg.x}
                      y2={toSvg.y}
                      stroke="#4D9FB4"
                      strokeWidth={7}
                      strokeLinecap="round"
                    />
                  );
                })}
                {hazards.map((hazard) => (
                  <Polygon
                    key={hazard.id}
                    points={hazard.footprint.map(pointToSvgString).join(' ')}
                    fill="rgba(218, 104, 96, 0.46)"
                    stroke="#C75C55"
                    strokeWidth={1.5}
                  />
                ))}
                {furniture.map((item) => {
                  const points = item.footprint.map(pointToSvgString).join(' ');
                  const center = polygonCenter(item.footprint);
                  const centerSvg = pointToSvg(center);
                  return (
                    <Fragment key={item.id}>
                      <Polygon points={points} fill="rgba(225, 222, 209, 0.94)" stroke="#747F77" strokeWidth={1.5} />
                      <SvgText x={centerSvg.x} y={centerSvg.y + 4} textAnchor="middle" fill="#43564C" fontSize={10} fontWeight="700">
                        {furnitureGlyph[item.kind]}
                      </SvgText>
                    </Fragment>
                  );
                })}
                {vertices.map((point, index) => (
                  <Circle
                    key={`vertex-${index}`}
                    cx={GRID_ORIGIN_X + point.column * GRID_STEP}
                    cy={GRID_ORIGIN_Y + point.row * GRID_STEP}
                    r={index === 0 ? 6 : 4.5}
                    fill={index === 0 ? COLORS.forest : '#FFFFFF'}
                    stroke={COLORS.forest}
                    strokeWidth={2}
                  />
                ))}
              </Svg>
            </Pressable>
            {isLoading ? <Text style={styles.canvasMessage}>Cargando plano guardado…</Text> : null}
            {!isLoading && vertices.length === 0 ? (
              <Text pointerEvents="none" style={styles.canvasHint}>Toca para empezar</Text>
            ) : null}
            <View style={styles.scaleCaption}>
              <Text style={styles.scaleText}>0,5 m por celda</Text>
            </View>
          </View>

          {isClosed ? (
            <View style={styles.objectsCard}>
              <Text style={styles.objectsTitle}>Elementos del plano</Text>
              <Text style={styles.objectsHint}>
                {placementTool ? `Toca el plano para colocar: ${toolLabel[placementTool]}.` : 'Selecciona qué quieres colocar.'}
              </Text>
              <View style={styles.toolGrid}>
                {placementTools.map((tool) => (
                  <ToolButton
                    key={tool}
                    label={toolLabel[tool]}
                    active={placementTool === tool}
                    onPress={() => setPlacementTool((current) => current === tool ? null : tool)}
                  />
                ))}
              </View>
              <View style={styles.placedItems}>
                {windows.map((item, index) => (
                  <PlacedItemChip key={item.id} label={`Ventana ${index + 1}`} onRemove={() => removeWindow(item.id)} />
                ))}
                {hazards.map((item, index) => (
                  <PlacedItemChip key={item.id} label={`${hazardLabel[item.kind]} ${index + 1}`} onRemove={() => removeHazard(item.id)} />
                ))}
                {furniture.map((item, index) => (
                  <PlacedItemChip key={item.id} label={`${furnitureLabel[item.kind]} ${index + 1}`} onRemove={() => removeFurniture(item.id)} />
                ))}
                {windows.length + hazards.length + furniture.length === 0 ? (
                  <Text style={styles.emptyObjects}>Aún no has colocado elementos.</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.measurementRow}>
            <Measure label="ANCHO APROX." value={dimensions ? `${formatMeters(dimensions.widthM)} m` : '—'} />
            <View style={styles.measureDivider} />
            <Measure label="FONDO APROX." value={dimensions ? `${formatMeters(dimensions.depthM)} m` : '—'} />
            <View style={styles.measureDivider} />
            <Measure label="VÉRTICES" value={`${vertices.length}`} />
          </View>

          {loadError ? (
            <Text style={styles.errorText}>No se pudo leer el plano guardado. Puedes dibujarlo de nuevo.</Text>
          ) : null}
          {saved ? <Text style={styles.savedText}>Plano guardado en este dispositivo.</Text> : null}

          <View style={styles.actionsRow}>
            <ActionButton label="Deshacer" onPress={undoLastPoint} disabled={vertices.length === 0} secondary />
            <ActionButton label="Borrar" onPress={clearPerimeter} disabled={vertices.length === 0} secondary />
            {isClosed ? (
              <ActionButton label="Editar" onPress={() => { setIsClosed(false); setPlacementTool(null); }} secondary />
            ) : (
              <ActionButton label="Cerrar" onPress={closePerimeter} disabled={vertices.length < 3} />
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={!isClosed || isLoading || isSaving}
            onPress={saveRoom}
            style={({ pressed }) => [
              styles.saveButton,
              (!isClosed || isLoading || isSaving) && styles.saveButtonDisabled,
              pressed && isClosed && styles.pressed,
            ]}>
            <Text style={styles.saveButtonText}>{isSaving ? 'Guardando…' : 'Guardar plano'}</Text>
          </Pressable>
          <Text style={styles.footerNote}>
            El plano manual guarda el contorno, las ventanas, los riesgos y los muebles en este dispositivo. Las medidas de los elementos son aproximadas.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ToolButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.toolButton, active && styles.toolButtonActive, pressed && styles.pressed]}>
      <Text style={[styles.toolButtonText, active && styles.toolButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function PlacedItemChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${label}`} onPress={onRemove} style={styles.placedItemChip}>
      <Text style={styles.placedItemText}>{label}</Text>
      <Text style={styles.removeGlyph}>×</Text>
    </Pressable>
  );
}

function Measure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.measure}>
      <Text style={styles.measureLabel}>{label}</Text>
      <Text style={styles.measureValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary && styles.actionButtonSecondary,
        disabled && styles.actionButtonDisabled,
        pressed && !disabled && styles.pressed,
      ]}>
      <Text style={[styles.actionText, secondary && styles.actionTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

function gridPointToMeters(point: GridPoint): Point2D {
  return {
    xM: point.column * CELL_SIZE_M,
    yM: (GRID_ROWS - point.row) * CELL_SIZE_M,
  };
}

function canvasEventToMeters(event: GestureResponderEvent, canvasWidth: number): Point2D {
  const scale = canvasWidth / VIEW_WIDTH;
  const viewX = event.nativeEvent.locationX / scale;
  const viewY = event.nativeEvent.locationY / scale;
  return {
    xM: ((viewX - GRID_ORIGIN_X) / GRID_STEP) * CELL_SIZE_M,
    yM: (GRID_ROWS - (viewY - GRID_ORIGIN_Y) / GRID_STEP) * CELL_SIZE_M,
  };
}

function isHazardTool(tool: PlacementTool): tool is Extract<PlacementTool, 'radiator' | 'air_conditioner' | 'draft'> {
  return tool === 'radiator' || tool === 'air_conditioner' || tool === 'draft';
}

function makeHazard(roomId: string, kind: HazardKind, point: Point2D): Hazard {
  return {
    id: `${roomId}-${kind}-${Date.now()}`,
    kind,
    footprint: rectangleAround(point, HAZARD_SIZE_M, HAZARD_SIZE_M),
    influenceRadiusM: kind === 'radiator' || kind === 'air_conditioner' ? 0.75 : 0.5,
    severity: 2,
    notes: null,
  };
}

function rectangleAround(center: Point2D, widthM: number, depthM: number): Point2D[] {
  const halfWidth = widthM / 2;
  const halfDepth = depthM / 2;
  return [
    { xM: center.xM - halfWidth, yM: center.yM - halfDepth },
    { xM: center.xM + halfWidth, yM: center.yM - halfDepth },
    { xM: center.xM + halfWidth, yM: center.yM + halfDepth },
    { xM: center.xM - halfWidth, yM: center.yM + halfDepth },
  ];
}

function isPointInsidePolygon(point: Point2D, polygon: readonly Point2D[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const currentPoint = polygon[index];
    const previousPoint = polygon[previous];
    if (!currentPoint || !previousPoint) continue;
    const crosses =
      (currentPoint.yM > point.yM) !== (previousPoint.yM > point.yM) &&
      point.xM < ((previousPoint.xM - currentPoint.xM) * (point.yM - currentPoint.yM)) /
        (previousPoint.yM - currentPoint.yM) + currentPoint.xM;
    if (crosses) inside = !inside;
  }
  return inside;
}

function findNearestWall(point: Point2D, roomPoints: readonly Point2D[]) {
  let nearest: { index: number; distanceM: number; alongM: number; lengthM: number } | null = null;

  for (let index = 0; index < roomPoints.length; index += 1) {
    const start = roomPoints[index];
    const end = roomPoints[(index + 1) % roomPoints.length];
    if (!start || !end) continue;
    const dx = end.xM - start.xM;
    const dy = end.yM - start.yM;
    const lengthM = Math.hypot(dx, dy);
    if (lengthM === 0) continue;
    const ratio = clamp(((point.xM - start.xM) * dx + (point.yM - start.yM) * dy) / (lengthM * lengthM), 0, 1);
    const projection = { xM: start.xM + dx * ratio, yM: start.yM + dy * ratio };
    const distanceM = distance(point, projection);
    if (!nearest || distanceM < nearest.distanceM) {
      nearest = { index, distanceM, alongM: ratio * lengthM, lengthM };
    }
  }

  return nearest;
}

function distance(first: Point2D, second: Point2D) {
  return Math.hypot(second.xM - first.xM, second.yM - first.yM);
}

function pointAtDistance(start: Point2D, end: Point2D, alongM: number, wallLengthM: number): Point2D {
  if (wallLengthM === 0) return start;
  const ratio = alongM / wallLengthM;
  return { xM: start.xM + (end.xM - start.xM) * ratio, yM: start.yM + (end.yM - start.yM) * ratio };
}

function pointToSvg(point: Point2D) {
  return {
    x: GRID_ORIGIN_X + (point.xM / CELL_SIZE_M) * GRID_STEP,
    y: GRID_ORIGIN_Y + (GRID_ROWS - point.yM / CELL_SIZE_M) * GRID_STEP,
  };
}

function pointToSvgString(point: Point2D) {
  const svgPoint = pointToSvg(point);
  return `${svgPoint.x},${svgPoint.y}`;
}

function polygonCenter(points: readonly Point2D[]): Point2D {
  const total = points.reduce((center, point) => ({ xM: center.xM + point.xM, yM: center.yM + point.yM }), { xM: 0, yM: 0 });
  return { xM: total.xM / points.length, yM: total.yM / points.length };
}

function signedArea(points: GridPoint[]) {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length];
    return area + point.column * next.row - next.column * point.row;
  }, 0) / 2;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function formatMeters(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1).replace('.', ',');
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { alignItems: 'center', paddingHorizontal: 18, paddingBottom: 26 },
  content: { width: '100%', maxWidth: 620, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 6, gap: 12 },
  closeButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card },
  closeGlyph: { color: COLORS.forest, fontSize: 34, lineHeight: 38, marginTop: -4 },
  headerText: { flex: 1, gap: 1 },
  eyebrow: { color: COLORS.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { color: COLORS.forest, fontSize: 25, fontWeight: '700' },
  headerSpacer: { width: 42 },
  instructionsCard: { backgroundColor: COLORS.card, borderRadius: 18, padding: 16, gap: 6 },
  instructionsTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  instructionsBody: { color: COLORS.muted, fontSize: 13, lineHeight: 19 },
  objectsCard: { backgroundColor: COLORS.card, borderRadius: 18, padding: 15, gap: 10 },
  objectsTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  objectsHint: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  toolButton: { minHeight: 38, borderRadius: 12, borderWidth: 1, borderColor: COLORS.line, backgroundColor: '#FAFAF6', paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  toolButtonActive: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  toolButtonText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  toolButtonTextActive: { color: COLORS.card },
  placedItems: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  placedItemChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, backgroundColor: '#EEF2EC', paddingHorizontal: 9, paddingVertical: 6 },
  placedItemText: { color: COLORS.text, fontSize: 11, fontWeight: '600' },
  removeGlyph: { color: COLORS.muted, fontSize: 16, lineHeight: 17, fontWeight: '700' },
  emptyObjects: { color: COLORS.muted, fontSize: 11 },
  canvasCard: { position: 'relative', alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card, borderRadius: 22, paddingVertical: 8, paddingHorizontal: 6, overflow: 'hidden' },
  canvasTouchArea: { backgroundColor: '#FAFAF6', borderRadius: 16, overflow: 'hidden' },
  canvasMessage: { position: 'absolute', top: 16, alignSelf: 'center', backgroundColor: '#FFFFFFE8', color: COLORS.muted, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, fontSize: 12 },
  canvasHint: { position: 'absolute', top: '48%', alignSelf: 'center', color: '#A0AAA2', backgroundColor: '#FAFAF6CC', fontSize: 13, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  scaleCaption: { position: 'absolute', right: 15, bottom: 13, backgroundColor: '#FFFFFFE8', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 4 },
  scaleText: { color: COLORS.muted, fontSize: 10, fontWeight: '600' },
  measurementRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 16, paddingVertical: 13, paddingHorizontal: 8 },
  measure: { flex: 1, alignItems: 'center', gap: 4 },
  measureLabel: { color: COLORS.muted, fontSize: 8, fontWeight: '700', letterSpacing: 0.4, textAlign: 'center' },
  measureValue: { color: COLORS.forest, fontSize: 16, fontWeight: '700' },
  measureDivider: { width: 1, height: 28, backgroundColor: COLORS.line },
  errorText: { color: '#B54E48', fontSize: 12, textAlign: 'center' },
  savedText: { color: COLORS.forest, fontSize: 12, textAlign: 'center', fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.forest, borderRadius: 13, paddingHorizontal: 8 },
  actionButtonSecondary: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.line },
  actionButtonDisabled: { opacity: 0.42 },
  actionText: { color: COLORS.card, fontSize: 13, fontWeight: '700' },
  actionTextSecondary: { color: COLORS.forest },
  saveButton: { minHeight: 52, borderRadius: 15, backgroundColor: COLORS.forest, alignItems: 'center', justifyContent: 'center' },
  saveButtonDisabled: { opacity: 0.42 },
  saveButtonText: { color: COLORS.card, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.78 },
  footerNote: { color: COLORS.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', paddingHorizontal: 10 },
});
