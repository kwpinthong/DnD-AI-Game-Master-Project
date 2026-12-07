// Named imports only: the file's `_note` must not reach the bundle.
import { skills, statuses } from '../assets/gen-v1-index.json';

const FILES = import.meta.glob<string>(['../assets/skills/*.webp', '../assets/statuses/*.webp'], { eager: true, import: 'default' });
const norm = (s: string) => s.trim().toLowerCase().replace(/[’']/g, "'");
const urlOf = (file: string) => FILES[`../assets/${file}`] ?? null;

const SKILLS = new Map(skills.filter((s) => !s.name.startsWith('spare-')).map((s) => [norm(s.name), s.file]));
const STATUSES = new Map(statuses.map((s) => [s.label, s.file]));

/** ISK-136: the gen-v1 picture of a skill by name, or null. */
export const skillArt = (name: string): string | null => {
  const f = SKILLS.get(norm(name));
  return f ? urlOf(f) : null;
};
/** ISK-136: the gen-v1 picture of a status by its label, or null. */
export const statusArt = (label: string): string | null => {
  const f = STATUSES.get(label);
  return f ? urlOf(f) : null;
};
