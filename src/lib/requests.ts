import type {
  AlliterateRequest,
  AnalyseRequest,
  AttestsRequest,
  BindrunesRequest,
  CompareRequest,
  Direction,
  EntryRequest,
  EtymologyRequest,
  MetreRequest,
  MetreWordInput,
  ParadigmRequest,
  Pos,
  ReadRequest,
  RhymeRequest,
  SearchMode,
  SearchRequest,
  Separator,
  TranslitRequest,
  WriteRequest,
} from "../wasm/pkg/web/types";

function cleanOpt(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildSearchRequest(input: {
  query: string;
  language?: string | null;
  mode?: SearchMode;
  limit?: number;
  typos?: boolean;
  attestedOnly?: boolean;
}): SearchRequest {
  const req: SearchRequest = { query: input.query.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  if (input.mode) req.mode = input.mode;
  if (input.limit !== undefined) req.limit = input.limit;
  if (input.typos !== undefined) req.typos = input.typos;
  if (input.attestedOnly) req.attested_only = true;
  return req;
}

export function buildEntryRequest(input: {
  idOrLemma: string;
  language?: string | null;
  withRunes?: boolean;
}): EntryRequest {
  const req: EntryRequest = { id_or_lemma: input.idOrLemma.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  if (input.withRunes !== undefined) req.with_runes = input.withRunes;
  return req;
}

export function buildEtymologyRequest(input: { id: string; maxDepth?: number }): EtymologyRequest {
  const req: EtymologyRequest = { id: input.id.trim() };
  if (input.maxDepth !== undefined) req.max_depth = input.maxDepth;
  return req;
}

export function buildParadigmRequest(id: string): ParadigmRequest {
  return { id: id.trim() };
}

export function buildAnalyseRequest(input: { form: string; language?: string | null }): AnalyseRequest {
  const req: AnalyseRequest = { form: input.form.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  return req;
}

export function buildAttestsRequest(input: {
  idOrLemma: string;
  language?: string | null;
  country?: string | null;
  region?: string | null;
  period?: string | null;
  limit?: number;
  offset?: number;
}): AttestsRequest {
  const req: AttestsRequest = { id_or_lemma: input.idOrLemma.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  const country = cleanOpt(input.country);
  if (country) req.country = country;
  const region = cleanOpt(input.region);
  if (region) req.region = region;
  const period = cleanOpt(input.period);
  if (period) req.period = period;
  if (input.limit !== undefined) req.limit = input.limit;
  if (input.offset !== undefined) req.offset = input.offset;
  return req;
}

export function buildWriteRequest(input: {
  textOrId: string;
  slot?: string | null;
  pairing?: string | null;
  separator?: Separator | null;
  direction?: Direction | null;
  maxAlternatives?: number;
  trace?: boolean;
  bindrunes?: boolean;
}): WriteRequest {
  const req: WriteRequest = { text_or_id: input.textOrId.trim() };
  const slot = cleanOpt(input.slot);
  if (slot) req.slot = slot;
  const pairing = cleanOpt(input.pairing);
  if (pairing) req.pairing = pairing;
  if (input.separator !== undefined && input.separator !== null) req.separator = input.separator;
  if (input.direction !== undefined && input.direction !== null) req.direction = input.direction;
  if (input.maxAlternatives !== undefined) req.max_alternatives = input.maxAlternatives;
  if (input.trace !== undefined) req.trace = input.trace;
  if (input.bindrunes !== undefined) req.bindrunes = input.bindrunes;
  return req;
}

export function buildBindrunesRequest(script: string): BindrunesRequest {
  return { script: script.trim() };
}

export function buildReadRequest(input: {
  runes: string;
  pairing?: string | null;
  maxCandidates?: number;
}): ReadRequest {
  const req: ReadRequest = { runes: input.runes.trim() };
  const pairing = cleanOpt(input.pairing);
  if (pairing) req.pairing = pairing;
  if (input.maxCandidates !== undefined) req.max_candidates = input.maxCandidates;
  return req;
}

export function buildTranslitRequest(input: {
  text: string;
  script?: string | null;
  reverse?: boolean;
}): TranslitRequest {
  const req: TranslitRequest = { text: input.text };
  const script = cleanOpt(input.script);
  if (script) req.script = script;
  if (input.reverse !== undefined) req.reverse = input.reverse;
  return req;
}

export function buildAlliterateRequest(input: {
  word: string;
  language?: string | null;
  pos?: Pos[];
  limit?: number;
  prefixSkip?: boolean;
  sameVowel?: boolean;
  norse?: boolean;
  sameRoot?: boolean;
}): AlliterateRequest {
  const req: AlliterateRequest = { word: input.word.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  if (input.pos && input.pos.length > 0) req.pos = input.pos;
  if (input.limit !== undefined) req.limit = input.limit;
  if (input.prefixSkip !== undefined) req.prefix_skip = input.prefixSkip;
  if (input.sameVowel !== undefined) req.same_vowel = input.sameVowel;
  if (input.norse !== undefined) req.norse = input.norse;
  if (input.sameRoot !== undefined) req.same_root = input.sameRoot;
  return req;
}

export function buildRhymeRequest(input: {
  word: string;
  language?: string | null;
  pos?: Pos[];
  limit?: number;
  prefixSkip?: boolean;
  half?: boolean;
  loose?: boolean;
  sameRoot?: boolean;
}): RhymeRequest {
  const req: RhymeRequest = { word: input.word.trim() };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  if (input.pos && input.pos.length > 0) req.pos = input.pos;
  if (input.limit !== undefined) req.limit = input.limit;
  if (input.prefixSkip !== undefined) req.prefix_skip = input.prefixSkip;
  if (input.half !== undefined) req.half = input.half;
  if (input.loose !== undefined) req.loose = input.loose;
  if (input.sameRoot !== undefined) req.same_root = input.sameRoot;
  return req;
}

export function buildCompareRequest(input: {
  words: string[];
  language?: string | null;
}): CompareRequest {
  const req: CompareRequest = {
    words: input.words.map((w) => w.trim()).filter(Boolean),
  };
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  return req;
}

export function buildMetreRequest(input: {
  language?: string | null;
  metre?: string | null;
  text?: string | null;
  words?: MetreWordInput[] | null;
  inscription?: string | null;
  section?: string | null;
}): MetreRequest {
  const req: MetreRequest = {};
  const lang = cleanOpt(input.language);
  if (lang) req.language = lang;
  const metre = cleanOpt(input.metre);
  if (metre) req.metre = metre;
  if (input.words && input.words.length > 0) {
    req.words = input.words;
  } else if (input.inscription !== undefined && input.inscription !== null) {
    const ins = cleanOpt(input.inscription);
    if (ins) req.inscription = ins;
    const section = cleanOpt(input.section);
    if (section) req.section = section;
  } else if (input.text !== undefined && input.text !== null) {
    req.text = input.text;
  }
  return req;
}
