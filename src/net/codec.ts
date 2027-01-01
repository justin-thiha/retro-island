// Decode-only combinators for socket data. A codec checks an unknown value and
// returns a fresh, well-typed copy, or FAIL. Used by retroCodecs.ts, whose table
// is pinned to the retro types by the Equal checks below.

/** A sentinel, not null, so `nullable(c)` can decode a real null. */
export const FAIL: unique symbol = Symbol('fail');
export type Fail = typeof FAIL;

export interface Codec<T> {
  readonly decode: (v: unknown) => T | Fail;
}
export type Out<C> = C extends Codec<infer T> ? T : never;

/** Strict structural equality, sensitive to readonly and optional modifiers. */
export type Equal<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;
export type MustBeTrue<T extends true> = T;

/** Homomorphic flatten, so struct output compares equal to an interface. */
type Flat<T> = { [K in keyof T]: T[K] };

export interface Optional<T> extends Codec<T> {
  readonly optional: true;
}

type ReqKeys<S> = { [K in keyof S]: S[K] extends Optional<unknown> ? never : K }[keyof S];
type OptKeys<S> = { [K in keyof S]: S[K] extends Optional<unknown> ? K : never }[keyof S];
export type StructOut<S> = Flat<
  { readonly [K in ReqKeys<S>]: Out<S[K]> } & { readonly [K in OptKeys<S>]?: Out<S[K]> }
>;

type Fields = Record<string, unknown>;
export const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

export const string: Codec<string> = { decode: (v) => (typeof v === 'string' ? v : FAIL) };

/** Finite numbers only. Range rules belong to the reducer. */
export const number: Codec<number> = {
  decode: (v) => (typeof v === 'number' && Number.isFinite(v) ? v : FAIL),
};

export const boolean: Codec<boolean> = { decode: (v) => (typeof v === 'boolean' ? v : FAIL) };

const ID = /^[A-Za-z0-9_-]{12}$/;

/** A server-minted entity id, 12 base64url characters. Also keeps `__proto__` out of record keys. */
export function id<B extends string>(): Codec<B> {
  return { decode: (v) => (typeof v === 'string' && ID.test(v) ? (v as B) : FAIL) };
}

export function oneOf<const V extends readonly (string | number)[]>(values: V): Codec<V[number]> {
  return { decode: (v) => (values.includes(v as V[number]) ? (v as V[number]) : FAIL) };
}

export function nullable<T>(c: Codec<T>): Codec<T | null> {
  return { decode: (v) => (v === null ? null : c.decode(v)) };
}

/** Absent is fine; present must decode. JSON has no undefined, so absence is the only empty. */
export function optional<T>(c: Codec<T>): Optional<T> {
  return { decode: c.decode, optional: true };
}

export function array<T>(c: Codec<T>): Codec<readonly T[]> {
  return {
    decode: (v) => {
      if (!Array.isArray(v)) return FAIL;
      const out: T[] = [];
      for (const item of v) {
        const d = c.decode(item);
        if (d === FAIL) return FAIL;
        out.push(d);
      }
      return out;
    },
  };
}

export function tuple<const C extends readonly Codec<unknown>[]>(
  ...cs: C
): Codec<{ readonly [I in keyof C]: Out<C[I]> }> {
  return {
    decode: (v) => {
      if (!Array.isArray(v) || v.length !== cs.length) return FAIL;
      const out: unknown[] = [];
      for (let i = 0; i < cs.length; i++) {
        const d = cs[i]!.decode(v[i]);
        if (d === FAIL) return FAIL;
        out.push(d);
      }
      return out as { readonly [I in keyof C]: Out<C[I]> };
    },
  };
}

/** The first codec that decodes `v`. */
export function either<A, B>(a: Codec<A>, b: Codec<B>): Codec<A | B> {
  return {
    decode: (v) => {
      const d = a.decode(v);
      return d === FAIL ? b.decode(v) : d;
    },
  };
}

/** Copies only the named fields into a fresh object; unknown fields are dropped. */
export function struct<S extends Record<string, Codec<unknown>>>(shape: S): Codec<StructOut<S>> {
  const entries = Object.entries(shape);
  return {
    decode: (v) => {
      if (!isFields(v)) return FAIL;
      const out: Fields = {};
      for (const [key, c] of entries) {
        if (!Object.hasOwn(v, key)) {
          if ('optional' in c) continue;
          return FAIL;
        }
        const d = c.decode(v[key]);
        if (d === FAIL) return FAIL;
        out[key] = d;
      }
      return out as StructOut<S>;
    },
  };
}

/** Discriminated union on `tag`; each arm's output gains `{ readonly [tag]: arm }`. */
export function union<Tag extends string, A extends Record<string, Codec<object>>>(
  tag: Tag,
  arms: A,
): Codec<{ [K in keyof A]: Flat<{ readonly [T in Tag]: K } & Out<A[K]>> }[keyof A]> {
  type U = { [K in keyof A]: Flat<{ readonly [T in Tag]: K } & Out<A[K]>> }[keyof A];
  return {
    decode: (v) => {
      if (!isFields(v)) return FAIL;
      const arm = v[tag];
      if (typeof arm !== 'string' || !Object.hasOwn(arms, arm)) return FAIL;
      const d = arms[arm]!.decode(v);
      return d === FAIL ? FAIL : ({ [tag]: arm, ...d } as U);
    },
  };
}
