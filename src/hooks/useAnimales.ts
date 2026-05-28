import { useState, useEffect, useCallback } from "react";
import type { Animal } from "@/features/animales/types";
import {
  getAnimales,
  createAnimal,
  updateAnimal,
  deleteAnimal,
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
    await deleteAnimal(uuid);
    await refetch();
  };

  return { animals, total, loading, error, refetch, create, update, remove };
}
