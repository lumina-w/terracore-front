import { useState, useCallback, useRef } from "react";
import type { Animal, BackendAnimal } from "@/features/animales/types";
import { fromBackend, createAnimal, updateAnimal, deleteAnimal, bulkDeleteAnimals } from "@/features/animales/animalesService";
import { fetchWithAuth } from "@/services/auth";

export function useAnimales() {
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastQuery = useRef('');

  const load = useCallback(async (query: string) => {
    lastQuery.current = query;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/animals/?${query}`);
      if (!res.ok) throw new Error(String(res.status));
      const first = await res.json();
      const firstPage: BackendAnimal[] = first.results ?? [];
      const count: number = first.count ?? firstPage.length;

      if (!first.next || firstPage.length >= count) {
        setAnimals(firstPage.map(fromBackend));
        setTotal(count);
        return;
      }

      const pageSize = firstPage.length;
      const totalPages = Math.ceil(count / pageSize);

      const rest = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, i) =>
          fetchWithAuth(`/api/v1/animals/?${query}&page=${i + 2}`)
            .then(r => r.ok ? r.json() : { results: [] as BackendAnimal[] })
            .then((d: { results?: BackendAnimal[] }) => d.results ?? [])
        )
      );

      const all = [...firstPage, ...rest.flat()];
      setAnimals(all.map(fromBackend));
      setTotal(count);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const refetch = useCallback(() => load(lastQuery.current), [load]);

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

  return { animals, total, loading, error, load, refetch, create, update, remove, bulkDelete };
}
