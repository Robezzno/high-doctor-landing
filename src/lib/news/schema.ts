import { z } from 'astro/zod';

import { evidenceTopicIds } from '../../data/evidence';

/**
 * Esquema de la colección `news`.
 *
 * Vive fuera de `src/content.config.ts` para poder probarlo con Vitest sin
 * arrancar Astro. `content.config.ts` lo completa con `image()` de Astro para
 * que `cover` sea una imagen local optimizable; en los tests basta con una
 * ruta de texto, por eso el schema de la portada es un parámetro.
 *
 * El contrato completo está documentado en `docs/CONTENIDO.md`.
 */

/** Categorías del blog. Los valores son también el slug de `/…/categoria/<cat>/`. */
export const NEWS_CATEGORIES = [
  'investigacion',
  'salud',
  'legislacion',
  'cultura',
  'fundacion',
  'eventos',
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

/**
 * Idiomas del blog: los mismos 8 de la web (`src/i18n/index.ts`). Cada noticia
 * existe en todos (mismo `translationKey`); si falta alguno el build falla
 * (`findMissingTranslations`).
 */
export const NEWS_LANGS = ['en', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl'] as const;

export type NewsLang = (typeof NEWS_LANGS)[number];

/**
 * Dónde vive el blog de cada idioma y cómo se llaman sus rutas auxiliares.
 * ES y EN conservan sus URL de siempre (`/noticias/`, `/en/news/`); los otros
 * seis cuelgan de su prefijo de idioma. No cambies una base ya publicada:
 * rompe enlaces, tarjetas sociales y el RSS. `scripts/noticias-lib.mjs`
 * (`BASE_BLOG`) repite las bases para la herramienta de publicar; un test
 * comprueba que coinciden.
 */
export const NEWS_ROUTES: Record<NewsLang, { base: string; page: string; category: string }> = {
  en: { base: '/en/news/', page: 'page', category: 'category' },
  es: { base: '/noticias/', page: 'pagina', category: 'categoria' },
  de: { base: '/de/nachrichten/', page: 'seite', category: 'kategorie' },
  fr: { base: '/fr/actualites/', page: 'page', category: 'categorie' },
  it: { base: '/it/notizie/', page: 'pagina', category: 'categoria' },
  pt: { base: '/pt/noticias/', page: 'pagina', category: 'categoria' },
  nl: { base: '/nl/nieuws/', page: 'pagina', category: 'categorie' },
  pl: { base: '/pl/aktualnosci/', page: 'strona', category: 'kategoria' },
};



/** Estado de publicación en Instagram (lo consume el prompt 08). */
export const INSTAGRAM_STATUSES = ['off', 'pending', 'published'] as const;

export type InstagramStatus = (typeof INSTAGRAM_STATUSES)[number];

/**
 * Ángulo de la noticia: qué tipo de pieza es. Con `tema` sirve para no repetir
 * siempre lo mismo (lo comprueba `npm run noticias -- comprobar`).
 */
export const NEWS_ANGLES = [
  'ensayo-clinico',
  'ciencia-basica',
  'datos-reales',
  'revision',
  'regulacion',
  'guia',
  'fundacion',
] as const;

export type NewsAngle = (typeof NEWS_ANGLES)[number];

/** Límites de longitud del contrato. */
export const TITLE_MAX = 90;
export const SUMMARY_MAX = 200;
export const INSTAGRAM_HOOK_MAX = 80;
export const FIGURE_VALUE_MAX = 12;
export const FIGURE_LABEL_MAX = 70;
export const FIGURE_ROW_MAX = 64;

/**
 * Gráfico de la noticia: el dato clave en grande y hasta tres datos de apoyo
 * (con barra si llevan porcentaje). Lo pinta `scripts/social-card.ts` en la
 * tarjeta, que es la portada del post, del listado y de la imagen social.
 */
export const figureSchema = z.object({
  cifra: z.string().min(1).max(FIGURE_VALUE_MAX),
  etiqueta: z.string().min(1).max(FIGURE_LABEL_MAX),
  datos: z
    .array(
      z.object({
        texto: z.string().min(1).max(FIGURE_ROW_MAX),
        porcentaje: z.number().min(0).max(100).optional(),
      }),
    )
    .min(1)
    .max(3),
});

export type NewsFigure = z.infer<typeof figureSchema>;

/** El bot no publica nada sin enlace a la fuente original. */
const botNeedsSource = (post: { author: string; source?: unknown }, ctx: z.RefinementCtx) => {
  if (post.author === 'bot' && !post.source) {
    ctx.addIssue({
      code: 'custom',
      path: ['source'],
      message: 'author "bot" exige "source" con name y url (contrato de contenido, ver docs/CONTENIDO.md)',
    });
  }
};

/**
 * Construye el esquema de la colección.
 * @param coverSchema Schema de la portada. Por defecto una ruta de texto.
 */
export function createNewsSchema<Cover extends z.ZodType = z.ZodString>(
  coverSchema?: Cover,
) {
  const cover = coverSchema ?? (z.string() as unknown as Cover);

  return z
    .object({
      title: z.string().min(1).max(TITLE_MAX),
      summary: z.string().min(1).max(SUMMARY_MAX),
      date: z.coerce.date(),
      lang: z.enum(NEWS_LANGS),
      translationKey: z.string().min(1),
      category: z.enum(NEWS_CATEGORIES),
      /** Tema en una o dos palabras (`sueno`, `dolor-cronico`): variedad de temas. */
      tema: z
        .string()
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'tema: minúsculas, sin acentos y con guiones')
        .optional(),
      angulo: z.enum(NEWS_ANGLES).optional(),
      /** Qué aporta de nuevo si se repite un tema reciente. */
      perspectiva: z.string().min(1).optional(),
      tags: z.array(z.string().min(1)).default([]),
      cover: cover.optional(),
      coverAlt: z.string().min(1).optional(),
      /** Autoría y licencia de la foto de portada (obligatorio mostrarlo en CC BY). */
      coverCredit: z
        .object({
          autor: z.string().min(1),
          licencia: z.string().min(1),
          url: z.url(),
        })
        .optional(),
      source: z
        .object({
          name: z.string().min(1),
          url: z.url(),
        })
        .optional(),
      author: z.string().min(1),
      draft: z.boolean().default(false),
      instagram: z.enum(INSTAGRAM_STATUSES).default('pending'),
      instagramId: z.string().min(1).optional(),
      instagramHook: z.string().min(1).max(INSTAGRAM_HOOK_MAX).optional(),
      grafico: figureSchema.optional(),
      /** Temas de evidencia que trata la noticia: enlaza con su ficha y la ficha con la noticia. */
      evidencia: z.array(z.enum(evidenceTopicIds)).optional(),
    })
    .superRefine(botNeedsSource);
}

/** Esquema por defecto (portada como ruta de texto). Lo usan los tests. */
export const newsSchema = createNewsSchema();

export type NewsData = z.infer<typeof newsSchema>;

/**
 * Comprueba que cada `translationKey` está en los 8 idiomas. Devuelve lo que
 * falta (`[]` si está todo). Lo usa el build para que ninguna noticia salga
 * sólo en algunos idiomas: el visitante la lee siempre en el suyo.
 */
export function findMissingTranslations(
  posts: { lang: NewsLang; translationKey: string }[],
): { translationKey: string; missing: NewsLang[] }[] {
  const byKey = new Map<string, Set<NewsLang>>();
  for (const post of posts) {
    const langs = byKey.get(post.translationKey) ?? new Set<NewsLang>();
    langs.add(post.lang);
    byKey.set(post.translationKey, langs);
  }
  return [...byKey.entries()]
    .map(([translationKey, langs]) => ({
      translationKey,
      missing: NEWS_LANGS.filter((lang) => !langs.has(lang)),
    }))
    .filter((item) => item.missing.length > 0)
    .sort((a, b) => a.translationKey.localeCompare(b.translationKey));
}
