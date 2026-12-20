import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { ClipPath, Defs, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import type { Room } from '@/domain/types';
import type { RoomCameraGuideProps } from '@/features/rooms/room-camera-guide';
import type { RoomPlanCaptureProps } from '@/features/rooms/room-plan-capture';
import { RoomEditor } from '@/features/rooms/room-editor';

const colors = {
  background: '#F6F4ED',
  paper: '#FFFFFF',
  green: '#124638',
  greenSoft: '#E4F0E9',
  text: '#173B32',
  muted: '#74817B',
  line: '#E8E5DC',
  optimal: '#8FC8A8',
  viable: '#F2C46E',
  avoid: '#E98279',
  shade: '#E5EDE5',
};

type Season = 'winter' | 'summer';
type HeatLevel = 'optimal' | 'viable' | 'avoid' | 'shade';

const heatLevels: Record<HeatLevel, string> = {
  optimal: colors.optimal,
  viable: colors.viable,
  avoid: colors.avoid,
  shade: colors.shade,
};

const heatBySeason: Record<Season, HeatLevel[][]> = {
  winter: [
    ['viable', 'viable', 'shade', 'shade', 'shade', 'shade', 'shade', 'shade', 'viable', 'viable'],
    ['viable', 'optimal', 'optimal', 'shade', 'shade', 'shade', 'shade', 'optimal', 'optimal', 'viable'],
    ['shade', 'optimal', 'optimal', 'optimal', 'shade', 'shade', 'optimal', 'optimal', 'shade', 'avoid'],
    ['shade', 'shade', 'optimal', 'optimal', 'optimal', 'optimal', 'optimal', 'shade', 'shade', 'avoid'],
    ['shade', 'shade', 'shade', 'optimal', 'optimal', 'optimal', 'shade', 'shade', 'viable', 'avoid'],
    ['viable', 'shade', 'shade', 'shade', 'viable', 'viable', 'shade', 'viable', 'avoid', 'avoid'],
    ['viable', 'viable', 'shade', 'viable', 'viable', 'viable', 'viable', 'avoid', 'avoid', 'viable'],
  ],
  summer: [
    ['avoid', 'avoid', 'viable', 'shade', 'shade', 'shade', 'shade', 'shade', 'viable', 'viable'],
    ['avoid', 'viable', 'optimal', 'optimal', 'shade', 'shade', 'optimal', 'optimal', 'viable', 'viable'],
    ['viable', 'optimal', 'optimal', 'optimal', 'optimal', 'optimal', 'optimal', 'optimal', 'shade', 'avoid'],
    ['shade', 'shade', 'optimal', 'optimal', 'optimal', 'optimal', 'optimal', 'shade', 'shade', 'avoid'],
    ['shade', 'shade', 'shade', 'optimal', 'optimal', 'optimal', 'shade', 'shade', 'viable', 'avoid'],
    ['viable', 'shade', 'shade', 'shade', 'viable', 'viable', 'shade', 'viable', 'avoid', 'avoid'],
    ['viable', 'viable', 'shade', 'viable', 'viable', 'viable', 'viable', 'avoid', 'avoid', 'viable'],
  ],
};

const observations = [
  { label: 'Sol directo', detail: 'El sol llega directamente a este punto.' },
  { label: 'Luz indirecta', detail: 'Hay luz natural, sin sol directo.' },
  { label: 'Sombra o poca luz', detail: 'El punto permanece mayormente en sombra.' },
];

export default function HomeScreen() {
  const [season, setSeason] = useState<Season>('summer');
  const [roomPickerVisible, setRoomPickerVisible] = useState(false);
  const [observationVisible, setObservationVisible] = useState(false);
  const [editorVisible, setEditorVisible] = useState(false);
  const [roomCameraGuideVisible, setRoomCameraGuideVisible] = useState(false);
  const [roomPlanVisible, setRoomPlanVisible] = useState(false);
  const [RoomCameraGuideScreen, setRoomCameraGuideScreen] = useState<ComponentType<RoomCameraGuideProps> | null>(null);
  const [RoomPlanCaptureScreen, setRoomPlanCaptureScreen] = useState<ComponentType<RoomPlanCaptureProps> | null>(null);
  const [lightObservation, setLightObservation] = useState<string | null>(null);
  const [savedRoom, setSavedRoom] = useState<Room | null>(null);

  const handleRoomSaved = useCallback((room: Room) => {
    setSavedRoom(room);
    setRoomCameraGuideVisible(false);
    setRoomPlanVisible(false);
    Alert.alert('Plano creado', 'Se guardó el contorno. Revisa las ventanas, riesgos y muebles desde «Editar plano manual».');
  }, []);

  async function openRoomCameraGuide() {
    setRoomPickerVisible(false);
    try {
      const { RoomCameraGuide } = await import('@/features/rooms/room-camera-guide');
      setRoomCameraGuideScreen(() => RoomCameraGuide);
      setRoomCameraGuideVisible(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cargar la cámara.';
      Alert.alert('Escáner no disponible', message);
    }
  }

  async function openLiDARScan() {
    setRoomPickerVisible(false);
    try {
      const { RoomPlanCapture } = await import('@/features/rooms/room-plan-capture');
      setRoomPlanCaptureScreen(() => RoomPlanCapture);
      setRoomPlanVisible(true);
    } catch {
      Alert.alert(
        'RoomPlan requiere la IPA nativa',
        'Expo Go no contiene RoomPlan. En la IPA, usa el iPhone 17 Pro Max con LiDAR; los demás modelos pueden usar el escaneo guiado o el editor manual.',
      );
    }
  }

  useEffect(() => {
    let active = true;

    AsyncStorage.getItem('plant-place:room:v1:salon-demo')
      .then((storedRoom) => {
        if (!active) return;
        if (!storedRoom) {
          setSavedRoom(null);
          return;
        }

        const room = JSON.parse(storedRoom) as Room;
        setSavedRoom(room.walls.length >= 3 ? room : null);
      })
      .catch(() => {
        if (active) setSavedRoom(null);
      });

    return () => {
      active = false;
    };
  }, [editorVisible]);

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          <View style={styles.header}>
            <View style={styles.headerTitles}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Elegir estancia"
                onPress={() => setRoomPickerVisible(true)}
                style={styles.roomSelector}>
                <Text style={styles.roomTitle}>Salón</Text>
                <Text style={styles.chevron}>⌄</Text>
              </Pressable>
              <View style={styles.orientationRow}>
                <Text style={styles.orientationText}>Norte sin calibrar</Text>
                <View style={styles.demoBadge}>
                  <Text style={styles.demoBadgeText}>DEMO</Text>
                </View>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Calibrar brújula"
              onPress={() =>
                Alert.alert(
                  'Calibrar brújula',
                  'La calibración se conectará cuando añadamos ubicación, brújula y ajuste manual del norte.',
                )
              }
              style={styles.compassButton}>
              <Text style={styles.compassNorth}>N</Text>
              <Text style={styles.compassArrow}>➤</Text>
            </Pressable>
          </View>

          <View style={styles.seasonToggle} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: season === 'winter' }}
              onPress={() => setSeason('winter')}
              style={[styles.seasonOption, season === 'winter' && styles.seasonSelected]}>
              <Text style={[styles.seasonText, season === 'winter' && styles.seasonTextSelected]}>
                Invierno
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: season === 'summer' }}
              onPress={() => setSeason('summer')}
              style={[styles.seasonOption, season === 'summer' && styles.seasonSelected]}>
              <Text style={[styles.seasonText, season === 'summer' && styles.seasonTextSelected]}>
                Verano
              </Text>
            </Pressable>
          </View>

          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Mapa de luz</Text>
              <Text style={styles.sectionSubtitle}>
                {season === 'summer' ? 'Solsticio de verano' : 'Solsticio de invierno'}
              </Text>
            </View>
            <Text style={styles.sampleLabel}>
              {savedRoom ? 'CONTORNO GUARDADO · LUZ DEMO' : 'VISTA DE EJEMPLO'}
            </Text>
          </View>

          <View style={styles.mapCard}>
            {savedRoom ? (
              <SavedRoomMap room={savedRoom} season={season} />
            ) : (
              <View
                accessibilityLabel="Plano de ejemplo con zonas óptimas, viables y a evitar"
                style={styles.mapCanvas}>
                <View style={styles.roomOutline}>
                  <View style={styles.heatGrid}>
                    {heatBySeason[season].map((row, rowIndex) => (
                      <View key={`row-${rowIndex}`} style={styles.heatRow}>
                        {row.map((level, columnIndex) => (
                          <View
                            key={`cell-${rowIndex}-${columnIndex}`}
                            style={[styles.heatCell, { backgroundColor: heatLevels[level] }]}
                          />
                        ))}
                      </View>
                    ))}
                  </View>

                  <View style={styles.sofa}>
                    <View style={styles.sofaBack} />
                    <View style={styles.sofaSeat} />
                  </View>
                  <View style={styles.coffeeTable} />
                  <View style={styles.chairLeft} />
                  <View style={styles.chairRight} />

                  <View style={styles.plantPin}>
                    <Text style={styles.plantPinLeaf}>✦</Text>
                  </View>
                  <View style={styles.optimalLabel}>
                    <Text style={styles.optimalLabelText}>Óptima</Text>
                  </View>

                  <View style={styles.doorGap} />
                  <View style={styles.windowLine} />
                </View>

                <View style={styles.radiatorTag}>
                  <Text style={styles.radiatorIcon}>≋</Text>
                  <Text style={styles.radiatorText}>Radiador</Text>
                </View>
                <Text style={styles.windowCaption}>Ventana · 1,6 m</Text>
              </View>
            )}

            <View style={styles.legend}>
              <LegendItem color={colors.optimal} label="Óptima" />
              <LegendItem color={colors.viable} label="Viable" />
              <LegendItem color={colors.avoid} label="Evitar" />
            </View>
          </View>

          <View style={styles.plantCard}>
            <View style={styles.plantHeader}>
              <View style={styles.plantThumb}>
                <Text style={styles.plantEmoji}>🪴</Text>
              </View>
              <View style={styles.plantInfo}>
                <View style={styles.plantNameRow}>
                  <Text style={styles.plantName}>Monstera deliciosa</Text>
                  <View style={styles.examplePill}>
                    <Text style={styles.examplePillText}>Ejemplo</Text>
                  </View>
                </View>
                <Text style={styles.plantLight}>Luz indirecta · perfil por confirmar</Text>
              </View>
            </View>

            <View style={styles.metricsRow}>
              <MetricChip icon="☼" value="DLI —" />
              <MetricChip icon="◷" value="Sol —" />
              <MetricChip icon="♧" value="Toxicidad —" />
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setObservationVisible(true)}
              style={({ pressed }) => [styles.verifyButton, pressed && styles.buttonPressed]}>
              <Text style={styles.verifyButtonText}>Verificar luz aquí</Text>
            </Pressable>
            {lightObservation ? (
              <Text style={styles.observationStatus}>Observación de esta sesión: {lightObservation}</Text>
            ) : (
              <Text style={styles.cardFootnote}>El mapa es ilustrativo; aún no usa mediciones reales.</Text>
            )}
          </View>
        </View>
      </ScrollView>

      <Modal
        animationType="fade"
        transparent
        visible={roomPickerVisible}
        onRequestClose={() => setRoomPickerVisible(false)}>
        <ModalBackdrop onClose={() => setRoomPickerVisible(false)}>
          <Text style={styles.modalEyebrow}>ESTANCIAS</Text>
          <Text style={styles.modalTitle}>Salón</Text>
          <Text style={styles.modalBody}>
            Fotografía las paredes y crea un contorno editable, o dibuja la estancia y coloca sus elementos manualmente.
          </Text>
          <Pressable
            onPress={openRoomCameraGuide}
            style={styles.modalButton}>
            <Text style={styles.modalButtonText}>Escaneo guiado con cámara</Text>
          </Pressable>
          <Pressable
            onPress={openLiDARScan}
            style={styles.modalButtonSecondary}>
            <Text style={styles.modalButtonSecondaryText}>Escaneo espacial · LiDAR</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setRoomPickerVisible(false);
              setEditorVisible(true);
            }}
            style={styles.modalButtonSecondary}>
            <Text style={styles.modalButtonSecondaryText}>Crear o editar plano manual</Text>
          </Pressable>
          <Pressable onPress={() => setRoomPickerVisible(false)} style={styles.modalButton}>
            <Text style={styles.modalButtonSecondaryText}>Cancelar</Text>
          </Pressable>
        </ModalBackdrop>
      </Modal>

      <Modal
        animationType="slide"
        presentationStyle="fullScreen"
        visible={editorVisible}
        onRequestClose={() => setEditorVisible(false)}>
        <RoomEditor
          roomId="salon-demo"
          roomName="Salón"
          onClose={() => setEditorVisible(false)}
        />
      </Modal>

      <Modal
        animationType="slide"
        presentationStyle="fullScreen"
        visible={roomCameraGuideVisible}
        onRequestClose={() => setRoomCameraGuideVisible(false)}>
        {RoomCameraGuideScreen ? (
          <RoomCameraGuideScreen
            roomId="salon-demo"
            roomName="Salón"
            onClose={() => setRoomCameraGuideVisible(false)}
            onRoomSaved={handleRoomSaved}
          />
        ) : null}
      </Modal>

      <Modal
        animationType="slide"
        presentationStyle="fullScreen"
        visible={roomPlanVisible}
        onRequestClose={() => setRoomPlanVisible(false)}>
        {RoomPlanCaptureScreen ? (
          <RoomPlanCaptureScreen
            roomId="salon-demo"
            roomName="Salón"
            onClose={() => setRoomPlanVisible(false)}
            onRoomSaved={handleRoomSaved}
          />
        ) : null}
      </Modal>

      <Modal
        animationType="fade"
        transparent
        visible={observationVisible}
        onRequestClose={() => setObservationVisible(false)}>
        <ModalBackdrop onClose={() => setObservationVisible(false)}>
          <Text style={styles.modalEyebrow}>COMPROBACIÓN EN EL PUNTO</Text>
          <Text style={styles.modalTitle}>¿Qué luz observas ahora?</Text>
          <Text style={styles.modalBody}>
            iOS no expone una lectura de luz ambiental para esta app. Esta observación es manual y no calcula DLI.
          </Text>
          {observations.map((observation) => (
            <Pressable
              key={observation.label}
              onPress={() => {
                setLightObservation(observation.label);
                setObservationVisible(false);
              }}
              style={styles.observationOption}>
              <Text style={styles.observationOptionTitle}>{observation.label}</Text>
              <Text style={styles.observationOptionDetail}>{observation.detail}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setObservationVisible(false)} style={styles.cancelButton}>
            <Text style={styles.cancelButtonText}>Cancelar</Text>
          </Pressable>
        </ModalBackdrop>
      </Modal>
    </SafeAreaView>
  );
}

function SavedRoomMap({ room, season }: { room: Room; season: Season }) {
  const vertices = room.walls.map((wall) => wall.start);
  const xValues = vertices.map((point) => point.xM);
  const yValues = vertices.map((point) => point.yM);
  const minX = Math.min(...xValues);
  const maxX = Math.max(...xValues);
  const minY = Math.min(...yValues);
  const maxY = Math.max(...yValues);
  const roomWidthM = Math.max(maxX - minX, room.gridCellSizeM);
  const roomDepthM = Math.max(maxY - minY, room.gridCellSizeM);

  const target = { x: 30, y: 18, width: 300, height: 224 };
  const scale = Math.min(target.width / roomWidthM, target.height / roomDepthM);
  const drawnWidth = roomWidthM * scale;
  const drawnHeight = roomDepthM * scale;
  const offsetX = target.x + (target.width - drawnWidth) / 2;
  const offsetY = target.y + (target.height - drawnHeight) / 2;
  const points = vertices
    .map((point) => `${offsetX + (point.xM - minX) * scale},${offsetY + (maxY - point.yM) * scale}`)
    .join(' ');
  const toMapPoint = (point: { xM: number; yM: number }) => ({
    x: offsetX + (point.xM - minX) * scale,
    y: offsetY + (maxY - point.yM) * scale,
  });
  const heatRows = heatBySeason[season];
  const cellWidth = drawnWidth / heatRows[0].length;
  const cellHeight = drawnHeight / heatRows.length;

  return (
    <View
      accessibilityLabel={`Contorno guardado de ${room.name}; el mapa de color sigue siendo ilustrativo`}
      style={styles.mapCanvas}>
      <Svg width="100%" height="100%" viewBox="0 0 360 286">
        <Rect x={0} y={0} width={360} height={286} fill="#F7F6F0" />
        {Array.from({ length: 13 }, (_, index) => (
          <Line
            key={`background-vertical-${index}`}
            x1={index * 30}
            y1={0}
            x2={index * 30}
            y2={260}
            stroke="#E6E7E1"
            strokeWidth={1}
          />
        ))}
        {Array.from({ length: 10 }, (_, index) => (
          <Line
            key={`background-horizontal-${index}`}
            x1={0}
            y1={index * 28}
            x2={360}
            y2={index * 28}
            stroke="#E6E7E1"
            strokeWidth={1}
          />
        ))}

        <Defs>
          <ClipPath id="saved-room-perimeter">
            <Polygon points={points} />
          </ClipPath>
        </Defs>
        <G clipPath="url(#saved-room-perimeter)">
          {heatRows.flatMap((row, rowIndex) =>
            row.map((level, columnIndex) => (
              <Rect
                key={`saved-cell-${rowIndex}-${columnIndex}`}
                x={offsetX + columnIndex * cellWidth}
                y={offsetY + rowIndex * cellHeight}
                width={cellWidth}
                height={cellHeight}
                fill={heatLevels[level]}
                stroke="#FFFFFFB8"
                strokeWidth={1}
              />
            )),
          )}
          {(room.hazards ?? []).map((hazard) => (
            <Polygon
              key={hazard.id}
              points={hazard.footprint.map((point) => {
                const mapped = toMapPoint(point);
                return `${mapped.x},${mapped.y}`;
              }).join(' ')}
              fill="rgba(218, 104, 96, 0.60)"
              stroke="#B84F49"
              strokeWidth={1.4}
            />
          ))}
          {(room.furniture ?? []).map((item) => (
            <Polygon
              key={item.id}
              points={item.footprint.map((point) => {
                const mapped = toMapPoint(point);
                return `${mapped.x},${mapped.y}`;
              }).join(' ')}
              fill="rgba(235, 231, 219, 0.96)"
              stroke="#68766D"
              strokeWidth={1.6}
            />
          ))}
          {(room.windows ?? []).map((windowItem) => {
            const wall = room.walls.find((item) => item.id === windowItem.wallId);
            if (!wall) return null;
            const dx = wall.end.xM - wall.start.xM;
            const dy = wall.end.yM - wall.start.yM;
            const length = Math.hypot(dx, dy);
            if (length === 0) return null;
            const start = toMapPoint({
              xM: wall.start.xM + (dx / length) * windowItem.offsetAlongWallM,
              yM: wall.start.yM + (dy / length) * windowItem.offsetAlongWallM,
            });
            const endDistance = windowItem.offsetAlongWallM + windowItem.widthM;
            const end = toMapPoint({
              xM: wall.start.xM + (dx / length) * endDistance,
              yM: wall.start.yM + (dy / length) * endDistance,
            });
            return (
              <Line
                key={windowItem.id}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke="#3D9CB4"
                strokeWidth={5}
                strokeLinecap="round"
              />
            );
          })}
        </G>
        <Polygon
          points={points}
          fill="none"
          stroke="#565C57"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <SvgText
          x={180}
          y={278}
          fill={colors.muted}
          fontSize={11}
          fontWeight="600"
          textAnchor="middle">
          {`${formatMeters(roomWidthM)} × ${formatMeters(roomDepthM)} m`}
        </SvgText>
      </Svg>
    </View>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function MetricChip({ icon, value }: { icon: string; value: string }) {
  return (
    <View style={styles.metricChip}>
      <Text style={styles.metricIcon}>{icon}</Text>
      <Text numberOfLines={1} style={styles.metricText}>
        {value}
      </Text>
    </View>
  );
}

function formatMeters(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1).replace('.', ',');
}

function ModalBackdrop({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <View style={styles.modalBackdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar diálogo" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={styles.modalCard}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24, alignItems: 'center' },
  content: { width: '100%', maxWidth: 620, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingBottom: 4 },
  headerTitles: { gap: 3 },
  roomSelector: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roomTitle: { color: colors.green, fontSize: 34, fontWeight: '700', letterSpacing: -1.1 },
  chevron: { color: colors.green, fontSize: 27, marginTop: -7 },
  orientationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  orientationText: { color: colors.muted, fontSize: 16 },
  demoBadge: { backgroundColor: '#EBE9DF', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3 },
  demoBadgeText: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7 },
  compassButton: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: '#C8D0C9', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9F8F3' },
  compassNorth: { color: colors.muted, fontSize: 10, fontWeight: '700', position: 'absolute', top: 5 },
  compassArrow: { color: colors.green, fontSize: 24, transform: [{ rotate: '-90deg' }], marginTop: 5 },
  seasonToggle: { flexDirection: 'row', backgroundColor: '#EAE8DF', borderRadius: 30, padding: 5, height: 54 },
  seasonOption: { flex: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 26 },
  seasonSelected: { backgroundColor: colors.paper, shadowColor: '#1C382E', shadowOpacity: 0.1, shadowRadius: 7, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  seasonText: { color: colors.muted, fontSize: 16, fontWeight: '500' },
  seasonTextSelected: { color: colors.green, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -8 },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  sectionSubtitle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  sampleLabel: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.8 },
  mapCard: { backgroundColor: colors.paper, borderRadius: 24, padding: 12, borderWidth: 1, borderColor: '#F0EEE8' },
  mapCanvas: { height: 286, backgroundColor: '#F7F6F0', borderRadius: 18, overflow: 'hidden', justifyContent: 'center' },
  roomOutline: { position: 'absolute', left: '12%', right: '12%', top: 22, bottom: 34, borderWidth: 3, borderColor: '#565C57', backgroundColor: '#F9F8F2' },
  heatGrid: { position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, overflow: 'hidden' },
  heatRow: { flex: 1, flexDirection: 'row' },
  heatCell: { flex: 1, borderWidth: 0.65, borderColor: 'rgba(255,255,255,0.64)' },
  sofa: { position: 'absolute', top: '7%', left: '33%', width: '37%', height: 33, borderColor: '#7F8980', borderWidth: 1.5, borderRadius: 8, backgroundColor: 'rgba(250,248,241,0.80)', justifyContent: 'center', padding: 4 },
  sofaBack: { height: 6, borderRadius: 4, backgroundColor: 'rgba(200,208,198,0.75)' },
  sofaSeat: { flex: 1, marginTop: 3, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.54)' },
  coffeeTable: { position: 'absolute', top: '42%', left: '42%', width: '19%', height: 29, borderWidth: 1.4, borderColor: '#8A948B', borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.55)' },
  chairLeft: { position: 'absolute', top: '39%', left: '24%', width: 25, height: 37, borderWidth: 1.4, borderColor: '#879188', borderRadius: 7, backgroundColor: 'rgba(250,248,241,0.72)', transform: [{ rotate: '-18deg' }] },
  chairRight: { position: 'absolute', top: '37%', right: '22%', width: 25, height: 37, borderWidth: 1.4, borderColor: '#879188', borderRadius: 7, backgroundColor: 'rgba(250,248,241,0.72)', transform: [{ rotate: '14deg' }] },
  plantPin: { position: 'absolute', top: '59%', left: '47%', width: 44, height: 44, borderRadius: 23, borderWidth: 3, borderColor: colors.paper, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', shadowColor: '#173B32', shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  plantPinLeaf: { color: colors.paper, fontSize: 23, lineHeight: 27 },
  optimalLabel: { position: 'absolute', top: '64%', left: '59%', backgroundColor: 'rgba(255,255,255,0.88)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9 },
  optimalLabelText: { color: colors.green, fontSize: 13, fontWeight: '700' },
  doorGap: { position: 'absolute', left: -4, top: '31%', width: 8, height: 34, backgroundColor: '#F7F6F0' },
  windowLine: { position: 'absolute', bottom: -3, left: '31%', width: '38%', height: 7, backgroundColor: '#F7F6F0', borderTopWidth: 2, borderBottomWidth: 2, borderColor: '#77847B' },
  radiatorTag: { position: 'absolute', right: 3, top: '46%', alignItems: 'center', width: 52 },
  radiatorIcon: { color: '#D56B68', fontSize: 24, fontWeight: '700', lineHeight: 25 },
  radiatorText: { color: '#6E726D', fontSize: 9, textAlign: 'center' },
  windowCaption: { position: 'absolute', bottom: 8, alignSelf: 'center', color: '#626B65', fontSize: 11, backgroundColor: '#F7F6F0', paddingHorizontal: 8 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 22, paddingTop: 13, paddingBottom: 3 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 11, height: 11, borderRadius: 6 },
  legendLabel: { color: colors.muted, fontSize: 13 },
  plantCard: { backgroundColor: colors.paper, borderRadius: 24, borderWidth: 1, borderColor: '#F0EEE8', padding: 16, gap: 15 },
  plantHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  plantThumb: { width: 64, height: 64, borderRadius: 16, backgroundColor: '#E8F0E7', alignItems: 'center', justifyContent: 'center' },
  plantEmoji: { fontSize: 32 },
  plantInfo: { flex: 1, gap: 4 },
  plantNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  plantName: { color: colors.green, fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  examplePill: { backgroundColor: colors.greenSoft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  examplePillText: { color: colors.green, fontSize: 10, fontWeight: '700' },
  plantLight: { color: colors.muted, fontSize: 13 },
  metricsRow: { flexDirection: 'row', gap: 7 },
  metricChip: { flex: 1, minHeight: 42, borderRadius: 13, borderWidth: 1, borderColor: '#E7E4DA', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 5 },
  metricIcon: { color: colors.green, fontSize: 18, fontWeight: '600' },
  metricText: { color: colors.text, fontSize: 11, fontWeight: '600', flexShrink: 1 },
  verifyButton: { backgroundColor: colors.green, borderRadius: 14, minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  verifyButtonText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  buttonPressed: { opacity: 0.82 },
  cardFootnote: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: -7 },
  observationStatus: { color: colors.green, fontSize: 12, textAlign: 'center', marginTop: -7 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(18,34,28,0.36)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  modalCard: { width: '100%', maxWidth: 440, backgroundColor: colors.paper, borderRadius: 24, padding: 22, gap: 12, shadowColor: '#000000', shadowOpacity: 0.15, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  modalEyebrow: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  modalTitle: { color: colors.green, fontSize: 22, fontWeight: '700' },
  modalBody: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  modalButton: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 13, backgroundColor: colors.green, marginTop: 4 },
  modalButtonText: { color: colors.paper, fontSize: 15, fontWeight: '700' },
  modalButtonSecondary: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 13, backgroundColor: '#F6F4ED', borderWidth: 1, borderColor: colors.line, marginTop: 4, paddingHorizontal: 10 },
  modalButtonSecondaryText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  observationOption: { borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 12, gap: 3 },
  observationOptionTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  observationOptionDetail: { color: colors.muted, fontSize: 12 },
  cancelButton: { alignItems: 'center', paddingVertical: 10 },
  cancelButtonText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
