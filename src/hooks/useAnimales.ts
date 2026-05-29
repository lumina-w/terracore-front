import { useState, useEffect, useCallback } from "react";
import type { Animal } from "@/features/animales/types";
import {
  getAnimales,
  createAnimal,
  updateAnimal,
  deleteAnimal,
  bulkDeleteAnimals,
} from "@/features/animales/animalesService";

export function useAnimales() {
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { animals: fetched, count } = await getAnimales();
      setAnimals(fetched);
      setTotal(count);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const create = async (a: Animal) => {
    await createAnimal(a);
    await refetch();
  };

  const update = async (a: Animal) => {
    await updateAnimal(a);
    await refetch();
  };

  const remove = async (uuid: string) => {
    setAnimals(prev => prev.filter(a => a._uuid !== uuid));
    setTotal(prev => Math.max(0, prev - 1));
    try {
      await deleteAnimal(uuid);
      await refetch();
    } catch (e) {
      await refetch();
      throw e;
    }
  };

  const bulkDelete = async (uuids: string[]) => {
    const idSet = new Set(uuids)
    setAnimals(prev => prev.filter(a => !idSet.has(a._uuid)))
    setTotal(prev => Math.max(0, prev - uuids.length))
    try {
      await bulkDeleteAnimals(uuids)
    } catch (e) {
      await refetch()
      throw e
    }
  };

  return { animals, total, loading, error, refetch, create, update, remove, bulkDelete };
}
