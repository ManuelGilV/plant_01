export type Id = string;
export type Degrees = number;

/** Coordinates in meters from the lower-left corner of the room plan. */
export interface Point2D {
  xM: number;
  yM: number;
}

export type Polygon2D = readonly Point2D[];

export interface GeoPoint {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}

export interface RoomOrientation {
  /** True bearing of the plan's positive Y axis; null until calibrated. */
  planYAxisTrueBearingDeg: Degrees | null;
  /** Signed user adjustment for compass interference or alignment error. */
  manualCorrectionDeg: Degrees;
  /** Last true-heading reading received from the device. */
  lastTrueHeadingDeg: Degrees | null;
  /** Expo Location compass calibration value: 0, 1, 2, or 3. */
  compassAccuracy: 0 | 1 | 2 | 3 | null;
  calibratedAtISO: string | null;
}

export interface Wall {
  id: Id;
  start: Point2D;
  end: Point2D;
  heightM: number;
}

export type WindowCoveringKind =
  | "none"
  | "curtain"
  | "blind"
  | "shade"
  | "other";

export type ExteriorObstructionKind =
  | "none"
  | "building"
  | "tree"
  | "balcony"
  | "other"
  | "unknown";

export interface Window {
  id: Id;
  wallId: Id;
  /** Distance from the wall's start point to the window's first edge. */
  offsetAlongWallM: number;
  widthM: number;
  sillHeightM: number;
  heightM: number;
  covering: {
    kind: WindowCoveringKind;
    /** Estimated light transmission from 0 (none) to 1 (all). */
    lightTransmission: number;
  };
  exteriorObstruction: {
    kind: ExteriorObstructionKind;
    /** Estimated light transmission from 0 (none) to 1 (all). */
    lightTransmission: number;
    distanceM: number | null;
  };
}

export type HazardKind = "radiator" | "draft" | "air_conditioner" | "other";

export interface Hazard {
  id: Id;
  kind: HazardKind;
  /** Floor footprint in room-plan coordinates. */
  footprint: Polygon2D;
  /** Approximate area around the footprint that may also be affected. */
  influenceRadiusM: number;
  severity: 1 | 2 | 3;
  notes: string | null;
}

export type FurnitureKind = "sofa" | "chair" | "table" | "shelf" | "other";

export interface RoomFurniture {
  id: Id;
  kind: FurnitureKind;
  /** Approximate floor footprint in room-plan coordinates. */
  footprint: Polygon2D;
  rotationDeg: Degrees;
  label: string | null;
}

export interface WallReferencePhoto {
  id: Id;
  wallId: Id;
  uri: string;
  caption: string | null;
  detectedText?: string[];
  visualLabels?: { label: string; confidence: number }[];
}

export interface Room {
  id: Id;
  name: string;
  createdAtISO: string;
  /** Perimeter segments, listed in order around the room. */
  walls: Wall[];
  gridCellSizeM: number;
  location: GeoPoint | null;
  orientation: RoomOrientation;
  windows: Window[];
  hazards: Hazard[];
  furniture: RoomFurniture[];
  referencePhotos: WallReferencePhoto[];
}

export type LightBand =
  | "low"
  | "medium"
  | "bright_indirect"
  | "direct_sun";

export type ToxicityLevel =
  | "unknown"
  | "reported_non_toxic"
  | "reported_toxic"
  | "mild"
  | "moderate"
  | "high";

export type CareDataSource =
  | "manual"
  | "botany_api"
  | "label_ocr"
  | "multimodal_model";

export interface PlantPhotoEvidence {
  id: Id;
  kind: "plant" | "label";
  uri: string;
}

export interface PlantProfile {
  id: Id;
  identity: {
    commonName: string | null;
    scientificName: string | null;
    source: CareDataSource;
    confidence0To1: number | null;
    verifiedByUser: boolean;
  };
  photos: PlantPhotoEvidence[];
  light: {
    preferredBand: LightBand;
    toleratesDirectSun: boolean | null;
    minimumDliMolPerM2Day: number | null;
    targetDliMolPerM2Day: number | null;
  };
  watering: {
    guidance: string;
    intervalDays: { min: number; max: number } | null;
  };
  toxicity: {
    people: ToxicityLevel;
    cats: ToxicityLevel;
    dogs: ToxicityLevel;
  };
  sensitivity: {
    drafts: "low" | "medium" | "high" | "unknown";
    nearbyHeat: "low" | "medium" | "high" | "unknown";
  };
  careNotes?: string[];
  careReferences?: string[];
}

export type Solstice = "winter_solstice" | "summer_solstice";

export interface SeasonalLightEstimate {
  directSunHoursPerDay: number;
  /** Null when the calculation has no measured or modeled PAR input. */
  dliMolPerM2Day: number | null;
  band: LightBand | null;
  basis:
    | "geometry_only"
    | "weather_adjusted"
    | "manual_observation"
    | "external_meter";
  confidence: "low" | "medium" | "high";
}

export interface GridCell {
  /** Column and row indexes start at 0. */
  column: number;
  row: number;
  center: Point2D;
}

export type RecommendationStatus =
  | "optimal"
  | "adaptation_needed"
  | "not_recommended";

export interface HazardFinding {
  hazardId: Id;
  impact: "caution" | "conflict";
  reason: string;
}

export interface CellEvaluation {
  roomId: Id;
  plantId: Id;
  cell: GridCell;
  status: RecommendationStatus;
  seasonalLight: Record<Solstice, SeasonalLightEstimate>;
  hazardFindings: HazardFinding[];
  reasons: string[];
  confidence: "low" | "medium" | "high";
}
