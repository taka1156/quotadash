import type { z } from "zod";

/**
 * localStorage の1キーぶんの読み書き。中身はスキーマで確かめ、
 * 読めない・形が違うときは fallback を返す
 */
export const storageItem = <S extends z.ZodType>(
  key: string,
  schema: S,
  fallback: () => z.output<S>,
) => ({
  get: (): z.output<S> => {
    try {
      const stored = localStorage.getItem(key);
      if (!stored) {
        return fallback();
      }
      const parsed = schema.safeParse(JSON.parse(stored) as unknown);
      return parsed.success ? parsed.data : fallback();
    } catch {
      return fallback();
    }
  },
  set: (value: z.input<S>) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 保存できない（容量オーバーやプライベートブラウズ）ときは、画面の状態だけ変える
    }
  },
});
