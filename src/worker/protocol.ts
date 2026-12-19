import type {
  AlliterateRequest,
  AlliterateResult,
  AnalyseRequest,
  AnalyseResult,
  EntryRequest,
  EntryResult,
  Envelope,
  EtymologyRequest,
  EtymologyResult,
  InfoResult,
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

export interface PackMeta {
  file: string;
  fixture: boolean;
  verification: VerifyReleaseResult | null;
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
  write: { arg: WriteRequest; env: Envelope<WriteResult, "write"> };
  read: { arg: ReadRequest; env: Envelope<ReadResult, "read"> };
  transliterate: { arg: TranslitRequest; env: Envelope<TranslitResult, "translit"> };
  alliterate: { arg: AlliterateRequest; env: Envelope<AlliterateResult, "alliterate"> };
  rhyme: { arg: RhymeRequest; env: Envelope<RhymeResult, "rhyme"> };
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
