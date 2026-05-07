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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAnimales();
      setAnimals(data);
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
    try {
      await createAnimal(a);
      await refetch();
    } catch (e) {
      throw e;
    }
  };

  const update = async (a: Animal) => {
    try {
      await updateAnimal(a);
      await refetch();
    } catch (e) {
      throw e;
    }
  };

  const remove = async (uuid: string) => {
    try {
      await deleteAnimal(uuid);
      await refetch();
    } catch (e) {
      throw e;
    }
  };

  return { animals, loading, error, refetch, create, update, remove };
}
