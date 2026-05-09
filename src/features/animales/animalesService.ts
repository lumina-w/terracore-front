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

export async function getAnimales(): Promise<Animal[]> {
  const response = await fetchWithAuth(`${BASE}/`);
  if (!response.ok) await throwApiError(response);
  const data = await response.json();
  const raw: BackendAnimal[] = data.results ?? data;
  return raw.map(fromBackend);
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

export async function importAnimales(
  records: Animal[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
