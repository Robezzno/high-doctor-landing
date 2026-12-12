import { getCollection, type CollectionEntry } from 'astro:content';

import { blogT } from '../../i18n/blog';
import {
  findMissingTranslations,
  NEWS_CATEGORIES,
  NEWS_LANGS,
  NEWS_ROUTES,
  type NewsCategory,
  type NewsLang,
} from './schema';

/** Posts por página del listado (contrato del prompt 05). */
export const POSTS_PER_PAGE = 12;

export { NEWS_CATEGORIES, NEWS_LANGS, NEWS_ROUTES };
export type { NewsCategory, NewsLang };

/** Entrada de la colección `news`. */
export type NewsEntry = CollectionEntry<'news'>;

/* ------------------------------------------------------------------ */
/* Rutas                                                               */
/* ------------------------------------------------------------------ */

/** Idiomas cuyo blog cuelga de `/<lang>/<base>/` (las rutas dinámicas `[lang]/[section]`). */
export const PREFIXED_NEWS_LANGS = NEWS_LANGS.filter((lang) => lang !== 'es' && lang !== 'en');

/** Segmento de la base bajo el prefijo de idioma: `nachrichten` para `/de/nachrichten/`. */
export function newsSection(lang: NewsLang): string {
  return NEWS_ROUTES[lang].base.split('/').filter(Boolean).at(-1) ?? '';
}

export function blogBase(lang: NewsLang): string {
  return NEWS_ROUTES[lang].base;
}

/** Segmento de idioma para las rutas auxiliares: `/noticias/pagina/2/` vs `/en/news/page/2/`. */
function segments(lang: NewsLang): { page: string; category: string } {
  return NEWS_ROUTES[lang];
}

/** `/noticias/<slug>/` o `/en/news/<slug>/`. */
export function postUrl(lang: NewsLang, slug: string): string {
  return `${blogBase(lang)}${slug}/`;
}

/** Filtro por categoría sin JS: `/noticias/categoria/<cat>/`. */
export function categoryUrl(lang: NewsLang, category: NewsCategory | string): string {
  return `${blogBase(lang)}${segments(lang).category}/${category}/`;
}

/** Paginación: `page` empieza en 2 (la 1 es el listado base). */
export function pageUrl(
  lang: NewsLang,
  page: number,
  category?: NewsCategory | string,
): string {
  const base = category ? categoryUrl(lang, category) : blogBase(lang);
  return `${base}${segments(lang).page}/${page}/`;
}

/** Tarjeta social generada en el build: `/social/<lang>/<slug>.jpg`. */
export function socialCardPath(lang: NewsLang | string, slug: string): string {
  return `/social/${lang}/${slug}.jpg`;
}

/** Imagen Open Graph generada en el build: `/og/<lang>/<slug>.png`. */
export function ogImagePath(lang: NewsLang | string, slug: string): string {
  return `/og/${lang}/${slug}.png`;
}

/** Feed RSS del idioma. */
export function rssUrl(lang: NewsLang): string {
  return `${blogBase(lang)}rss.xml`;
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/**
 * Slug del post: el id de la colección es `<lang>/<slug>`.
 */
export function slugOf(entry: NewsEntry): string {
  const parts = entry.id.split('/');
  return parts[parts.length - 1] ?? entry.id;
}

/** En build no se publican borradores; en `astro dev` sí, para poder revisarlos. */
const includeDrafts = import.meta.env.DEV;

/**
 * Todos los posts publicados (todos los idiomas), del más reciente al más antiguo.
 *
 * Aquí se aplica la regla de los 8 idiomas: si una noticia publicada no está en
 * todos, el build se para con la lista de lo que falta. En `astro dev` sólo avisa,
 * para poder ir escribiendo las traducciones.
 */
export async function getAllPosts(): Promise<NewsEntry[]> {
  const entries = await getCollection('news', (entry) => includeDrafts || !entry.data.draft);
  checkTranslations(entries);
  return entries.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

let translationsChecked = false;

function checkTranslations(entries: NewsEntry[]): void {
  if (translationsChecked) return;
  const missing = findMissingTranslations(entries.map((entry) => entry.data));
  if (missing.length === 0) {
    translationsChecked = true;
    return;
  }
  const detail = missing.map((item) => `  - ${item.translationKey}: falta ${item.missing.join(', ')}`).join('\n');
  const message =
    `Noticias sin todos los idiomas (cada translationKey tiene que estar en ${NEWS_LANGS.join(', ')}; ` +
    `ver docs/CONTENIDO.md):\n${detail}`;
  if (includeDrafts) {
    console.warn(message);
    translationsChecked = true;
    return;
  }
  throw new Error(message);
}

/** Posts publicados de un idioma, del más reciente al más antiguo. */
export async function getPosts(lang: NewsLang): Promise<NewsEntry[]> {
  return (await getAllPosts()).filter((entry) => entry.data.lang === lang);
}

/** Un post por idioma y slug. */
export async function getPost(lang: NewsLang, slug: string): Promise<NewsEntry | undefined> {
  const posts = await getPosts(lang);
  return posts.find((post) => slugOf(post) === slug);
}

/** Las versiones del mismo post en cada idioma (`translationKey`), incluida la propia. */
export async function getTranslations(entry: NewsEntry): Promise<Partial<Record<NewsLang, NewsEntry>>> {
  const posts = await getAllPosts();
  const versions: Partial<Record<NewsLang, NewsEntry>> = {};
  for (const post of posts) {
    if (post.data.translationKey === entry.data.translationKey) versions[post.data.lang] = post;
  }
  return versions;
}

/**
 * Posts relacionados: primero los de la misma categoría; si no hay suficientes,
 * se completan con los más recientes (y la interfaz lo dice con otro título).
 */
export async function getRelated(
  entry: NewsEntry,
  limit = 3,
): Promise<{ posts: NewsEntry[]; isFallback: boolean }> {
  const posts = (await getPosts(entry.data.lang)).filter((post) => post.id !== entry.id);

  const sameCategory = posts.filter((post) => post.data.category === entry.data.category);
  if (sameCategory.length >= limit) {
    return { posts: sameCategory.slice(0, limit), isFallback: false };
  }

  const rest = posts.filter((post) => post.data.category !== entry.data.category);
  return {
    posts: [...sameCategory, ...rest].slice(0, limit),
    isFallback: true,
  };
}

/** Posts del listado, con paginación y filtro opcional por categoría. */
export async function getListing(
  lang: NewsLang,
  options: { category?: NewsCategory; page?: number } = {},
): Promise<{ posts: NewsEntry[]; totalPages: number; page: number }> {
  const all = await getPosts(lang);
  const filtered = options.category
    ? all.filter((post) => post.data.category === options.category)
    : all;
  const totalPages = Math.max(1, Math.ceil(filtered.length / POSTS_PER_PAGE));
  const page = Math.min(Math.max(1, options.page ?? 1), totalPages);
  const start = (page - 1) * POSTS_PER_PAGE;

  return { posts: filtered.slice(start, start + POSTS_PER_PAGE), totalPages, page };
}

/* ------------------------------------------------------------------ */
/* Presentación                                                        */
/* ------------------------------------------------------------------ */

const locales: Record<NewsLang, string> = {
  en: 'en-GB',
  es: 'es-ES',
  de: 'de-DE',
  fr: 'fr-FR',
  it: 'it-IT',
  pt: 'pt-PT',
  nl: 'nl-NL',
  pl: 'pl-PL',
};

/** Fecha larga para el listado y el post. */
export function formatDate(date: Date, lang: NewsLang): string {
  return new Intl.DateTimeFormat(locales[lang], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Fecha corta (mono) para las tarjetas: `01 · 10 · 2026`. */
export function formatShortDate(date: Date): string {
  return date.toISOString().slice(0, 10).split('-').reverse().join(' · ');
}

/** `YYYY-MM-DD` para el atributo `datetime`. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Nombre de la categoría en el idioma del post. */
export function categoryLabel(lang: NewsLang, category: NewsCategory): string {
  return blogT(lang).categories[category] ?? category;
}

/** Autoría legible: `equipo` y `bot` se traducen, cualquier otro valor se muestra tal cual. */
export function authorLabel(lang: NewsLang, author: string): string {
  if (author === 'equipo') return blogT(lang).byTeam;
  if (author === 'bot') return blogT(lang).byBot;
  return author;
}

/** Los posts de salud llevan aviso fijo (contrato del prompt 05). */
export function isHealthPost(entry: NewsEntry): boolean {
  return entry.data.category === 'salud';
}

/** Enlace al blog que le corresponde a cada idioma de la web. */
export function blogHrefForSiteLang(lang: string): string {
  return (NEWS_LANGS as readonly string[]).includes(lang) ? blogBase(lang as NewsLang) : blogBase('en');
}
