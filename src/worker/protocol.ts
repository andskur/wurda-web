import type {
  AlliterateRequest,
  AlliterateResult,
  AnalyseRequest,
  AnalyseResult,
  AttestsResult,
  CompareRequest,
  CompareResult,
  EntryRequest,
  EntryResult,
  Envelope,
  EtymologyRequest,
  EtymologyResult,
  InfoResult,
  InscriptionResult,
  InscriptionsListResult,
  MetreListResult,
  MetreRequest,
  MetreResult,
  NameElementsResult,
  NameResult,
  PairingSummary,
  ParadigmRequest,
  ParadigmResult,
  ProfilesResult,
  ReadRequest,
  ReadResult,
  RhymeRequest,
  RhymeResult,
  ScriptSummary,
  SearchRequest,
  SearchResult,
  TranslitRequest,
  TranslitResult,
  VerifyReleaseResult,
  WriteRequest,
  WriteResult,
} from "../wasm/pkg/web/types";

export interface InscriptionsPackMeta {
  corpus?: string;
  label?: string;
  file: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  version?: string;
  size?: number;
}

export interface OptionalPackMeta {
  /** Language of a dictionary pack, or the corpus of an inscriptions pack. */
  language: string;
  /** Set on a pack that is loaded together with another optional pack. */
  companionOf?: string;
  /** What the pack holds. A pack without it holds dictionary words. */
  kind?: "lexicon" | "inscriptions";
  file: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  wordIndex?: string;
  version?: string;
  size?: number;
  entryCount?: number;
}

export interface PackMeta {
  file: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  wordIndex?: string;
  version?: string;
  size?: number;
  inscriptions?: InscriptionsPackMeta | null;
  optionalPacks?: Record<string, OptionalPackMeta>;
  inscriptionsPacks?: InscriptionsPackMeta[];
}

export type WorkerProgressPhase = "downloading" | "verifying" | "opening";

export interface WorkerProgress {
  phase: WorkerProgressPhase;
  loadedBytes: number;
  totalBytes: number;
}

export type WorkerInitErrorCode = "load_failed" | "verification_failed" | "mismatch";

export interface InscriptionsPackVerification {
  corpus: string;
  label: string;
  file: string;
  verification: VerifyReleaseResult;
}

export interface WorkerReadyPayload {
  packMeta: PackMeta;
  openMs: number;
  verifyMs: number | null;
  fixtureBuild: boolean;
  lexiconVerification: VerifyReleaseResult | null;
  inscriptionsVerification: VerifyReleaseResult | null;
  inscriptionsVerifications?: InscriptionsPackVerification[];
  inscriptionsWarning: string | null;
  info: InfoResult;
  scripts: ScriptSummary[];
  pairings: PairingSummary[];
  profiles: ProfilesResult;
}

export interface LanguageReadyPayload {
  language: string;
  openMs: number;
  verifyMs: number | null;
  verification: VerifyReleaseResult | null;
  info: InfoResult;
}

export interface WorkerMethodMap {
  info: { arg: undefined; env: Envelope<InfoResult, "info"> };
  scripts: { arg: undefined; env: Envelope<ScriptSummary[], "scripts"> };
  pairings: { arg: undefined; env: Envelope<PairingSummary[], "pairings"> };
  profiles: { arg: undefined; env: Envelope<ProfilesResult, "profiles"> };
  search: { arg: SearchRequest; env: Envelope<SearchResult, "search"> };
  entry: { arg: EntryRequest; env: Envelope<EntryResult, "entry"> };
  etymology: { arg: EtymologyRequest; env: Envelope<EtymologyResult, "etymology"> };
  paradigm: { arg: ParadigmRequest | string; env: Envelope<ParadigmResult, "forms"> };
  analyse: { arg: AnalyseRequest; env: Envelope<AnalyseResult, "analyse"> };
  attestations: { arg: string; env: Envelope<AttestsResult, "attests"> };
  inscription: { arg: string; env: Envelope<InscriptionResult, "inscription"> };
  inscriptions: { arg: undefined; env: Envelope<InscriptionsListResult, "inscriptions"> };
  buildName: { arg: { first: string; second: string; female?: boolean }; env: Envelope<NameResult, "name"> };
  nameElements: { arg: undefined; env: Envelope<NameElementsResult, "name_elements"> };
  write: { arg: WriteRequest; env: Envelope<WriteResult, "write"> };
  read: { arg: ReadRequest; env: Envelope<ReadResult, "read"> };
  transliterate: { arg: TranslitRequest; env: Envelope<TranslitResult, "translit"> };
  alliterate: { arg: AlliterateRequest; env: Envelope<AlliterateResult, "alliterate"> };
  rhyme: { arg: RhymeRequest; env: Envelope<RhymeResult, "rhyme"> };
  compare: { arg: CompareRequest; env: Envelope<CompareResult, "compare"> };
  metre: { arg: MetreRequest; env: Envelope<MetreResult, "metre"> };
  metres: { arg: undefined; env: Envelope<MetreListResult, "metres"> };
}

export type WorkerMethod = keyof WorkerMethodMap;

export type WorkerRequestMessage =
  | { type: "init"; forceReload?: boolean }
  | { type: "load-language"; language: string; forceReload?: boolean }
  | { type: "call"; id: number; method: WorkerMethod; arg?: unknown };

export type WorkerResponseMessage =
  | { type: "progress"; progress: WorkerProgress }
  | { type: "ready"; payload: WorkerReadyPayload }
  | {
      type: "init-error";
      code: WorkerInitErrorCode;
      message: string;
      devMessage?: string;
    }
  | { type: "language-progress"; language: string; progress: WorkerProgress }
  | { type: "language-ready"; language: string; payload: LanguageReadyPayload }
  | {
      type: "language-error";
      language: string;
      code: WorkerInitErrorCode;
      message: string;
      devMessage?: string;
    }
  | { type: "result"; id: number; envelope: Envelope<unknown> }
  | { type: "call-error"; id: number; message: string };
