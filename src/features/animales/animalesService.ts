import type { BackendAnimal, Animal } from './types';
import { fetchWithAuth } from '@/services/auth';

const BASE = '/api/v1/animals';

const TYPE_MAP: Record<BackendAnimal['type'], Animal['tipo']> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
};

const TYPE_MAP_INV: Record<Animal['tipo'], BackendAnimal['type']> = {
  Bovino: 'bovino',
  Porcino: 'porcino',
  Ovino: 'ovino',
  Caprino: 'caprino',
  Equino: 'equino',
  Avícola: 'avicola',
  Otro: 'otro',
};

const HEALTH_MAP: Record<BackendAnimal['health_status'], Animal['salud']> = {
  sano: 'Saludable',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
  fallecido: 'Fallecido',
};

const HEALTH_MAP_INV: Record<Animal['salud'], BackendAnimal['health_status']> = {
  Saludable: 'sano',
  Enfermo: 'enfermo',
  'En tratamiento': 'en_tratamiento',
  Cuarentena: 'cuarentena',
  Fallecido: 'fallecido',
};

export function fromBackend(b: BackendAnimal): Animal {
  return {
    _uuid: b.id,
    id: b.code,
    nombre: b.name,
    tipo: TYPE_MAP[b.type.toLowerCase() as BackendAnimal['type']],
    raza: b.breed,
    nacimiento: b.birth_date ?? '',
    peso: Number(b.weight_kg ?? 0),
    salud: HEALTH_MAP[b.health_status.toLowerCase() as BackendAnimal['health_status']],
    ubicacion: b.location,
    purchase_price: b.purchase_price != null ? Number(b.purchase_price) : null,
    created_at: b.created_at ?? '',
    note: b.note ?? null,
  };
}

export function toBackend(a: Partial<Animal>): Record<string, unknown> {
  return {
    code: a.id,
    name: a.nombre,
    type: a.tipo != null ? TYPE_MAP_INV[a.tipo] : undefined,
    breed: a.raza,
    birth_date: a.nacimiento || null,
    weight_kg: a.peso != null ? String(a.peso) : null,
    health_status: a.salud != null ? HEALTH_MAP_INV[a.salud] : undefined,
    location: a.ubicacion,
    purchase_price: a.purchase_price ?? null,
    note: a.note ?? null,
  };
}

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch {
    // body no es JSON, usar status
  }
  throw new Error(message)
}

export async function getAnimales(): Promise<{ animals: Animal[]; count: number }> {
  const firstRes = await fetchWithAuth(`${BASE}/?page_size=500`);
  if (!firstRes.ok) throw new Error(String(firstRes.status));
  const firstData = await firstRes.json();

  if (Array.isArray(firstData)) {
    return { animals: firstData.map(fromBackend), count: firstData.length };
  }

  const results: BackendAnimal[] = [...(firstData.results ?? [])];
  const total: number = firstData.count ?? results.length;

  if (firstData.next && results.length > 0 && results.length < total) {
    const pageSize = results.length;
    const totalPages = Math.ceil(total / pageSize);
    const pagePromises = [];
    for (let p = 2; p <= totalPages; p++) {
      pagePromises.push(fetchWithAuth(`${BASE}/?page=${p}&page_size=${pageSize}`));
    }
    const responses = await Promise.all(pagePromises);
    for (const res of responses) {
      if (!res.ok) continue;
      const data = await res.json();
      results.push(...(data.results ?? (Array.isArray(data) ? data : [])));
    }
  }

  return { animals: results.map(fromBackend), count: total };
}

export async function createAnimal(a: Animal): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(a)),
  });
  if (!response.ok) await throwApiError(response);
  return fromBackend(await response.json());
}

export async function updateAnimal(a: Animal): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/${a._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(a)),
  });
  if (!response.ok) await throwApiError(response);
  return fromBackend(await response.json());
}

export async function deleteAnimal(uuid: string): Promise<void> {
  const response = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  });
  if (!response.ok) await throwApiError(response);
}

export type ImportValidationError = {
  row: number;
  fields: Record<string, string[]>;
}

export type ImportResult =
  | { status: 'OK'; created: number; errors: { row: number; detail: string }[]; total: number }
  | { status: 'VALIDATION_FAILED'; error_count: number; error_rows: number[]; errors: ImportValidationError[]; total_rows: number }

export async function bulkDeleteAnimals(uuids: string[]): Promise<void> {
  const response = await fetchWithAuth(`${BASE}/bulk-delete/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: uuids }),
  });
  if (!response.ok) await throwApiError(response);
}

export async function patchAnimalNote(uuid: string, note: string): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  });
  if (!response.ok) await throwApiError(response);
  return fromBackend(await response.json());
}

export async function importAnimales(records: Animal[]): Promise<ImportResult> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 400 && data?.status === 'VALIDATION_FAILED') return data as ImportResult
  if (!res.ok) {
    const first = data && typeof data === 'object' ? Object.values(data)[0] : null
    throw new Error(Array.isArray(first) ? first[0] : String(first ?? res.status))
  }
  return { ...data, status: 'OK' }
}
