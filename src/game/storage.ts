import { Collection } from './collection';
import { economyFromJSON, newEconomy, type EconomyState } from './economy';

// ?save=nom : partie séparée (tests), sans toucher à la vraie sauvegarde
const NS = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('save') : null;
const KEY = NS ? `poche-douce:${NS}:collection:v1` : 'poche-douce:collection:v1';
const KEY_V2 = NS ? `poche-douce:${NS}:save:v2` : 'poche-douce:save:v2';

// ---------- Sauvegarde v2 : collection + économie ----------
export interface SaveData {
  collection: Collection;
  economy: EconomyState;
}

/**
 * Lit une sauvegarde v2 ; à défaut, migre la collection v1 (la progression n'est jamais perdue) ;
 * à défaut, nouvelle partie. Fonction pure : testable sans navigateur.
 */
export function parseSave(rawV2: string | null, rawV1: string | null, size: number, now: number): SaveData {
  try {
    if (rawV2) {
      const d = JSON.parse(rawV2);
      if (d && d.v === 2) return { collection: Collection.fromJSON(size, d.collection), economy: economyFromJSON(d.economy, now) };
    }
  } catch {
    /* v2 illisible : on tente la v1 */
  }
  try {
    if (rawV1) return { collection: Collection.fromJSON(size, JSON.parse(rawV1)), economy: newEconomy(now) };
  } catch {
    /* v1 illisible */
  }
  return { collection: new Collection(size), economy: newEconomy(now) };
}

export function serializeSave(d: SaveData): string {
  return JSON.stringify({ v: 2, collection: d.collection.toJSON(), economy: d.economy });
}

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadSave(size: number, now = Date.now()): SaveData {
  return parseSave(read(KEY_V2), read(KEY), size, now);
}

export function writeSave(d: SaveData) {
  try {
    localStorage.setItem(KEY_V2, serializeSave(d));
  } catch {
    /* stockage bloqué */
  }
}

// ---------- Sauvegarde v1 (collection seule, utilisée jusqu'au branchement du hub V2) ----------

// Sauvegarde locale. Peut être indisponible (navigation privée) : le jeu continue sans.
export function loadCollection(size: number): Collection {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Collection.fromJSON(size, JSON.parse(raw));
  } catch {
    /* sauvegarde illisible ou stockage bloqué */
  }
  return new Collection(size);
}

export function saveCollection(c: Collection) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c.toJSON()));
  } catch {
    /* stockage bloqué */
  }
}

export function clearCollection() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* stockage bloqué */
  }
}
