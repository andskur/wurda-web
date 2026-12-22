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
  file: string;
  verification: VerifyReleaseResult | null;
}

export interface PackMeta {
  file: string;
  fixture: boolean;
  verification: VerifyReleaseResult | null;
  inscriptions?: InscriptionsPackMeta | null;
}

export interface WorkerReadyPayload {
  packMeta: PackMeta;
  openMs: number;
  info: InfoResult;
  scripts: ScriptSummary[];
  pairings: PairingSummary[];
  profiles: ProfilesResult;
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
  | { type: "init" }
  | { type: "call"; id: number; method: WorkerMethod; arg?: unknown };

export type WorkerResponseMessage =
  | { type: "ready"; payload: WorkerReadyPayload }
  | { type: "init-error"; message: string }
  | { type: "result"; id: number; envelope: Envelope<unknown> }
  | { type: "call-error"; id: number; message: string };
