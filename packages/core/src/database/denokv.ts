import type { DottedSetData, IDatabase, Query } from "./types.ts";
import {
  applyInc,
  applyPush,
  applySet,
  applyUnset,
  matchesQuery,
} from "./operators.ts";

interface WithId {
  id: string;
}

interface CacheEntry<T> {
  data: T[];
  expiresAt: number;
}

const CACHE_TTL_MS = 500;

export class DenoKvAdapter<T extends WithId> implements IDatabase<T> {
  private static kv: Deno.Kv | null = null;
  private readonly namespace: string;
  private queryCache = new Map<string, CacheEntry<T>>();

  constructor(namespace: string) {
    this.namespace = namespace;
  }

  private async getKv(): Promise<Deno.Kv> {
    if (!DenoKvAdapter.kv) {
      const { resolveDenokvDbPath } = await import("./path.ts");
      const dbPath = resolveDenokvDbPath();
      await Deno.mkdir(dbPath.replace(/\/[^/]+$/, ""), {
        recursive: true,
      }).catch((e: unknown) => {
        if (!(e instanceof Deno.errors.AlreadyExists)) throw e;
      });
      DenoKvAdapter.kv = await Deno.openKv(dbPath);
    }
    return DenoKvAdapter.kv;
  }

  private key(id: string): Deno.KvKey {
    return [this.namespace, id];
  }

  private cacheKey(query?: Query<T>): string {
    if (!query) return "__all__";
    try {
      return JSON.stringify(query, (_k, v) => {
        if (v instanceof RegExp) return `__re__${v.source}__${v.flags}`;
        if (v instanceof Set) return `__set__${[...v].join(",")}`;
        return v;
      });
    } catch {
      return `__nocache__${Math.random()}`;
    }
  }

  private clearCache(): void {
    this.queryCache.clear();
  }

  async create(data: T): Promise<T> {
    const kv = await this.getKv();
    const rawId = (data as { id?: unknown }).id;
    const id = typeof rawId === "string" && rawId.trim()
      ? rawId.trim()
      : crypto.randomUUID();
    const record = { ...data, id } as T;
    await kv.set(this.key(id), { ...record });
    this.clearCache();
    return record;
  }

  async query(query?: Query<T>): Promise<T[]> {
    const ck = this.cacheKey(query);
    const now = Date.now();
    const cached = this.queryCache.get(ck);
    if (cached && now < cached.expiresAt) return cached.data;

    const kv = await this.getKv();
    const results: T[] = [];
    for await (const entry of kv.list<T>({ prefix: [this.namespace] })) {
      if (entry.value && matchesQuery(entry.value, query)) {
        results.push(entry.value);
      }
    }
    this.queryCache.set(ck, { data: results, expiresAt: now + CACHE_TTL_MS });
    return results;
  }

  async queryOne(query?: Query<T>): Promise<T | undefined> {
    const results = await this.query(query);
    return results[0];
  }

  async all(): Promise<T[]> {
    const kv = await this.getKv();
    const results: T[] = [];
    for await (const entry of kv.list<T>({ prefix: [this.namespace] })) {
      if (entry.value) results.push(entry.value);
    }
    return results;
  }

  async modify(
    query: Query<T>,
    operator: string,
    data: DottedSetData<T>,
  ): Promise<T[]> {
    const items = await this.query(query);
    const kv = await this.getKv();
    for (const item of items) {
      if (operator === "$push") {
        await this.atomicModify(item.id, (cur) => applyPush(cur, data), 20);
        continue;
      }
      let updated: T;
      if (operator === "$set") updated = applySet(item, data);
      else if (operator === "$unset") updated = applyUnset(item, data);
      else if (operator === "$inc") updated = applyInc(item, data);
      else updated = item;
      await kv.set(this.key(item.id), { ...updated });
    }
    this.clearCache();
    return this.query(query);
  }

  async delete(query: Query<T>): Promise<T[]> {
    const items = await this.query(query);
    const kv = await this.getKv();
    for (const item of items) await kv.delete(this.key(item.id));
    this.clearCache();
    return items;
  }

  async clear(): Promise<void> {
    const kv = await this.getKv();
    for await (const entry of kv.list({ prefix: [this.namespace] })) {
      await kv.delete(entry.key);
    }
    this.clearCache();
  }

  async atomicModify(
    id: string,
    transform: (current: T) => T,
    retries = 3,
  ): Promise<T> {
    const kv = await this.getKv();
    const k = this.key(id);
    for (let attempt = 0; attempt <= retries; attempt++) {
      const entry = await kv.get<T>(k);
      if (entry.value === null) {
        throw new Error(`[DenoKvAdapter] Record not found: ${id}`);
      }
      const updated = transform({ ...entry.value });
      const result = await kv.atomic().check(entry).set(k, updated).commit();
      if (result.ok) {
        this.clearCache();
        return updated;
      }
    }
    throw new Error(
      `[DenoKvAdapter] atomicModify failed after ${
        retries + 1
      } attempts on "${id}"`,
    );
  }

  async atomicIncrement(id: string): Promise<number> {
    const kv = await this.getKv();
    const k = this.key(id);
    for (let attempt = 0; attempt < 10; attempt++) {
      const entry = await kv.get<{
        id: string;
        value?: number;
        seq?: number;
      }>(k);
      const prev = Number(
        entry.value?.value ?? entry.value?.seq ?? 0,
      ) || 0;
      const next = prev + 1;
      const updated = {
        ...(entry.value ?? { id }),
        id,
        value: next,
        seq: next,
      };
      const result = await kv.atomic().check(entry).set(k, updated).commit();
      if (result.ok) return next;
    }
    throw new Error(
      `[DenoKvAdapter] atomicIncrement failed after 10 attempts on "${id}"`,
    );
  }

  static async close(): Promise<void> {
    if (DenoKvAdapter.kv) {
      await DenoKvAdapter.kv.close();
      DenoKvAdapter.kv = null;
    }
  }
}
