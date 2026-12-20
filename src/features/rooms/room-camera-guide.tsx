import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions, type CameraView as CameraViewType } from 'expo-camera';
import { Directory, File, Paths } from 'expo-file-system';
import { useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Room } from '@/domain/types';
import type { LocalImageAnalysis } from '@/features/vision/native-plant-vision';

const STORAGE_PREFIX = 'plant-place:room:v1:';
const WALL_LABELS = ['Pared inicial', 'Pared a la derecha', 'Pared opuesta', 'Pared a la izquierda'];

export interface RoomCameraGuideProps {
  roomId: string;
  roomName: string;
  onClose: () => void;
  onRoomSaved: (room: Room) => void;
}

export function RoomCameraGuide({ roomId, roomName, onClose, onRoomSaved }: RoomCameraGuideProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraViewType>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [ultraWideLens, setUltraWideLens] = useState<string | null>(null);
  const [standardLens, setStandardLens] = useState<string | undefined>();
  const [selectedLens, setSelectedLens] = useState<string | undefined>();
  const [lensesChecked, setLensesChecked] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [wallPhotoUris, setWallPhotoUris] = useState<string[]>([]);
  const [wallAnalyses, setWallAnalyses] = useState<(LocalImageAnalysis | null)[]>([]);
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [nativeAnalysisAvailable, setNativeAnalysisAvailable] = useState<boolean | null>(null);
  const [widthInput, setWidthInput] = useState('4');
  const [depthInput, setDepthInput] = useState('3,5');
  const [isSaving, setIsSaving] = useState(false);

  const currentWallIndex = wallPhotoUris.length;
  const isUsingUltraWide = ultraWideLens !== null && selectedLens === ultraWideLens;

  async function handleCameraReady() {
    setCameraReady(true);
    if (Platform.OS !== 'ios') {
      setLensesChecked(true);
      return;
    }

    try {
      const lenses = await cameraRef.current?.getAvailableLensesAsync() ?? [];
      const ultraWide = lenses.find((lens) => lens.deviceType === 'AVCaptureDeviceTypeBuiltInUltraWideCamera');
      const standard = lenses.find((lens) => lens.deviceType === 'AVCaptureDeviceTypeBuiltInWideAngleCamera');
      setUltraWideLens(ultraWide?.deviceType ?? null);
      setStandardLens(standard?.deviceType);
      setSelectedLens((current) => current ?? ultraWide?.deviceType ?? standard?.deviceType);
    } catch {
      setUltraWideLens(null);
    } finally {
      setLensesChecked(true);
    }
  }

  async function openCamera() {
    if (currentWallIndex >= WALL_LABELS.length) return;

    if (!permission?.granted) {
      const response = await requestPermission();
      if (!response.granted) {
        Alert.alert(
          'Permiso de cámara',
          'Activa el acceso a la cámara en Ajustes del iPhone para fotografiar las paredes.',
        );
        return;
      }
    }

    setCameraReady(false);
    setPreviewUri(null);
    setCameraOpen(true);
  }

  async function takeWallPhoto() {
    if (!cameraRef.current || !cameraReady) return;

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.82 });
      if (photo?.uri) setPreviewUri(photo.uri);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Comprueba que la cámara esté disponible.';
      Alert.alert('No se pudo tomar la foto', message);
    }
  }

  async function keepWallPhoto() {
    if (!previewUri) return;

    try {
      const directory = new Directory(Paths.document, 'room-reference-photos');
      if (!directory.exists) directory.create({ intermediates: true, idempotent: true });

      const fileName = roomId + '-' + Date.now() + '-' + currentWallIndex + '.jpg';
      const destination = new File(directory, fileName);
      await new File(previewUri).copy(destination);
      setIsAnalyzingPhoto(true);
      let analysis: LocalImageAnalysis | null = null;
      try {
        const { analyzeImageOnDevice } = await import('@/features/vision/native-plant-vision');
        analysis = await analyzeImageOnDevice(destination.uri);
        setNativeAnalysisAvailable(true);
      } catch {
        setNativeAnalysisAvailable(false);
      } finally {
        setIsAnalyzingPhoto(false);
      }
      setWallPhotoUris((previous) => [...previous, destination.uri]);
      setWallAnalyses((previous) => [...previous, analysis]);
      setPreviewUri(null);
      setCameraOpen(false);
    } catch {
      Alert.alert('No se pudo guardar la foto', 'Vuelve a tomarla. La imagen no se ha añadido al plano.');
    }
  }

  async function saveRoom() {
    const widthM = Number(widthInput.trim().replace(',', '.'));
    const depthM = Number(depthInput.trim().replace(',', '.'));
    if (!Number.isFinite(widthM) || !Number.isFinite(depthM) || widthM < 1 || depthM < 1 || widthM > 30 || depthM > 30) {
      Alert.alert('Revisa las medidas', 'Introduce un ancho y un fondo entre 1 y 30 metros.');
      return;
    }
    if (wallPhotoUris.length === 0) {
      Alert.alert('Falta una foto', 'Fotografía al menos una pared antes de crear el plano guiado.');
      return;
    }

    setIsSaving(true);
    try {
      const createdAtISO = new Date().toISOString();
      const points = [
        { xM: 0, yM: 0 },
        { xM: widthM, yM: 0 },
        { xM: widthM, yM: depthM },
        { xM: 0, yM: depthM },
      ];
      const walls = points.map((start, index) => ({
        id: roomId + '-wall-' + index,
        start,
        end: points[(index + 1) % points.length],
        heightM: 2.5,
      }));
      const room: Room = {
        id: roomId,
        name: roomName,
        createdAtISO,
        walls,
        gridCellSizeM: 0.5,
        location: null,
        orientation: {
          planYAxisTrueBearingDeg: null,
          manualCorrectionDeg: 0,
          lastTrueHeadingDeg: null,
          compassAccuracy: null,
          calibratedAtISO: null,
        },
        windows: [],
        hazards: [],
        furniture: [],
        referencePhotos: wallPhotoUris.map((uri, index) => ({
          id: roomId + '-photo-' + index + '-' + Date.now(),
          wallId: walls[index].id,
          uri,
          caption: WALL_LABELS[index],
          detectedText: wallAnalyses[index]?.textLines ?? [],
          visualLabels: wallAnalyses[index]?.labels ?? [],
        })),
      };

      await AsyncStorage.setItem(STORAGE_PREFIX + roomId, JSON.stringify(room));
      onRoomSaved(room);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Vuelve a intentarlo.';
      Alert.alert('No se pudo guardar el plano', message);
    } finally {
      setIsSaving(false);
    }
  }

  if (cameraOpen) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={styles.cameraScreen}>
        {previewUri ? (
          <View style={styles.cameraStage}>
            <Image resizeMode="contain" source={{ uri: previewUri }} style={styles.cameraPreview} />
            <View style={styles.cameraOverlay}>
              <Text style={styles.cameraStep}>¿Te sirve esta foto?</Text>
              <Text style={styles.cameraHint}>{WALL_LABELS[currentWallIndex]}</Text>
              <View style={styles.cameraActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPreviewUri(null)}
                  style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Repetir</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => void keepWallPhoto()} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>Guardar foto</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.cameraStage}>
            <CameraView
              ref={cameraRef}
              facing="back"
              onCameraReady={() => void handleCameraReady()}
              responsiveOrientationWhenOrientationLocked
              selectedLens={Platform.OS === 'ios' ? selectedLens : undefined}
              style={styles.cameraPreview}
            />
            <View style={styles.cameraOverlay}>
              <View style={styles.cameraTopBar}>
                <Pressable accessibilityRole="button" onPress={() => setCameraOpen(false)} style={styles.closeCameraButton}>
                  <Text style={styles.closeCameraText}>‹  Volver</Text>
                </Pressable>
                {Platform.OS === 'ios' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ultraWideLens ? (isUsingUltraWide ? 'Usar lente estándar' : 'Usar gran angular') : 'Lente gran angular no disponible'}
                    disabled={!ultraWideLens || !lensesChecked}
                    onPress={() => setSelectedLens(isUsingUltraWide ? standardLens : ultraWideLens ?? undefined)}
                    style={[styles.lensButton, (!ultraWideLens || !lensesChecked) && styles.disabledButton]}>
                    <Text style={styles.lensButtonText}>
                      {!lensesChecked ? 'Detectando lente…' : ultraWideLens ? (isUsingUltraWide ? '0,5× Gran angular' : '1× Estándar') : 'Gran angular no disponible'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.cameraInstructionCard}>
                <Text style={styles.cameraStep}>
                  Pared {currentWallIndex + 1} de {WALL_LABELS.length}
                </Text>
                <Text style={styles.cameraHint}>
                  {WALL_LABELS[currentWallIndex]}. Toma la foto de frente e incluye la ventana y los obstáculos. Gira el iPhone para capturar en horizontal.
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!cameraReady}
                onPress={() => void takeWallPhoto()}
                style={[styles.shutterButton, !cameraReady && styles.disabledButton]}>
                <View style={styles.shutterInner} />
              </Pressable>
            </View>
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.backButton}>
              <Text style={styles.backGlyph}>‹</Text>
            </Pressable>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>ESCANEO GUIADO · EXPO GO</Text>
              <Text style={styles.title}>{roomName}</Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Fotografía las paredes y crea el plano</Text>
            <Text style={styles.infoBody}>
              Toma hasta cuatro fotos recorriendo la estancia en sentido horario. Indica el ancho y el fondo para crear un contorno rectangular editable.
            </Text>
            <Text style={styles.note}>
              La cámara guarda referencias visuales; no mide distancias ni reconoce muebles automáticamente. Añade ventanas y riesgos después desde el editor manual.
            </Text>
          </View>

          <View style={styles.progressCard}>
            <Text style={styles.progressTitle}>Fotos de paredes</Text>
            <Text style={styles.progressCount}>{wallPhotoUris.length} / {WALL_LABELS.length}</Text>
            <View style={styles.thumbnailRow}>
              {wallPhotoUris.map((uri, index) => (
                <View key={uri} style={styles.thumbnailWrap}>
                  <Image source={{ uri }} style={styles.thumbnail} />
                  <Text style={styles.thumbnailCaption}>Pared {index + 1}</Text>
                </View>
              ))}
            </View>
            {wallAnalyses.some((analysis) => analysis?.labels.length || analysis?.textLines.length) ? (
              <View style={styles.analysisCard}>
                <Text style={styles.analysisTitle}>Pistas locales para revisar</Text>
                {wallAnalyses.map((analysis, index) => {
                  if (!analysis) return null;
                  const labels = analysis.labels
                    .filter((item) => item.confidence >= 0.1)
                    .slice(0, 4)
                    .map((item) => item.label);
                  const text = analysis.textLines.slice(0, 3).join(' · ');
                  if (!labels.length && !text) return null;
                  return (
                    <Text key={'analysis-' + index} style={styles.analysisBody}>
                      {'Pared ' + (index + 1) + ': '}
                      {labels.length ? 'posibles objetos: ' + labels.join(', ') : ''}
                      {labels.length && text ? ' · ' : ''}
                      {text ? 'texto: ' + text : ''}
                    </Text>
                  );
                })}
                <Text style={styles.analysisNote}>
                  Son sugerencias visuales, no ubicaciones medidas. Confirma la posición de cada objeto en el editor.
                </Text>
              </View>
            ) : null}
            {nativeAnalysisAvailable === false ? (
              <Text style={styles.analysisNote}>
                El OCR y la clasificación local estarán disponibles al abrir la IPA nativa. En Expo Go se guardan las fotos, pero no se analiza su contenido.
              </Text>
            ) : null}
            {wallPhotoUris.length < WALL_LABELS.length ? (
              <Pressable accessibilityRole="button" onPress={() => void openCamera()} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>
                  {wallPhotoUris.length === 0 ? 'Fotografiar la primera pared' : 'Fotografiar la siguiente pared'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.dimensionsCard}>
            <Text style={styles.infoTitle}>Medidas aproximadas</Text>
            <View style={styles.dimensionRow}>
              <View style={styles.dimensionField}>
                <Text style={styles.inputLabel}>Ancho (m)</Text>
                <TextInput
                  accessibilityLabel="Ancho de la estancia en metros"
                  keyboardType="decimal-pad"
                  onChangeText={setWidthInput}
                  style={styles.dimensionInput}
                  value={widthInput}
                />
              </View>
              <View style={styles.dimensionField}>
                <Text style={styles.inputLabel}>Fondo (m)</Text>
                <TextInput
                  accessibilityLabel="Fondo de la estancia en metros"
                  keyboardType="decimal-pad"
                  onChangeText={setDepthInput}
                  style={styles.dimensionInput}
                  value={depthInput}
                />
              </View>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={isSaving || wallPhotoUris.length === 0}
            onPress={() => void saveRoom()}
            style={[styles.primaryButton, (isSaving || wallPhotoUris.length === 0) && styles.disabledButton]}>
            <Text style={styles.primaryButtonText}>
              {isSaving ? 'Guardando…' : isAnalyzingPhoto ? 'Analizando foto…' : 'Crear plano editable'}
            </Text>
          </Pressable>
          <Text style={styles.footerText}>
            Se guarda en este iPhone. Después podrás corregir el contorno y colocar ventanas, radiadores y muebles.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F4ED' },
  scrollContent: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 20 },
  content: { width: '100%', maxWidth: 520, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  backGlyph: { color: '#124638', fontSize: 34, lineHeight: 38, marginTop: -4 },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: '#74817B', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#124638', fontSize: 26, fontWeight: '700' },
  infoCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 8 },
  infoTitle: { color: '#173B32', fontSize: 17, fontWeight: '700' },
  infoBody: { color: '#74817B', fontSize: 14, lineHeight: 21 },
  note: { color: '#75633B', fontSize: 12, lineHeight: 18, backgroundColor: '#FBF5E7', padding: 10, borderRadius: 11 },
  analysisCard: { backgroundColor: '#F6F8F3', borderRadius: 12, padding: 11, gap: 5 },
  analysisTitle: { color: '#173B32', fontSize: 12, fontWeight: '700' },
  analysisBody: { color: '#53645B', fontSize: 11, lineHeight: 16 },
  analysisNote: { color: '#75633B', fontSize: 10, lineHeight: 15 },
  progressCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, gap: 12 },
  progressTitle: { color: '#173B32', fontSize: 15, fontWeight: '700' },
  progressCount: { color: '#74817B', fontSize: 12, marginTop: -9 },
  thumbnailRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumbnailWrap: { width: 76, gap: 4 },
  thumbnail: { width: 76, height: 64, borderRadius: 10, backgroundColor: '#E8ECE7' },
  thumbnailCaption: { color: '#74817B', fontSize: 10, textAlign: 'center' },
  dimensionsCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, gap: 12 },
  dimensionRow: { flexDirection: 'row', gap: 12 },
  dimensionField: { flex: 1, gap: 6 },
  inputLabel: { color: '#74817B', fontSize: 12, fontWeight: '600' },
  dimensionInput: { minHeight: 46, borderWidth: 1, borderColor: '#E8E5DC', borderRadius: 12, paddingHorizontal: 12, color: '#173B32', fontSize: 16 },
  primaryButton: { minHeight: 54, borderRadius: 15, backgroundColor: '#124638', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryButton: { minHeight: 46, borderRadius: 13, backgroundColor: '#F6F4ED', borderWidth: 1, borderColor: '#E8E5DC', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondaryButtonText: { color: '#124638', fontSize: 14, fontWeight: '600' },
  disabledButton: { opacity: 0.45 },
  footerText: { color: '#74817B', fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 12 },
  cameraScreen: { flex: 1, backgroundColor: '#101512' },
  cameraStage: { flex: 1, backgroundColor: '#101512' },
  cameraPreview: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  cameraOverlay: { flex: 1, justifyContent: 'space-between', padding: 20 },
  cameraTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  closeCameraButton: { alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.48)', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  closeCameraText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  lensButton: { backgroundColor: 'rgba(0,0,0,0.58)', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 10 },
  lensButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  cameraInstructionCard: { alignSelf: 'stretch', backgroundColor: 'rgba(12,28,21,0.78)', borderRadius: 16, padding: 16, gap: 6 },
  cameraStep: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  cameraHint: { color: '#E3EAE4', fontSize: 14, lineHeight: 20 },
  shutterButton: { alignSelf: 'center', width: 76, height: 76, borderRadius: 40, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  shutterInner: { width: 58, height: 58, borderRadius: 30, backgroundColor: '#FFFFFF' },
  cameraActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
});
