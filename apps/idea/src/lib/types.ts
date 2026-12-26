export type FlowKey = "home" | "main" | "library" | "standard";
export type LibraryKey = "human" | "assistant";

export interface Usage {
  promptTokens?: number | null;
  cachedTokens?: number | null;
  cacheRatio?: number | null;
  completionTokens?: number | null;
}

export interface InputTypeCount {
  type: string;
  count: number;
}

export interface Sample {
  key: string;
  name: string;
  erp: string;
  role: string;
  kind: string;
  app: string;
  api: string;
  clientModel?: string | null;
  upstreamModel?: string | null;
  responseModel?: string | null;
  time?: string | null;
  attempt?: string | null;
  trace: string;
  session?: string | null;
  sessionStable?: boolean;
  repos?: string[];
  branch?: string;
  files?: Record<string, number>;
  toolDefinitions?: number | null;
  toolsUsed?: number | null;
  counts: Record<string, number>;
  usage?: Usage;
  note?: string;
  inputTypes?: InputTypeCount[];
  humanSamples?: string[];
  reason?: string;
  finalAnswer?: string;
}

export interface DedupeData {
  main: {
    messagesRaw: number;
    messagesAfterInjected: number;
    injectedMessages: number;
    humanMessages: number;
    duplicateGroups: number;
    duplicateMessages: number;
    duplicateCopies: number;
    duplicateChars: number;
    earlierAssistantMessages: number;
    earlierCallsLowerBound: number;
    cacheRead: number | null;
    cacheRatio: number | null;
  };
  comparison: {
    instructionsEchoes: number;
    toolsEchoed: number;
    maasOutChars: number;
    finalAnswerChars: number;
    entryApi: string;
    upstreamApi: string;
  };
  excluded: {
    instructionsEchoes: number;
    toolsEchoed: number;
  };
  notes: string[];
}

export interface HeaderRow {
  name: string;
  value: string;
}

export interface FieldRow {
  key: string;
  value: string;
}

export interface StructureToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface StructureMessage {
  index: number | string;
  role: string;
  chars: number;
  contentPreview?: string | null;
  toolCalls?: StructureToolCall[];
}

export interface ResponseSampleItem {
  index: number;
  type: string;
  role?: string;
  chars?: number;
  textPreview?: string | null;
  name?: string;
  args?: Record<string, unknown>;
  omitted?: boolean;
}

export interface StructureMain {
  format: string;
  api: string;
  requestLine: string;
  headers: HeaderRow[];
  bodyFields: FieldRow[];
  roleStrip: string;
  categoryStrip: string;
  roleCounts: { role: string; count: number }[];
  humanEnvelope: { userRole: number; human: number; injected: number };
  assistantEnvelope: {
    total: number;
    withText: number;
    withTools: number;
    withReasoning: number;
  };
  sample: StructureMessage[];
  sampleNote: string;
}

export interface StructureComparison {
  format: string;
  api: string;
  requestLine: string;
  headers: HeaderRow[];
  bodyFields: FieldRow[];
  inputTypes: InputTypeCount[];
  sample: ResponseSampleItem[];
  sampleNote: string;
  entryApi: string;
  upstreamApi: string;
}

export interface MappingRow {
  chat: string;
  responses: string;
  note: string;
}

export interface StructureData {
  main: StructureMain;
  comparison: StructureComparison;
  mapping: MappingRow[];
}

export interface EvidenceRow {
  field: string;
  value: string;
  from: string;
  type: string;
  note: string;
}

export interface GroupLog {
  id: string;
  kind: string;
  name: string;
  session?: string | null;
  messages: number;
  unit?: string;
  toolCalls: number;
  note: string;
}

export interface GroupRepo {
  id: string;
  name: string;
  branch: string;
  branchKnown: boolean;
  evidence: string[];
  logs: GroupLog[];
}

export interface GroupPerson {
  id: string;
  name: string;
  erp: string;
  role: string;
  excluded: boolean;
  reason?: string;
  repos: GroupRepo[];
}

export interface GroupingData {
  evidenceRows: EvidenceRow[];
  people: GroupPerson[];
  coverage: { label: string; value: string }[];
  note: string;
}

export interface ToolRule {
  tools: string[];
  label: string;
  target: string;
  color: string;
}

export interface ToolCount {
  tool: string;
  count: number;
  label: string;
}

export interface ActionCount {
  label: string;
  count: number;
  color: string;
}

export interface ActionExample {
  tool: string;
  args: Record<string, unknown>;
  label: string;
  target: string;
}

export interface ActionsData {
  rules: ToolRule[];
  toolCounts: ToolCount[];
  actionCounts: ActionCount[];
  bashKinds: { label: string; count: number }[];
  examples: ActionExample[];
  writeCalls: number;
  totalToolCalls: number;
  distinctWriteFiles: number;
  note: string;
}

export interface SemanticTop {
  labelId: string;
  labelName: string;
  score: number;
}

export interface AtlasEvent {
  order: number;
  kind: "human" | "assistant" | "tool";
  library?: LibraryKey;
  msg: number | string;
  via: string;
  text?: string;
  chars?: number;
  truncated?: boolean;
  labelId?: string;
  label?: string;
  top?: SemanticTop[];
  vector?: number[];
  vectorNorm?: number;
  umap?: [number, number];
  libraryLabel?: string;
  tool?: string;
  target?: string;
  extra?: Record<string, unknown>;
}

export interface AtlasMeta {
  generated: string;
  title: string;
  subtitle: string;
  note: string;
  anonymization: string;
  sourceNote: string;
}

export interface AtlasData {
  meta: AtlasMeta;
  samples: {
    main: Sample;
    comparison: Sample;
    excluded: Sample;
  };
  dedupe: DedupeData;
  structure: StructureData;
  grouping: GroupingData;
  actions: ActionsData;
  events: AtlasEvent[];
}

export interface LibraryLabel {
  id: string;
  name: string;
  shortId: string;
  definition: string;
  color: string;
  count: number;
  examples: string[];
  center2d: [number, number];
  centroid2d: [number, number];
  labelOffset: [number, number];
  labelAnchor: "start" | "middle" | "end" | string;
  centroid: number[];
}

export interface LibraryPoint {
  id: string;
  text: string;
  x: number;
  y: number;
  labelId: string | null;
  noise: boolean;
  core?: boolean;
}

export interface EmbedSample {
  id: string;
  text: string;
  labelId: string;
  labelName: string;
  vector: number[];
}

export interface LibrarySection {
  key: string;
  prefix: string;
  title: string;
  subtitle: string;
  totalInputs: number;
  clusterCount: number;
  noiseCount: number;
  minClusterSize: number;
  labels: LibraryLabel[];
  points: LibraryPoint[];
  embedSamples: EmbedSample[];
}

export interface LibraryData {
  meta: {
    illustrative: boolean;
    note: string;
    model: string;
    dims: number;
    minClusterSize: number;
    noHumanReview: boolean;
  };
  human: LibrarySection;
  assistant: LibrarySection;
}
