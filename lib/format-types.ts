/**
 * Format System Types
 * 
 * A Format is a visual blueprint (skeleton) that defines how chart data
 * and content are arranged, styled, and decorated to create an infographic-like output.
 * 
 * Architecture:
 *   zones[]       — Content slots filled by AI (text, chart, stat, background)
 *   decorations[] — Static visual elements (shapes, lines, icons, images, SVGs)
 */

import type { DataBindingConfig, MissingRecordBehavior } from './data-binding/binding-types';

// ========================================
// ZONE TYPES — Building blocks of a format
// ========================================

/** Zone types define what kind of content a zone holds */
export type ZoneType = 'text' | 'chart' | 'stat' | 'background' | 'decoration' | 'image';

/** Text zone roles map to specific content fields from the LLM */
export type TextZoneRole = 'title' | 'subtitle' | 'body' | 'source' | 'callout';

/** Stat zone roles define which stat from the content package to show */
export type StatZoneRole = 'highlight' | 'secondary' | 'tertiary';

/** Decoration subtypes (new categories + legacy values for backward compat) */
export type DecorationSubtype = 'shape' | 'line' | 'connector' | 'icon' | 'image' | 'svg-upload'
  | 'svg-icon' | 'border' | 'divider' | 'watermark';  // legacy — kept for existing formats

/** Background subtypes */
export type BackgroundSubtype = 'image' | 'gradient' | 'pattern' | 'solid';

/** Format categories */
export type FormatCategory = 'infographic' | 'social' | 'report' | 'presentation' | 'template';

/** Fallback display mode when an image binding targets an existing record that has no image URL */
export type EmptyImageBehavior = 'placeholder' | 'hide' | 'monogram';

// ========================================
// ZONE DEFINITIONS
// ========================================

/** Position and size of a zone within the format canvas */
export interface ZonePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Text styling for text zones */
export interface TextZoneStyle {
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  color: string;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  lineHeight?: number;
  letterSpacing?: number;
  fontStyle?: 'normal' | 'italic';
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  textDecoration?: 'none' | 'underline' | 'line-through';
  backgroundColor?: string;
  backgroundOpacity?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  padding?: number;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg';
  textShadow?: 'none' | 'subtle' | 'strong';
  autoFit?: boolean;
}

/** Stat zone styling */
export interface StatZoneStyle {
  valueSize: number;
  labelSize: number;
  valueColor: string;
  labelColor: string;
  valueFontWeight?: string;
  valueFontFamily?: string;
  valueFontStyle?: 'normal' | 'italic';
  valueTextDecoration?: 'none' | 'underline' | 'line-through';
  labelFontFamily?: string;
  labelFontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  layout?: 'vertical' | 'horizontal';  // Value above label vs side by side
  backgroundColor?: string;
  backgroundOpacity?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  padding?: number;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg';
  textShadow?: 'none' | 'subtle' | 'strong';
  tabularNums?: boolean;
}

/** Background zone styling */
export interface BackgroundZoneStyle {
  type: BackgroundSubtype;
  // Solid
  color?: string;
  // Gradient
  gradientType?: 'linear' | 'radial';
  gradientDirection?: string;  // e.g., '135deg', 'to right'
  gradientColor1?: string;
  gradientColor2?: string;
  // Image
  imageUrl?: string;           // Pre-filled by admin OR filled at runtime by keywords
  imageFit?: 'fill' | 'contain' | 'cover' | 'none';
  overlay?: string;            // e.g., 'rgba(0,0,0,0.5)' over image
  blur?: number;               // Backdrop blur amount
  // Pattern
  patternType?: string;        // e.g., 'dots', 'lines', 'mesh', 'grid'
  patternColor?: string;
  patternOpacity?: number;
  // Base color behind image/content
  baseColorType?: 'color' | 'transparent';
  baseColor?: string;
  backgroundColor?: string;
}

/** Decoration zone styling (legacy — decoration zones are deprecated in builder, use FormatDecoration instead) */
export interface DecorationZoneStyle {
  // Shape
  shapeType?: string;
  shapeColor?: string;
  shapeOpacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
  strokeStyle?: 'solid' | 'dashed' | 'dotted';
  borderRadius?: number;
  // Line / Arrow / Connector
  lineType?: 'line' | 'arrow' | 'double-arrow' | 'connected-lines' | 'bezier-line' | 'cloud-line' | 'freehand';
  lineColor?: string;
  lineThickness?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  // Icon
  iconType?: string;
  iconColor?: string;
  iconSize?: number;
  // Image
  imageUrl?: string;
  imageFit?: 'cover' | 'contain' | 'fill';
  imageBorderRadius?: number;
  // SVG
  svgContent?: string;
  svgColor?: string;
  svgOpacity?: number;
  // Legacy fields — kept for backward compat with existing format defaults
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
  dividerColor?: string;
  dividerThickness?: number;
  dividerStyle?: 'solid' | 'dashed' | 'gradient';
  svgCategory?: string;
}

/** Chart zone configuration */
export interface ChartZoneConfig {
  preferredChartTypes?: string[];    // e.g., ['pie', 'doughnut', 'pie3d']
  backgroundColor?: string;
  backgroundOpacity?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  padding?: number;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg';
  legendPosition?: 'top' | 'bottom' | 'left' | 'right' | 'none';
  legendColor?: string;
  gridColor?: string;
  showGrid?: boolean;
}

// ========================================
// FORMAT ZONE — A single zone in a format
// ========================================

/** Base zone properties shared by all zone types */
export interface BaseZone {
  id: string;
  type: ZoneType;
  position?: ZonePosition;       // Background and border zones may not need position
  visible?: boolean;             // Defaults to true
  locked?: boolean;              // When true, position & size are locked against drag/resize
  zIndex?: number;               // Explicit vertical stack order inside [2..19]
  groupId?: string;              // Optional parent FormatGroup id
  contextual?: boolean;          // If true, content is filled from keywords at runtime
  /** Content sourcing mode in FormatBuilder: fixed static, AI-generated, or dynamically data-bound */
  contentMode?: 'static' | 'ai' | 'bound';
  /** Admin-authored AI prompt/instruction for content generation in this zone */
  message?: string;
  /** Expected output type from the AI for this zone's message */
  messageType?: 'text' | 'html' | 'image' | 'data' | 'auto';
}

/** Text zone — displays text content (inline `{{...}}` binding tokens live directly in `content`) */
export interface TextZone extends BaseZone {
  type: 'text';
  role: TextZoneRole;
  style: TextZoneStyle;
  maxLength?: number;            // Truncate content to this length
  /** Optional static or binding-tokenized content stored directly on the blueprint */
  content?: string;
  /** Dynamic color binding for text color (e.g. `{{rank(1).color}}`) */
  colorBinding?: DataBindingConfig;
  /** Dynamic color binding for zone background fill */
  backgroundColorBinding?: DataBindingConfig;
  /** Behavior when all targeted binding records are missing (e.g. rank(5) on a 3-point chart) */
  missingBehavior?: MissingRecordBehavior;
}

/** Chart zone — displays the actual chart */
export interface ChartZone extends BaseZone {
  type: 'chart';
  chartConfig: ChartZoneConfig;
}

/** Stat zone — displays a key metric (value + label) */
export interface StatZone extends BaseZone {
  type: 'stat';
  role: StatZoneRole;
  style: StatZoneStyle;
  /** Structured dynamic data binding for the primary metric value */
  valueBinding?: DataBindingConfig;
  /** Structured dynamic data binding for the metric label */
  labelBinding?: DataBindingConfig;
  /** Dynamic color binding for the primary stat value color */
  colorBinding?: DataBindingConfig;
  /** Dynamic color binding for the stat card background */
  backgroundColorBinding?: DataBindingConfig;
  /** Behavior when targeted binding record is missing */
  missingBehavior?: MissingRecordBehavior;
}

/** Background zone — fills the entire canvas background */
export interface BackgroundZone extends BaseZone {
  type: 'background';
  style: BackgroundZoneStyle;
}

/** Decoration zone — SVGs, borders, dividers, shapes */
export interface DecorationZone extends BaseZone {
  type: 'decoration';
  subtype: DecorationSubtype;
  style: DecorationZoneStyle;
  /** Dynamic color binding for shape fill, border, divider, line, or SVG color */
  colorBinding?: DataBindingConfig;
  /** Behavior when targeted binding record is missing */
  missingBehavior?: MissingRecordBehavior;
}

/** Image placeholder shapes supported in FormatBuilder, FormatRenderer, and HTML export */
export type ImagePlaceholderShape =
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'arch'
  | 'diamond'
  | 'triangle'
  | 'hexagon'
  | 'octagon'
  | 'star';

/** Image zone — displays an image (contextual or pre-set) */
export interface ImageZoneStyle {
  imageFit: 'cover' | 'contain' | 'fill';
  shape?: ImagePlaceholderShape;
  borderRadius?: number;
  objectPosition?: string;       // e.g., 'center', 'top'
  backgroundColor?: string;      // Fallback color behind image
  backgroundOpacity?: number;
  borderColor?: string;
  borderWidth?: number;
  padding?: number;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg';
  overlay?: string;              // e.g., 'rgba(0,0,0,0.3)'
}

export interface ImageZone extends BaseZone {
  type: 'image';
  style: ImageZoneStyle;
  imageUrl?: string;             // Pre-set by admin or filled at runtime
  placeholder?: string;          // Hint for AI: 'technology', 'nature', etc.
  /** Structured dynamic data binding for resolving point image/logo/flag */
  imageBinding?: DataBindingConfig;
  /** Behavior when imageBinding points to an existing record with no image URL */
  emptyImageBehavior?: EmptyImageBehavior;
  /** Behavior when targeted binding record is missing */
  missingBehavior?: MissingRecordBehavior;
}

/** Union type for all zone variants */
export type FormatZone = TextZone | ChartZone | StatZone | BackgroundZone | DecorationZone | ImageZone;

// ========================================
// COLOR PALETTE
// ========================================

/** Color palette defining the visual theme of a format */
export interface FormatColorPalette {
  primary: string;
  secondary: string;
  text: string;
  background: string;
  accent: string;
  /** Optional chart dataset colors */
  chartColors?: string[];
}

// ========================================
// FORMAT DIMENSIONS
// ========================================

/** Dimensions and aspect ratio of a format */
export interface FormatDimensions {
  width: number;
  height: number;
  aspect: string;           // e.g., '1:1', '16:9', '9:16', '4:5'
  label: string;            // e.g., 'Instagram Post', 'Story', 'HD Slide'
}

// ========================================
// FORMAT SKELETON — The complete format definition
// ========================================

/** 
 * FormatSkeleton is the complete blueprint definition.
 * It defines the canvas, zones, palette, and metadata.
 * Stored in the `format_blueprints` table's `skeleton` JSONB column.
 */
export interface FormatSkeleton {
  id: string;
  name: string;
  description: string;
  category: FormatCategory;
  dimensions: FormatDimensions;

  /** Content zones — semantic slots filled by AI at render time */
  zones: FormatZone[];

  /** Decoration layer — static visual elements (shapes, lines, icons, images, SVGs) */
  decorations?: FormatDecoration[];

  /** Named single-level object groups (zones, graphics, or mixed) */
  groups?: FormatGroup[];

  colorPalette: FormatColorPalette;
  stylePackId?: string;
  tags: string[];

  /** Whether this format has a pre-filled background (admin-set) vs contextual */
  hasPrefilledBackground: boolean;

  /** Sort order for gallery display */
  sortOrder?: number;

  /** Admin metadata */
  isOfficial?: boolean;
  isPublic?: boolean;
  userId?: string;
  thumbnailUrl?: string;

  /** Timestamps */
  createdAt?: string;
  updatedAt?: string;
}

/** Single-level named group containing zones, decoration graphics, or both */
export interface FormatGroup {
  id: string;
  name: string;
  locked?: boolean;
  visible?: boolean;
}

/** A decoration element in the format (static visual, not AI-filled) */
export interface FormatDecoration {
  id: string;
  type: FormatDecorationType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  /** For freehand, polygon, connected-lines: array of points relative to (x,y) */
  points?: { x: number; y: number }[];
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  visible?: boolean;
  locked?: boolean;
  zIndex?: number;
  layer?: 'front' | 'behind-title' | 'behind-labels' | 'behind-chart';
  groupId?: string;
  // Image fields
  imageUrl?: string;
  imageFit?: 'fill' | 'cover' | 'contain';
  borderRadius?: number;
  imageBinding?: DataBindingConfig;
  fillColorBinding?: DataBindingConfig;
  strokeColorBinding?: DataBindingConfig;
  textColorBinding?: DataBindingConfig;
  progressBinding?: DataBindingConfig;
  trackColor?: string;
  iconBinding?: DataBindingConfig;
  iconName?: string;
  emptyImageBehavior?: EmptyImageBehavior;
  missingBehavior?: MissingRecordBehavior;
  // SVG fields
  svgContent?: string;
}

/** Decoration shape types available in the format builder */
export type FormatDecorationType =
  | 'rectangle' | 'circle' | 'triangle' | 'star' | 'hexagon' | 'pentagon'
  | 'diamond-shape' | 'heart' | 'cloud' | 'polygon' | 'dot'
  | 'checkmark' | 'crossmark' | 'text-callout'
  | 'line' | 'arrow' | 'double-arrow'
  | 'connected-lines' | 'bezier-line' | 'cloud-line' | 'freehand'
  | 'deco-image' | 'deco-svg';

// ========================================
// LLM CONTENT PACKAGE — What the AI returns
// ========================================

/** Tiered titles tailored for different container widths / limits */
export interface TieredTitles {
  punchy: string;      // <= 35 chars
  standard: string;    // <= 65 chars
  detailed: string;    // <= 110 chars
}

/** Tiered subtitles for varying layout spaces */
export interface TieredSubtitles {
  short: string;       // <= 50 chars
  detailed: string;    // <= 120 chars
}

/** Tiered narratives for single-line vs multi-paragraph vs bulleted layouts */
export interface TieredNarratives {
  summary: string;     // 1 punchy sentence
  editorial: string;   // 2-3 analytical sentences
  bulletPoints: string[]; // List of key takeaway items
}

/** A single stat metric from the LLM */
export interface ContentStat {
  value: string;            // e.g., '28%', '$42B', '5'
  label: string;            // e.g., "Russia's Market Share"
  trend?: 'up' | 'down' | 'flat';
  priority?: number;        // 1 = top primary stat, 2 = secondary, etc.
}

// ========================================
// AI CONTENT BANK — 8 Categorized Blocks, Multi-Asset Bank
// ========================================

export interface ContentBankTextBlock {
  id: string;
  category: string;
  length?: 'extra-long' | 'long' | 'medium-long' | 'medium' | 'short' | 'list' | string;
  text: string;
  bullets?: string[];
}

export interface ContentBankTitle {
  id: string;
  style: 'punchy' | 'analytical' | 'provocative' | string;
  text: string;
}

export interface ContentBankSubtitle {
  id: string;
  style: 'short' | 'standard' | 'detailed' | string;
  text: string;
}

export interface ContentBankPhrase {
  id: string;
  phrase: string;
}

export interface ContentBankImage {
  id: string;
  url: string;
  thumbUrl?: string;
  alt?: string;
  credit?: string;
  query?: string;
}

export interface ContentBankSliceImage {
  label: string;
  imageUrl: string | null;
}

export interface ContentBank {
  titles: ContentBankTitle[];
  subtitles: ContentBankSubtitle[];
  catchyPhrases: ContentBankPhrase[];
  textBlocks: ContentBankTextBlock[];
  sources: string[];
  generalImageQueries?: string[];
  generalImages?: ContentBankImage[];
  sliceImages?: ContentBankSliceImage[];
}

/** The complete content package returned by the LLM (Unified Resource Bundle) */
export interface LLMContentPackage {
  /** Text content (legacy fallback) */
  title: string;
  subtitle?: string;
  body?: string;
  source?: string;
  callout?: string;
  titleVariants?: string[];

  /** Tiered Content Resource Bundle */
  titles?: TieredTitles;
  subtitles?: TieredSubtitles;
  narratives?: TieredNarratives;
  callouts?: {
    keyInsight?: string;
    takeaway?: string;
  };

  /** AI Content Bank (8 categorized blocks, 3 titles, 3 subtitles, 3 phrases, images, sources) */
  contentBank?: ContentBank;

  /** Zone content overrides (custom text/images dropped into specific zone IDs) */
  zoneOverrides?: Record<string, string>;

  /** Custom AI-generated zone/decoration outputs keyed by deterministic prompt slot key */
  customZones?: Record<string, string>;

  /** Standard text roles explicitly edited by the user in Content Bank (persists across all templates) */
  editedRoles?: Partial<Record<'title' | 'subtitle' | 'body' | 'source' | 'callout', boolean>>;

  /** Key metrics */
  stats: ContentStat[];

  /** Context for background/icon selection */
  keywords: string[];
  visualKeywords?: string[];
  mood?: 'professional' | 'playful' | 'minimal' | 'bold' | 'elegant';
  dataStory?: 'comparison' | 'trend' | 'distribution' | 'ranking' | 'composition';

  /** Chart data (existing format) */
  chartData: {
    labels: string[];
    datasets: any[];      // Chart.js dataset format
  };

  /** Suggested chart types for variant generation */
  suggestedChartTypes: string[];

  /** Suggested color palettes */
  colorPalettes?: FormatColorPalette[];

  /** Chart config (existing format) */
  chartConfig?: Record<string, any>;
}

// ========================================
// RENDERED FORMAT — After merging skeleton + content
// ========================================

/** A resolved zone with actual content filled in */
export interface RenderedZone {
  zone: FormatZone;
  resolvedContent?: string;           // For text zones
  resolvedValue?: string;             // For stat zones (the number)
  resolvedLabel?: string;             // For stat zones (the description)
  resolvedChartType?: string;         // For chart zones
  resolvedChartData?: any;            // For chart zones
  resolvedChartConfig?: any;          // For chart zones
  resolvedImageUrl?: string;          // For background zones
  resolvedGradient?: string;          // For background zones
  resolvedSvg?: string;              // For decoration zones
}

/** Fully rendered format ready for display */
export interface RenderedFormat {
  skeleton: FormatSkeleton;
  renderedZones: RenderedZone[];
  chartType: string;
  colorPalette: FormatColorPalette;
  /** Unique ID for this specific variant */
  variantId: string;
  /** Label for the gallery card (e.g., "Pie · Earth Tones · 1:1") */
  variantLabel: string;
}

// ========================================
// GALLERY STATE
// ========================================

/** Filter options for the format gallery */
export interface GalleryFilters {
  category?: FormatCategory;
  dimension?: string;          // Filter by aspect ratio
  chartType?: string;          // Filter by chart type
  style?: string;              // Filter by tag
}

// ========================================
// DATABASE ROW — What comes from Supabase
// ========================================

/** Row type for the format_blueprints table */
export interface FormatBlueprintRow {
  id: string;
  name: string;
  description: string | null;
  category: FormatCategory;
  skeleton: Record<string, any>;    // JSONB → parsed to FormatSkeleton
  dimensions: FormatDimensions;
  tags: string[];
  thumbnail_url: string | null;
  user_id: string | null;
  is_official: boolean;
  is_public: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type ZoneLayerAction = 'front' | 'back' | 'forward' | 'backward'

/** Effective CSS z-index for a zone; honors explicit zIndex override while keeping legacy type defaults when unset. */
export function getZoneZIndex(zone: Pick<FormatZone, 'type' | 'zIndex'>): number {
  if (typeof zone.zIndex === 'number' && Number.isFinite(zone.zIndex)) return zone.zIndex
  switch (zone.type) {
    case 'background': return 0
    case 'decoration': return 2
    case 'chart': return 4
    case 'image': return 5
    case 'text':
    case 'stat':
    default: return 15
  }
}
