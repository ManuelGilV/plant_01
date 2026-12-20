import { CameraView, useCameraPermissions, type CameraView as CameraViewType } from 'expo-camera';
import { Directory, File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { LightBand, PlantProfile } from '@/domain/types';
import { findCatalogPlant, PLANT_CARE_CATALOG, profileFromCatalog, searchPlantCareCatalog } from '@/features/plants/catalog';
import type { PlantCareSuggestion, PlantIdentificationCandidate } from '@/features/plants/identify-api';
import { savePlantProfile } from '@/features/plants/storage';
import type { LocalImageAnalysis } from '@/features/vision/native-plant-vision';

type CaptureMode = 'plant' | 'label';

const lightOptions: { value: LightBand; label: string }[] = [
  { value: 'low', label: 'Poca luz' },
  { value: 'medium', label: 'Media' },
  { value: 'bright_indirect', label: 'Indirecta brillante' },
  { value: 'direct_sun', label: 'Sol directo' },
];

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraViewType>(null);
  const careRequestRef = useRef(0);
  const [mode, setMode] = useState<CaptureMode>('plant');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<LocalImageAnalysis | null>(null);
  const [analysisMessage, setAnalysisMessage] = useState<string | null>(null);
  const [identificationCandidates, setIdentificationCandidates] = useState<PlantIdentificationCandidate[]>([]);
  const [selectedIdentification, setSelectedIdentification] = useState<PlantIdentificationCandidate | null>(null);
  const [identificationMessage, setIdentificationMessage] = useState<string | null>(null);
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [careSuggestion, setCareSuggestion] = useState<PlantCareSuggestion | null>(null);
  const [careMessage, setCareMessage] = useState<string | null>(null);
  const [isLoadingCare, setIsLoadingCare] = useState(false);
  const [nameQuery, setNameQuery] = useState('');
  const [scientificName, setScientificName] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null);
  const [lightBand, setLightBand] = useState<LightBand>('bright_indirect');
  const [wateringGuidance, setWateringGuidance] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const catalogMatches = useMemo(() => searchPlantCareCatalog(catalogSearch), [catalogSearch]);
  const selectedCatalog = selectedCatalogId
    ? PLANT_CARE_CATALOG.find((item) => item.id === selectedCatalogId) ?? null
    : null;

  async function openCamera() {
    if (!permission?.granted) {
      const response = await requestPermission();
      if (!response.granted) {
        Alert.alert('Permiso de cámara', 'Permite el acceso a la cámara en Ajustes del iPhone para fotografiar la planta o su etiqueta.');
        return;
      }
    }

    setCameraReady(false);
    setCameraOpen(true);
  }

  async function takePhoto() {
    if (!cameraRef.current || !cameraReady) return;
    try {
      const result = await cameraRef.current.takePictureAsync({ quality: 0.88 });
      if (!result?.uri) return;

      const directory = new Directory(Paths.document, 'plant-evidence');
      if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
      const destination = new File(directory, 'plant-' + Date.now() + '.jpg');
      await new File(result.uri).copy(destination);
      setPhotoUri(destination.uri);
      setAnalysis(null);
      setAnalysisMessage('Analizando en el iPhone…');
      setIdentificationCandidates([]);
      setSelectedIdentification(null);
      setIdentificationMessage(null);
      setCareSuggestion(null);
      setCareMessage(null);
      setCameraOpen(false);

      try {
        const { analyzeImageOnDevice } = await import('@/features/vision/native-plant-vision');
        const resultAnalysis = await analyzeImageOnDevice(destination.uri);
        setAnalysis(resultAnalysis);
        setAnalysisMessage(
          mode === 'label'
            ? 'El texto se leyó localmente. Revisa los nombres y cuidados antes de guardar.'
            : 'Estas son pistas de imagen, no una identificación botánica confirmada.',
        );

        if (mode === 'label' && resultAnalysis.textLines.length) {
          const extracted = resultAnalysis.textLines.join('\n');
          setNameQuery((current) => current || guessPlantName(extracted));
          const match = findCatalogPlant(extracted);
          if (match) {
            setSelectedCatalogId(match.id);
            setScientificName(match.scientificName);
            setWateringGuidance(match.wateringGuidance);
            setLightBand(match.preferredBand);
          }
        }
      } catch {
        setAnalysisMessage(
          'La lectura local de texto y la clasificación visual se activan en la IPA nativa. Puedes seguir y completar los datos a mano.',
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Comprueba que la cámara esté disponible.';
      Alert.alert('No se pudo tomar la foto', message);
    }
  }

  function chooseCatalogEntry(catalogId: string) {
    const entry = PLANT_CARE_CATALOG.find((item) => item.id === catalogId);
    if (!entry) return;
    setSelectedCatalogId(entry.id);
    setSelectedIdentification(null);
    setCareSuggestion(null);
    setCareMessage(null);
    setNameQuery(entry.commonName);
    setScientificName(entry.scientificName);
    setLightBand(entry.preferredBand);
    setWateringGuidance(entry.wateringGuidance);
  }

  async function identifyPlant() {
    if (!photoUri) {
      setIdentificationMessage('Primero fotografía la planta.');
      return;
    }

    setIsIdentifying(true);
    setIdentificationMessage('Enviando la foto al servicio botánico…');
    try {
      const { identifyPlantPhoto } = await import('@/features/plants/identify-api');
      const candidates = await identifyPlantPhoto(photoUri);
      setIdentificationCandidates(candidates);
      setIdentificationMessage(
        candidates.length
          ? 'Elige el resultado que mejor coincida. La puntuación ordena candidatos, no confirma la especie.'
          : 'No se encontró una especie probable. Prueba otra foto de una hoja bien enfocada.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Comprueba la conexión e inténtalo otra vez.';
      setIdentificationMessage(message);
    } finally {
      setIsIdentifying(false);
    }
  }

  async function chooseIdentification(candidate: PlantIdentificationCandidate) {
    const requestId = careRequestRef.current + 1;
    careRequestRef.current = requestId;
    setIsLoadingCare(false);
    setSelectedIdentification(candidate);
    const catalogEntry = findCatalogPlant(candidate.scientificName);
    setSelectedCatalogId(catalogEntry?.id ?? null);
    setCareSuggestion(null);
    setCareMessage(null);
    setNameQuery(catalogEntry?.commonName ?? candidate.commonName ?? candidate.scientificName);
    setScientificName(candidate.scientificName);
    if (catalogEntry) {
      setLightBand(catalogEntry.preferredBand);
      setWateringGuidance(catalogEntry.wateringGuidance);
      return;
    }

    setIsLoadingCare(true);
    try {
      const { fetchPlantCare } = await import('@/features/plants/identify-api');
      const suggestion = await fetchPlantCare(candidate.scientificName);
      if (careRequestRef.current !== requestId) return;
      setCareSuggestion(suggestion);
      if (suggestion?.preferredBand) setLightBand(suggestion.preferredBand);
      if (suggestion?.wateringGuidance) setWateringGuidance(suggestion.wateringGuidance);
      setCareMessage(
        suggestion
          ? 'Cuidados de Perenual cargados; revísalos con la etiqueta de tu planta.'
          : 'No hay una ficha de cuidados disponible para esta especie. Luz y toxicidad quedan por confirmar.',
      );
    } catch (error) {
      if (careRequestRef.current !== requestId) return;
      const message = error instanceof Error ? error.message : 'No se pudo cargar la ficha de cuidados.';
      setCareMessage(message);
    } finally {
      if (careRequestRef.current === requestId) setIsLoadingCare(false);
    }
  }

  async function savePlant() {
    const name = nameQuery.trim();
    if (!name) {
      Alert.alert('Escribe el nombre de la planta', 'El OCR puede ayudar, pero comprueba el nombre de la etiqueta o elige una sugerencia.');
      return;
    }
    if (!photoUri) {
      Alert.alert('Falta la foto', 'Toma una foto de la planta o de la etiqueta para guardar la ficha.');
      return;
    }

    setIsSaving(true);
    try {
      const id = 'plant-' + Date.now();
      const profile: PlantProfile = selectedCatalog
        ? profileFromCatalog(selectedCatalog, id, photoUri)
        : {
            id,
            identity: {
              commonName: name,
              scientificName: scientificName.trim() || null,
              source: 'manual',
              confidence0To1: null,
              verifiedByUser: true,
            },
            photos: [{ id: id + '-photo', kind: mode, uri: photoUri }],
            light: {
              preferredBand: lightBand,
              toleratesDirectSun: null,
              minimumDliMolPerM2Day: null,
              targetDliMolPerM2Day: null,
            },
            watering: { guidance: wateringGuidance.trim() || 'Añade aquí las indicaciones del vivero.', intervalDays: null },
            toxicity: careSuggestion
              ? {
                  people: careSuggestion.peopleToxicity,
                  cats: careSuggestion.catsToxicity,
                  dogs: careSuggestion.dogsToxicity,
                }
              : { people: 'unknown', cats: 'unknown', dogs: 'unknown' },
            sensitivity: { drafts: 'unknown', nearbyHeat: 'unknown' },
            careNotes: [...(analysis?.textLines ?? []), ...(careSuggestion?.notes ?? [])],
            careReferences: careSuggestion ? [careSuggestion.reference] : [],
          };

      if (selectedIdentification) {
        profile.identity.source = 'botany_api';
        profile.identity.confidence0To1 = selectedIdentification.score;
        profile.identity.verifiedByUser = true;
      }

      if (selectedCatalog && mode === 'label') {
        profile.photos = [{ id: id + '-photo', kind: 'label', uri: photoUri }];
      }

      await savePlantProfile(profile);
      router.replace('/plants');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Vuelve a intentarlo.';
      Alert.alert('No se pudo guardar la planta', message);
    } finally {
      setIsSaving(false);
    }
  }

  if (cameraOpen) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={styles.cameraScreen}>
        <CameraView
          ref={cameraRef}
          facing="back"
          onCameraReady={() => setCameraReady(true)}
          responsiveOrientationWhenOrientationLocked
          style={styles.cameraView}
        />
        <View style={styles.cameraOverlay}>
          <Pressable accessibilityRole="button" onPress={() => setCameraOpen(false)} style={styles.cameraBack}>
            <Text style={styles.cameraBackText}>‹  Cancelar</Text>
          </Pressable>
          <Text style={styles.cameraTip}>
            {mode === 'plant'
              ? 'Centra la planta completa y procura tener luz natural uniforme.'
              : 'Acerca la etiqueta, evita reflejos y mantén enfocado el texto.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={!cameraReady}
            onPress={() => void takePhoto()}
            style={[styles.shutter, !cameraReady && styles.disabled]}>
            <View style={styles.shutterInner} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.content}>
            <Text style={styles.eyebrow}>IDENTIFICACIÓN Y CUIDADOS</Text>
            <Text style={styles.title}>Añadir una planta</Text>
            <Text style={styles.subtitle}>La foto se guarda en el iPhone. Comprueba siempre las sugerencias antes de confiar en una identificación.</Text>

            <View style={styles.modeToggle}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'plant' }}
                onPress={() => setMode('plant')}
                style={[styles.modeButton, mode === 'plant' && styles.modeButtonSelected]}>
                <Text style={[styles.modeText, mode === 'plant' && styles.modeTextSelected]}>Foto de la planta</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'label' }}
                onPress={() => setMode('label')}
                style={[styles.modeButton, mode === 'label' && styles.modeButtonSelected]}>
                <Text style={[styles.modeText, mode === 'label' && styles.modeTextSelected]}>Etiqueta del vivero</Text>
              </Pressable>
            </View>

            <View style={styles.photoCard}>
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.photo} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoGlyph}>{mode === 'plant' ? '🪴' : '🏷️'}</Text>
                  <Text style={styles.photoPlaceholderText}>
                    {mode === 'plant' ? 'Fotografía hojas y porte' : 'Fotografía la etiqueta completa'}
                  </Text>
                </View>
              )}
              <Pressable accessibilityRole="button" onPress={() => void openCamera()} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>{photoUri ? 'Volver a fotografiar' : 'Abrir cámara'}</Text>
              </Pressable>
              {analysisMessage ? <Text style={styles.analysisMessage}>{analysisMessage}</Text> : null}
              {analysis?.labels.length ? (
                <View style={styles.hintBox}>
                  <Text style={styles.hintTitle}>Clases visuales generales</Text>
                  <Text style={styles.hintText}>
                    {analysis.labels.slice(0, 5).map((item) => item.label + ' ' + Math.round(item.confidence * 100) + '%').join(' · ')}
                  </Text>
                </View>
              ) : null}
              {analysis?.textLines.length ? (
                <View style={styles.hintBox}>
                  <Text style={styles.hintTitle}>Texto reconocido</Text>
                  <Text style={styles.hintText}>{analysis.textLines.join('\n')}</Text>
                </View>
              ) : null}
              {mode === 'plant' ? (
                <View style={styles.identificationBlock}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isIdentifying || !photoUri}
                    onPress={() => void identifyPlant()}
                    style={[styles.identifyButton, (isIdentifying || !photoUri) && styles.disabled]}>
                    <Text style={styles.identifyButtonText}>
                      {isIdentifying ? 'Identificando…' : 'Buscar especie con Pl@ntNet'}
                    </Text>
                  </Pressable>
                  <Text style={styles.sourceText}>
                    Al continuar, la foto se envía a Pl@ntNet mediante un proxy. Pl@ntNet indica que conserva la foto durante el análisis y registra el historial de consultas.
                  </Text>
                  {identificationMessage ? <Text style={styles.analysisMessage}>{identificationMessage}</Text> : null}
                  {identificationCandidates.map((candidate) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedIdentification?.scientificName === candidate.scientificName }}
                      key={candidate.scientificName}
                      onPress={() => void chooseIdentification(candidate)}
                      style={[
                        styles.catalogOption,
                        selectedIdentification?.scientificName === candidate.scientificName && styles.catalogOptionSelected,
                      ]}>
                      <View style={styles.catalogCopy}>
                        <Text style={styles.catalogName}>{candidate.commonName ?? candidate.scientificName}</Text>
                        <Text style={styles.catalogScientific}>{candidate.scientificName}</Text>
                      </View>
                      <Text style={styles.catalogCheck}>{Math.round(candidate.score * 100)}%</Text>
                    </Pressable>
                  ))}
                  {isLoadingCare ? <Text style={styles.analysisMessage}>Consultando la ficha de luz, riego y toxicidad…</Text> : null}
                  {careMessage ? <Text style={styles.analysisMessage}>{careMessage}</Text> : null}
                </View>
              ) : null}
            </View>

            <View style={styles.formCard}>
              <Text style={styles.cardTitle}>Identificación confirmada por ti</Text>
              <Text style={styles.inputLabel}>Nombre común *</Text>
              <TextInput
                accessibilityLabel="Nombre común de la planta"
                onChangeText={(value) => {
                  careRequestRef.current += 1;
                  setNameQuery(value);
                  setSelectedCatalogId(findCatalogPlant(value)?.id ?? null);
                  setSelectedIdentification(null);
                  setCareSuggestion(null);
                  setCareMessage(null);
                  setIsLoadingCare(false);
                }}
                placeholder="Ej.: Monstera deliciosa"
                placeholderTextColor="#A0AAA3"
                style={styles.input}
                value={nameQuery}
              />
              <Text style={styles.inputLabel}>Nombre científico, si lo conoces</Text>
              <TextInput
                accessibilityLabel="Nombre científico de la planta"
                onChangeText={(value) => {
                  careRequestRef.current += 1;
                  setScientificName(value);
                  setSelectedIdentification(null);
                  setCareSuggestion(null);
                  setCareMessage(null);
                  setIsLoadingCare(false);
                }}
                placeholder="Ej.: Monstera deliciosa"
                placeholderTextColor="#A0AAA3"
                style={styles.input}
                value={scientificName}
              />
              <Text style={styles.inputLabel}>Buscar en la guía local</Text>
              <TextInput
                accessibilityLabel="Buscar especies de la guía local"
                onChangeText={setCatalogSearch}
                placeholder="Monstera, poto, cinta…"
                placeholderTextColor="#A0AAA3"
                style={styles.input}
                value={catalogSearch}
              />
              <View style={styles.catalogList}>
                {catalogMatches.map((entry) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: selectedCatalogId === entry.id }}
                    key={entry.id}
                    onPress={() => chooseCatalogEntry(entry.id)}
                    style={[styles.catalogOption, selectedCatalogId === entry.id && styles.catalogOptionSelected]}>
                    <View style={styles.catalogCopy}>
                      <Text style={styles.catalogName}>{entry.commonName}</Text>
                      <Text style={styles.catalogScientific}>{entry.scientificName}</Text>
                    </View>
                    <Text style={styles.catalogCheck}>{selectedCatalogId === entry.id ? '✓' : '›'}</Text>
                  </Pressable>
                ))}
                {catalogMatches.length === 0 ? (
                  <Text style={styles.emptyHint}>No está en la guía inicial. Puedes guardar su nombre y completar los cuidados manualmente.</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.formCard}>
              <Text style={styles.cardTitle}>Luz y riego</Text>
              <Text style={styles.inputLabel}>Luz preferida</Text>
              <View style={styles.choiceWrap}>
                {lightOptions.map((option) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: lightBand === option.value }}
                    key={option.value}
                    onPress={() => setLightBand(option.value)}
                    style={[styles.choice, lightBand === option.value && styles.choiceSelected]}>
                    <Text style={[styles.choiceText, lightBand === option.value && styles.choiceTextSelected]}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.inputLabel}>Riego / indicaciones del vivero</Text>
              <TextInput
                accessibilityLabel="Indicaciones de riego"
                multiline
                onChangeText={setWateringGuidance}
                placeholder={selectedCatalog?.wateringGuidance ?? 'Escribe cuándo regar y qué evitar'}
                placeholderTextColor="#A0AAA3"
                style={[styles.input, styles.multilineInput]}
                value={wateringGuidance}
              />
              {selectedCatalog ? (
                <View style={styles.hintBox}>
                  <Text style={styles.hintTitle}>Toxicidad orientativa para mascotas</Text>
                  <Text style={styles.hintText}>{selectedCatalog.toxicityNote}</Text>
                  <Text style={styles.sourceText}>Verifica el nombre científico y consulta a un veterinario ante una ingestión.</Text>
                </View>
              ) : careSuggestion ? (
                <View style={styles.hintBox}>
                  <Text style={styles.hintTitle}>Toxicidad informada por la ficha botánica</Text>
                  <Text style={styles.hintText}>
                    Personas: {toxicityLabel(careSuggestion.peopleToxicity)} · Mascotas: {toxicityLabel(careSuggestion.catsToxicity)}
                  </Text>
                  <Text style={styles.sourceText}>La ficha no distingue entre gatos y perros. Verifica la especie exacta y consulta a un veterinario ante una ingestión.</Text>
                </View>
              ) : (
                <Text style={styles.sourceText}>La toxicidad queda como desconocida hasta confirmar una fuente para esta especie.</Text>
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={() => void savePlant()}
              style={[styles.saveButton, isSaving && styles.disabled]}>
              <Text style={styles.saveButtonText}>{isSaving ? 'Guardando…' : 'Guardar planta y cuidados'}</Text>
            </Pressable>
            <Text style={styles.footer}>
              La clasificación visual local sirve como pista, no como prueba botánica. El OCR lee texto, no interpreta con fiabilidad los iconos de la etiqueta.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function guessPlantName(text: string) {
  const lower = text.toLowerCase();
  const known = PLANT_CARE_CATALOG.find((entry) =>
    [entry.commonName, entry.scientificName, ...entry.aliases].some((value) => lower.includes(value.toLowerCase())),
  );
  return known?.commonName ?? '';
}

function toxicityLabel(level: PlantProfile['toxicity']['people']) {
  if (level === 'reported_toxic' || level === 'high' || level === 'moderate' || level === 'mild') return 'señalada como tóxica';
  if (level === 'reported_non_toxic') return 'registrada como no tóxica';
  return 'sin datos';
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F4ED' },
  keyboard: { flex: 1 },
  scrollContent: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 30 },
  content: { width: '100%', maxWidth: 620, gap: 14 },
  eyebrow: { color: '#74817B', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  title: { color: '#124638', fontSize: 29, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: '#74817B', fontSize: 13, lineHeight: 19, marginTop: -7 },
  modeToggle: { flexDirection: 'row', backgroundColor: '#EAE8DF', padding: 4, borderRadius: 16, gap: 4 },
  modeButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 5 },
  modeButtonSelected: { backgroundColor: '#FFFFFF' },
  modeText: { color: '#74817B', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  modeTextSelected: { color: '#124638' },
  photoCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, gap: 10 },
  photo: { width: '100%', height: 220, borderRadius: 14, backgroundColor: '#E8ECE7' },
  photoPlaceholder: { minHeight: 160, borderRadius: 14, backgroundColor: '#E9F0E9', alignItems: 'center', justifyContent: 'center', gap: 7 },
  photoGlyph: { fontSize: 39 },
  photoPlaceholderText: { color: '#53645B', fontSize: 13, fontWeight: '600' },
  secondaryButton: { minHeight: 44, borderRadius: 12, backgroundColor: '#F6F4ED', borderWidth: 1, borderColor: '#E8E5DC', alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { color: '#124638', fontSize: 14, fontWeight: '700' },
  analysisMessage: { color: '#53645B', fontSize: 11, lineHeight: 16 },
  hintBox: { borderRadius: 12, backgroundColor: '#F4F7F1', padding: 11, gap: 4 },
  hintTitle: { color: '#173B32', fontSize: 12, fontWeight: '700' },
  hintText: { color: '#53645B', fontSize: 12, lineHeight: 17 },
  sourceText: { color: '#74817B', fontSize: 10, lineHeight: 15 },
  identificationBlock: { gap: 8, paddingTop: 2 },
  identifyButton: { minHeight: 44, borderRadius: 12, backgroundColor: '#E4F0E9', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  identifyButtonText: { color: '#124638', fontSize: 13, fontWeight: '700' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 15, gap: 9 },
  cardTitle: { color: '#173B32', fontSize: 16, fontWeight: '700', marginBottom: 2 },
  inputLabel: { color: '#74817B', fontSize: 11, fontWeight: '600', marginTop: 4 },
  input: { minHeight: 45, borderWidth: 1, borderColor: '#E8E5DC', borderRadius: 12, paddingHorizontal: 11, color: '#173B32', fontSize: 14, backgroundColor: '#FFFEFC' },
  multilineInput: { minHeight: 78, textAlignVertical: 'top', paddingTop: 11 },
  catalogList: { gap: 7, marginTop: 2 },
  catalogOption: { minHeight: 53, borderWidth: 1, borderColor: '#E8E5DC', borderRadius: 12, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catalogOptionSelected: { backgroundColor: '#EAF3EC', borderColor: '#8FC8A8' },
  catalogCopy: { gap: 2 },
  catalogName: { color: '#173B32', fontSize: 13, fontWeight: '700' },
  catalogScientific: { color: '#74817B', fontSize: 11, fontStyle: 'italic' },
  catalogCheck: { color: '#124638', fontSize: 19, fontWeight: '700' },
  emptyHint: { color: '#74817B', fontSize: 12, lineHeight: 17 },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { borderWidth: 1, borderColor: '#E8E5DC', borderRadius: 18, paddingHorizontal: 10, paddingVertical: 8 },
  choiceSelected: { backgroundColor: '#EAF3EC', borderColor: '#8FC8A8' },
  choiceText: { color: '#74817B', fontSize: 11, fontWeight: '600' },
  choiceTextSelected: { color: '#124638' },
  saveButton: { minHeight: 54, borderRadius: 15, backgroundColor: '#124638', alignItems: 'center', justifyContent: 'center' },
  saveButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  footer: { color: '#74817B', fontSize: 10, lineHeight: 15, textAlign: 'center', paddingHorizontal: 8 },
  cameraScreen: { flex: 1, backgroundColor: '#111712' },
  cameraView: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  cameraOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between', padding: 20 },
  cameraBack: { alignSelf: 'flex-start', borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 14, paddingVertical: 10 },
  cameraBackText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  cameraTip: { color: '#FFFFFF', fontSize: 15, lineHeight: 21, fontWeight: '600', backgroundColor: 'rgba(12,28,21,0.74)', padding: 15, borderRadius: 14 },
  shutter: { alignSelf: 'center', marginBottom: 18, width: 76, height: 76, borderRadius: 40, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 30, backgroundColor: '#FFFFFF' },
});
