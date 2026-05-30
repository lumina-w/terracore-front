import { useState, useEffect, useCallback } from "react";
import type { Animal } from "@/features/animales/types";
import type { BackendAnimal } from "@/features/animales/types";
import { fromBackend, createAnimal, updateAnimal, deleteAnimal, bulkDeleteAnimals } from "@/features/animales/animalesService";
import { fetchAllPages } from "@/services/auth";

export function useAnimales() {
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchAllPages<BackendAnimal>('/api/v1/animals/?page_size=500')
      .then(all => { const mapped = all.map(fromBackend); setAnimals(mapped); setTotal(mapped.length); })
      .catch(e => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { refetch(); }, [refetch]);

  const create = async (a: Animal) => { await createAnimal(a); refetch(); };
  const update = async (a: Animal) => { await updateAnimal(a); refetch(); };

  const remove = async (uuid: string) => {
    setAnimals(prev => prev.filter(a => a._uuid !== uuid));
    setTotal(prev => Math.max(0, prev - 1));
    try { await deleteAnimal(uuid); refetch(); }
    catch (e) { refetch(); throw e; }
  };

  const bulkDelete = async (uuids: string[]) => {
    const idSet = new Set(uuids);
    setAnimals(prev => prev.filter(a => !idSet.has(a._uuid)));
    setTotal(prev => Math.max(0, prev - uuids.length));
    try { await bulkDeleteAnimals(uuids); }
    catch (e) { refetch(); throw e; }
  };

  return { animals, total, loading, error, refetch, create, update, remove, bulkDelete };
}
