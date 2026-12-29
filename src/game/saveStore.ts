import { config, optionChoices, optionRanges } from '../config';

const KEY = 'swing.save';
/** 예전 버전의 기록까지 합쳐 이 수만큼만 남긴다. */
const MAX_RECORDS = 40;

export interface SavedRecord {
  time: number;
  splits: number[];
  /** 이동 경로. 너무 길어 남기지 않았으면 null. */
  ghost: number[] | null;
}

type Options = typeof config.options;

interface SaveData {
  records: Record<string, SavedRecord>;
  collected: string[];
  options: Partial<Options>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => Number.isFinite(item));

const isRecord = (value: unknown): value is SavedRecord =>
  isObject(value) &&
  Number.isFinite(value.time) &&
  isNumbers(value.splits) &&
  (value.ghost === null || isNumbers(value.ghost));

/** 기본값과 종류가 같고, 정해진 범위나 목록 안에 있는지 */
function isOption(key: string, value: unknown): boolean {
  if (!Object.hasOwn(config.options, key)) return false;
  if (Object.hasOwn(optionChoices, key)) {
    return typeof value === 'string' && Object.hasOwn(optionChoices[key as keyof typeof optionChoices], value);
  }
  if (!Object.hasOwn(optionRanges, key)) return typeof value === 'boolean';
  const { min, max } = optionRanges[key as keyof typeof optionRanges];
  return typeof value === 'number' && value >= min && value <= max;
}

/** 저장된 글을 믿지 않고, 모양이 맞는 것만 골라낸다. */
function parse(text: string | null): SaveData {
  const raw: unknown = text === null ? {} : JSON.parse(text);
  const data = isObject(raw) ? raw : {};
  const records = Object.entries(isObject(data.records) ? data.records : {});
  const options = Object.entries(isObject(data.options) ? data.options : {});
  return {
    records: Object.fromEntries(
      records.filter((entry): entry is [string, SavedRecord] => isRecord(entry[1])),
    ),
    collected: Array.isArray(data.collected)
      ? data.collected.filter((item) => typeof item === 'string')
      : [],
    options: Object.fromEntries(options.filter(([key, value]) => isOption(key, value))),
  };
}

/** 기록, 수집품, 설정을 브라우저에 저장한다. 저장에 실패해도 게임 중에는 메모리에 남는다. */
export class SaveStore {
  /** 저장하지 못했는지. 화면에 알리는 데 쓴다. */
  failed = false;
  private data: SaveData = { records: {}, collected: [], options: {} };

  /** open은 저장소를 돌려준다. 막혀 있으면 던질 수 있다. */
  constructor(private readonly open: () => Storage) {
    try {
      this.data = parse(open().getItem(KEY));
    } catch {
      // 저장소가 막혔거나 내용이 망가졌으면 빈 상태로 시작한다.
    }
  }

  get collected(): readonly string[] {
    return this.data.collected;
  }

  get options(): Partial<Options> {
    return this.data.options;
  }

  record(key: string): SavedRecord | null {
    return this.data.records[key] ?? null;
  }

  setRecord(key: string, record: SavedRecord): void {
    // 다시 넣어 가장 최근 것으로 만들고, 오래된 것부터 버린다.
    const { [key]: _old, ...rest } = this.data.records;
    const entries = [...Object.entries(rest), [key, record] as const];
    this.data.records = Object.fromEntries(entries.slice(-MAX_RECORDS));
    this.write();
  }

  addCollected(item: string): void {
    if (this.data.collected.includes(item)) return;
    this.data.collected.push(item);
    this.write();
  }

  setOptions(options: Partial<Options>): void {
    this.data.options = { ...options };
    this.write();
  }

  private write(): void {
    try {
      this.open().setItem(KEY, JSON.stringify(this.data));
      this.failed = false;
    } catch {
      this.failed = true;
    }
  }
}
