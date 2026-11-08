export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type Role = 'preserve' | 'system' | 'user' | 'assistant'
export type Lifetime = 'request' | 'snapshot'
export type Stability = 'asset' | 'conversation' | 'evaluation' | 'assembly' | 'snapshot'
export interface Rule { id: string; kind: string; enabled: boolean; role: Role; lifetime: Lifetime; depth: number | null; text: string; name: string; inputMode?: 'source' | 'text'; delivery?: 'context' | 'pre-step' }
export type RuleInput = Pick<Rule, 'id' | 'kind'> & Partial<Omit<Rule, 'id' | 'kind'>>
export interface LayoutOverride { target: string; anchor: string; side: 'before' | 'after'; detach: boolean }
export interface ResourcePosition { sourceId: string; positionId: string; enabled: boolean; placement: 'source' | 'list'; anchor?: 'end' | { sourceId: string; positionId: string; side: 'before' | 'after' } }
export interface PositionDescriptor { parentId?: string; configurable?: boolean; note?: [string, string]; id: string; name: [string, string]; match?: { field?: string; group?: string; depth?: boolean }; anchor?: { sourceId: string; fields?: string[]; side: 'before' | 'after' }; macros?: string[] }
/** Legacy four-item priority lists are accepted; normalization removes user, since manual positions always override automatic rules. */
export interface ResourceLayoutPolicy { priority?: string[] | 'user' | 'preset'; positions?: ResourcePosition[]; version: 1; source: 'manual' | 'preset-slots'; identity: 'preserve' | 'position'; fallback: 'source-order' | 'error'; overrides: LayoutOverride[] }
export interface ResourceLayout { strategies?: StrategyDescriptor[]; sortingStages?: Array<{ strategy: string; nodeIds: string[] }>; priorityOrder?: string[]; positionDecisions?: Array<Record<string, any>>; version: 1; legacy: boolean; policy: ResourceLayoutPolicy | null; slots: Array<Record<string, any>>; blocks: Array<Record<string, any>> }
export function normalizeLayout(value: unknown): ResourceLayoutPolicy | undefined
export function describeResourceLayout(nodes: Array<Record<string, any>>, preset: Preset, slots?: Array<Record<string, any>>): ResourceLayout
export function withBlockMove(preset: Preset, layout: ResourceLayout, target: string, anchor: string, side?: 'before' | 'after', detach?: boolean): Preset
export interface HistoryPolicy { version: 1; enabled: boolean; sources: Array<{ kind: string; include: boolean }>; contentTypes: { text: boolean; image: boolean; reasoning: boolean }; fragments: Array<{ id: string; sourceKind: string; start: string; end: string; mode: 'lines' | 'literal'; enabled: boolean }> }
export interface Preset { historyPolicy?: HistoryPolicy; layout?: ResourceLayoutPolicy; backend?: 'native' | 'core'; format: 'dsh-tavern-request-assembly'; version: 1; name: string; placement: 'st' | 'modules' | 'native-roles' | 'native-slots'; rules: Rule[]; id?: string }
export interface CatalogPreset extends Preset { id: string; builtin?: true; pluginId?: string }
export type PresetInput = Omit<Preset, 'rules' | 'placement'> & { placement?: Preset['placement']; rules: RuleInput[] }
export interface NativeMessage { id: string; role: string; content: Array<{ type: string; [key: string]: unknown }>; source?: { kind?: string; [key: string]: unknown }; [key: string]: unknown }
/** Detached and deeply frozen at runtime. Resolvers must be read-only in both modes. */
export interface SourceContext {
  readonly sessionId: string; readonly turn: number | null; readonly step: number | null;
  readonly preview: boolean; readonly signal?: AbortSignal;
  readonly preset: Readonly<Preset>; readonly assets: Readonly<Record<string, unknown>>;
  readonly nativeMessages: readonly NativeMessage[]; readonly inputIds: readonly string[];
}
export interface ContentGuide { contains: [string, string]; origin: [string, string]; editable: [string, string]; editAt: [string, string] }
export interface Descriptor {
  ownsSlots: boolean; positions?: PositionDescriptor[]; textParserAliasFor?: string; contentGuide?: ContentGuide;
  id: string; pluginId: string; name: string; version: number; stability: Stability;
  dependencies: string[]; multiple: boolean; roles: Role[]; lifetimes: Lifetime[]; depth: boolean;
  generationRequiresPlugin: boolean; recordedContentSurvivesRemoval: true; acceptsText: boolean; supportsModule: boolean; moduleAvailable: boolean;
}
export interface BlockBase {
  id: string; positionId?: string; name?: string; referenceOnly?: boolean; stability?: Stability;
  source?: { resourceId?: string; field?: string }; depth?: number; order?: number; group?: string;
  children?: Json[];
}
export interface TextBlock extends BlockBase {
  type: 'text'; text: string; role?: Exclude<Role, 'preserve'>;
  /** Source-validated literal text inserted after ordinary macro expansion, without recursive evaluation. */
  literalMacros?: Record<string, string>;
  claims?: Array<{ sourceId: string; blockId: string }>;
  targetSourceId?: string;
}
export interface NativeBlock extends BlockBase { type: 'native'; messageIds: string[] }
export interface ReferenceBlock extends BlockBase {
  type: 'reference'; sourceId: string; blockIds?: string[]; role?: Exclude<Role, 'preserve'>;
  honorEnabled?: boolean; useOwnerRule?: boolean; lock?: boolean; owner?: string;
}
export interface SourceOutput { blocks: Array<TextBlock | NativeBlock | ReferenceBlock>; macros?: Record<string, string>; diagnostics?: Json[] }
export type SourceDefinition = Pick<Descriptor, 'id' | 'pluginId' | 'name'> & Partial<Omit<Descriptor, 'id' | 'pluginId' | 'name' | 'moduleAvailable'>> & {
  moduleAvailable?(context: { sessionId?: string }): boolean;
  resolve?(context: SourceContext, rule: Readonly<Rule>): SourceOutput | Promise<SourceOutput>;
  parseText?(context: SourceContext, rule: Readonly<Rule>): SourceOutput | Promise<SourceOutput>;
  renderText?(input: { text: string; context: SourceContext; variables: Map<string, string>; block: TextBlock; diagnostics: Json[]; identity: string }): string;
  /** Read-only synchronous lease check after all asynchronous sources have resolved. */
  validateResolved?(context: SourceContext): void;
}
export const ASSEMBLY_SERVICE: 'dshPromptSources'
export const SOURCE_PROTOCOL_VERSION: 1
export interface StrategyDescriptor { id: string; pluginId: string; name: [string, string] }
/** Detached and deeply frozen at runtime. IDs address whole resolved nodes, not embedded macro children. */
export interface StrategyContext {
  readonly nodes: ReadonlyArray<Readonly<Record<string, any>>>;
  readonly remainingNodeIds: readonly string[];
  readonly preset: Readonly<Preset>; readonly logical: boolean;
}
export interface StrategyResult {
  claimedNodeIds: string[];
  /** Full node permutation; unclaimed nodes retain relative order. */
  order?: string[];
  /** Defaults to true for explicit order; false retains native role/delivery projection. */
  adaptPosition?: boolean;
  detachSlotNodeIds?: string[]; depthNodeIds?: string[];
  diagnostics?: Json[];
}
export interface StrategyDefinition extends StrategyDescriptor { execute(context: StrategyContext): StrategyResult }
export interface StrategySnapshot { list(): StrategyDescriptor[]; execute(id: string, context: StrategyContext): StrategyResult }
export const STRATEGY_SERVICE: 'dshPromptStrategies'
export const STRATEGY_PROTOCOL_VERSION: 1
export class PositionStrategyRegistry {
  readonly version: 1;
  register(definition: StrategyDefinition): () => void;
  list(): StrategyDescriptor[]; snapshot(): StrategySnapshot;
}
export function createPositionStrategyRegistry(): PositionStrategyRegistry
export class RequestSourceRegistry {
  constructor(options?: { renderText?: SourceDefinition['renderText']; strategies?: PositionStrategyRegistry });
  readonly strategies: PositionStrategyRegistry;
  readonly version: 1;
  register(source: SourceDefinition): () => void;
  list(context?: { sessionId?: string }): Descriptor[];
  resolve(context: SourceContext): Promise<unknown>;
  resolveSync(context: SourceContext): unknown;
}
export function createDshRegistry(): RequestSourceRegistry
export function registerDshSources(registry: RequestSourceRegistry, options?: { sectionPlugin?(section: Record<string, any>): string | null }): () => void
export function parseDshText(context: SourceContext, rule: Readonly<Rule>): SourceOutput
export interface AssemblyOptions {
  afterAssembly?(result: AssemblyResult, context: SourceContext): void;
  preset: PresetInput; registry?: RequestSourceRegistry; assets?: Record<string, unknown>;
  nativeMessages?: NativeMessage[]; inputIds?: string[]; previous?: AssemblyResult | null;
  snapshots?: unknown[]; maxBytes?: number; preview?: boolean;
  sessionId?: string; turn?: number; step?: number; signal?: AbortSignal;
}
export interface PlacementControl { ruleId: string; control: 'preset' | 'mixed' | 'independent' | 'native' | 'empty'; owned: number; independent: number }
export interface AssemblyResult { resourceLayout?: ResourceLayout; placementControls?: PlacementControl[]; messages: NativeMessage[]; nodes: Array<Record<string, unknown>>; sources: Descriptor[]; snapshots: unknown[]; diagnostics: Json[]; [key: string]: unknown }
export function assembleRequest(options: AssemblyOptions): AssemblyResult
export function assembleRequestAsync(options: AssemblyOptions): Promise<AssemblyResult>
export function textOf(message: NativeMessage): string
export const FORMAT: 'dsh-tavern-request-assembly'
export const BUILTINS: readonly Preset[]
export function normalizePreset(value: unknown): Preset

export function moveRule(rules: Rule[], id: string, targetId: string): Rule[]
export class AssemblyPresetStore {
  constructor(root: string, options?: { mode?: () => string | null; builtins?: readonly Preset[]; defaultPresetId?: string; unified?: boolean });
  registerPresets(definition: { pluginId: string; presets: Array<PresetInput & { id: string }> }): () => void;
  list(): CatalogPreset[]; get(id: string): CatalogPreset; save(value: PresetInput, id?: string): Preset; remove(id: string): void;
  migrateLegacy(root: string): boolean; hasSelection(sessionId: string): boolean;
  selection(id: string): Preset | null; apply(sessionId: string, id: string | null): Preset | null; applySnapshot(sessionId: string, preset: Preset | null): Preset | null; copySelection(from: string, to: string): void;
}
export class RequestAssembler {
  constructor(options: { ctx: { get(name: string): any }; store: any; resources: any; registry?: RequestSourceRegistry; sessionReads?: any; owner?: string; afterAssembly?: AssemblyOptions['afterAssembly'] });
  sources(sessionId?: string): Descriptor[]; available(): boolean; capabilities(): {native: boolean; core: boolean; coreExtensionInstalled: boolean; defaultBackend: 'native'; nativeHistoryControl: false; nativeRoles: string[]; nativeUserDelivery: string[]; nativeUserEntersHistory: true}; requireAvailable(preset?: Preset): void; requestAssemblyAvailable(sessionId?: string): boolean; registerRequestBackend(backend: { id: 'core'; available(): boolean; execute(payload: any, next: () => Promise<any>): Promise<any>; startsSeries?(agent: any): boolean }): () => void; selected(id: string): Preset | null;
  execute(payload: any, next: () => Promise<any>): Promise<any>; preview(input: any): Promise<AssemblyResult>;
}
export function projectSystemSnapshots(logical: AssemblyResult, nativeMessages: NativeMessage[], maxBytes?: number, options?: { preview?: boolean; systemPromptUpdate?: string }): AssemblyResult

export const name: "dsh-prompt-assembler"
export const inject: string[]
export function apply(ctx: any, config: { storageDir: string; security?: Record<string, unknown> }): { readonly version: string; registry: RequestSourceRegistry; strategies: PositionStrategyRegistry; registerPresets(definition: { pluginId: string; presets: Array<PresetInput & { id: string }> }): () => void; store: AssemblyPresetStore; runtime: RequestAssembler; history: { store: { get(sessionId: string): { revision: number; policy: Json }; save(sessionId: string, policy: Json, expectedRevision: number): { revision: number; policy: Json } }; readEvents(session: { id: string }): Promise<any[]>; readContext(sessionId: string): Promise<Record<string, any>> }; migrateLegacy(root: string): boolean; attachTavern(options: Record<string, unknown>): () => void }
declare const plugin: { name: typeof name; inject: typeof inject; apply: typeof apply }
export default plugin

export function presetBackend(preset?: Preset | null): 'native' | 'core'
export function validateNativePreset(preset: PresetInput): Preset

export function positionRows(preset: Preset, sources: Descriptor[]): Array<ResourcePosition & { key: string; source: Descriptor; position: PositionDescriptor; missing?: boolean }>
export function configurePosition(preset: Preset, sources: Descriptor[], key: string, patch: Partial<Pick<ResourcePosition, 'enabled' | 'placement'>>, beforeKey?: string | null): Preset
