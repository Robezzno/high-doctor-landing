/**
 * Reglas de la metodología de noticias (docs/METODOLOGIA-NOTICIAS.md) en código.
 *
 * Funciones puras: reciben el texto de los ficheros y devuelven problemas. No
 * tocan disco ni red; eso lo hace `scripts/noticias.mjs`. Se prueban en
 * `scripts/noticias.test.ts`.
 */
import { parse as parseYaml } from 'yaml';

export const CATEGORIAS = ['investigacion', 'salud', 'legislacion', 'cultura', 'fundacion', 'eventos'];

/** Ángulos: qué tipo de pieza es. Sirve para no publicar siempre lo mismo. */
export const ANGULOS = {
  'ensayo-clinico': 'Ensayo clínico en personas (con grupo de comparación)',
  'ciencia-basica': 'Laboratorio, animales o mecanismo (todavía no en personas)',
  'datos-reales': 'Registro u observación de pacientes reales (sin placebo)',
  revision: 'Revisión, metaanálisis o informe de un organismo oficial',
  regulacion: 'Decisión de un regulador o cambio legal',
  guia: 'Explicador: cómo leer o entender algo',
  fundacion: 'Novedad de la propia fundación',
};

export const EVIDENCIA = ['pain', 'nausea', 'ms', 'epilepsy', 'sleep', 'anxiety', 'cancer', 'psychosis', 'driving', 'pregnancy'];

/** Ángulos que cuentan un estudio o informe: llevan la estructura fija completa. */
export const ANGULOS_DE_ESTUDIO = ['ensayo-clinico', 'ciencia-basica', 'datos-reales', 'revision'];

/**
 * Idiomas de la web: TODA noticia publicada existe en los 8 (mismo
 * `translationKey`). Tiene que coincidir con `NEWS_LANGS` de
 * `src/lib/news/schema.ts` (lo comprueba un test).
 */
export const IDIOMAS = ['en', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl'];

/** Dónde se publica el blog de cada idioma (igual que `NEWS_ROUTES` en `src/lib/news/schema.ts`). */
export const BASE_BLOG = {
  en: '/en/news/',
  es: '/noticias/',
  de: '/de/nachrichten/',
  fr: '/fr/actualites/',
  it: '/it/notizie/',
  pt: '/pt/noticias/',
  nl: '/nl/nieuws/',
  pl: '/pl/aktualnosci/',
};

/** URL pública de una noticia: `/de/nachrichten/<slug>/`… */
export const rutaNoticia = (lang, slug) => `${BASE_BLOG[lang]}${slug}/`;

/** Apartados fijos de una noticia sobre un estudio, por idioma. */
export const APARTADOS = {
  es: ['Qué se hizo', 'Qué descubrió', 'Cómo leerlo', 'Por qué nos parece relevante'],
  en: ['What was done', 'What it found', 'How to read it', 'Why it matters to us'],
  de: ['Was gemacht wurde', 'Was herauskam', 'Wie man es einordnet', 'Warum es uns wichtig ist'],
  fr: ['Ce qui a été fait', 'Ce qui a été trouvé', 'Comment le lire', 'Pourquoi cela nous importe'],
  it: ['Cosa è stato fatto', 'Cosa ha trovato', 'Come leggerlo', 'Perché ci interessa'],
  pt: ['O que foi feito', 'O que se encontrou', 'Como interpretar', 'Porque nos importa'],
  nl: ['Wat er is gedaan', 'Wat het opleverde', 'Hoe lees je dit', 'Waarom het ons raakt'],
  pl: ['Co zrobiono', 'Co wykazano', 'Jak to czytać', 'Dlaczego to dla nas ważne'],
};

/** Frase final de cautela («…no es consejo médico») en cualquiera de los 8 idiomas. */
const CAUTELA = /consejo m[ée]dico|medical advice|medizinische[nr]? (Rat|Beratung)|ärztliche[nr]? (Rat|Beratung)|conseil médical|avis médical|consiglio medico|parere medico|aconselhamento médico|conselho médico|medisch advies|porad\p{L}* (lekarsk|medyczn)\p{L}*/iu;

/** Cuántas noticias atrás se mira para no repetir tema. */
export const VENTANA_TEMA = 6;
/** Cuántas noticias atrás se mira para el reparto de categorías. */
export const VENTANA_CATEGORIA = 10;
/** Máximo de noticias de una misma categoría dentro de esa ventana (contando la nueva). */
export const MAX_MISMA_CATEGORIA = 6;

/** Licencias admitidas para la foto de portada. */
export const LICENCIA_OK = /^(CC0( 1\.0)?|CC BY(-SA)? [1-4]\.\d( [a-z]{2,})?|Public domain|Dominio público)$/i;

/** Campos de texto que SIEMPRE van entre comillas en el frontmatter. */
const CAMPOS_CON_COMILLAS = [
  'title', 'summary', 'instagramHook', 'coverAlt', 'cover', 'name', 'url', 'autor',
  'licencia', 'cifra', 'etiqueta', 'texto', 'instagram', 'perspectiva',
];

/** Promesas y consejos médicos: prohibidos en cualquier noticia. */
const FRASES_PROHIBIDAS = [
  [/\bmilagr/i, 'habla de milagros'],
  [/\b(cura|curan|curar[áa]?) (el|la|los|las)\b/i, 'promete una cura'],
  [/\bgarantiza(n|do)?\b/i, 'garantiza un resultado'],
  [/\b100 ?% (eficaz|seguro|natural)/i, 'promesa absoluta'],
  [/\b(deber[ií]as?|debes|tienes que) (tomar|probar|usar|dejar)/i, 'da una orden de salud al lector'],
  [/\b(te )?recomendamos (tomar|probar|usar|comprar)/i, 'recomienda consumir o comprar'],
  [/\bdosis recomendada/i, 'recomienda una dosis'],
  [/\bsin efectos secundarios\b/i, 'promete ausencia de efectos secundarios'],
  [/\bmiracle/i, 'habla de milagros'],
  [/\b(cures?|will cure)\b/i, 'promete una cura'],
  [/\bguarantee[sd]?\b/i, 'garantiza un resultado'],
  [/\byou should (take|try|use|stop)/i, 'da una orden de salud al lector'],
  [/\bwe recommend (taking|trying|using|buying)/i, 'recomienda consumir o comprar'],
  [/\brecommended dose/i, 'recomienda una dosis'],
  [/\b(no|without) side effects\b/i, 'promete ausencia de efectos secundarios'],
];

/** Titulares «en negativo»: esta web no los publica (línea editorial). */
const TITULAR_NEGATIVO = [
  /\bno (mejora|funciona|sirve|reduce|alivia|ayuda)/i, /\b(riesgo|peligro|da[ñn]o|t[óo]xic|ineficaz|fracas|empeora|adicci|psicosis|alerta)/i,
  /\b(does not|doesn'?t|fails? to) (improve|work|help|reduce)/i, /\b(risk|danger|harm|toxic|ineffective|worsen|addict|psychosis|warning)/i,
];

/** Publicidad y afiliados: esta web no lleva. */
const URL_PUBLICITARIA = /(amzn\.to|[?&](tag|ref|aff|affid|aff_id|utm_[a-z]+|partner|awc)=|\/ref=|awin1\.com|tradedoubler|shareasale)/i;

/** Palabras sueltas en inglés que no deben aparecer en una noticia de otro idioma. */
const INGLES_POR_IDIOMA = {
  es: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  de: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  fr: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  it: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  pt: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  nl: ['cultivate', 'showed', 'pilot', 'program', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
  pl: ['cultivate', 'showed', 'pilot', 'committee', 'plenary', 'approve', 'approved', 'approves', 'government', 'declared', 'declare'],
};

/** Dominios de prensa vetados como fuente primaria (fuente oficial obligatoria, METODOLOGIA §3). */
const DOMINIOS_PRENSA = [
  'koreajoongangdaily.com', 'koreatimes.co.kr', 'koreaherald.com',
  'nytimes.com', 'washingtonpost.com', 'theguardian.com', 'bbc.com', 'bbc.co.uk',
  'cnn.com', 'reuters.com', 'apnews.com', 'afp.com',
  'elpais.com', 'elmundo.es', 'abc.es', 'lavanguardia.com', 'elespanol.com',
  'lemonde.fr', 'lefigaro.fr', 'liberation.fr',
  'sueddeutsche.de', 'faz.net', 'welt.de', 'derstandard.at',
  'corriere.it', 'repubblica.it', 'lastampa.it',
  'folha.uol.com.br', 'estadao.com.br', 'oglobo.globo.com',
  'nrc.nl', 'volkskrant.nl', 'telegraaf.nl',
  'gazeta.pl', 'wyborcza.pl', 'rp.pl', 'onet.pl',
];

/** Patrón de dominios que huelen a prensa (contienen news, times, herald, daily…). */
const HUELE_A_PRENSA = /(news|times|herald|daily|post|tribune|gazette|reuters|apnews|afp\.com|cnn|bbc|elpais|elmundo|lemonde|lefigaro|sueddeutsche|faz\.net|welt|corriere|repubblica|estadao|oglobo|volkskrant|telegraaf|gazeta|wyborcza|onet)\./i;

/** Días de la semana por idioma, para detectar que la fecha no cuadra con el día citado. */
const DIA_SEMANA = {
  es: { lunes: 1, martes: 2, miércoles: 3, miercoles: 3, jueves: 4, viernes: 5, sábado: 6, sabado: 6, domingo: 0 },
  en: { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 0 },
  de: { montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonntag: 0 },
  fr: { lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6, dimanche: 0 },
  it: { lunedì: 1, lunedi: 1, martedì: 2, martedi: 2, mercoledì: 3, mercoledi: 3, giovedì: 4, giovedi: 4, venerdì: 5, venerdi: 5, sabato: 6, domenica: 0 },
  pt: { segunda: 1, terça: 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, sábado: 6, sabado: 6, domingo: 0 },
  nl: { maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6, zondag: 0 },
  pl: { poniedziałek: 1, poniedzialek: 1, wtorek: 2, środa: 3, sreda: 3, czwartek: 4, piątek: 5, piatek: 5, sobota: 6, niedziela: 0 },
};

/**
 * Separa frontmatter y cuerpo. Devuelve `{ crudo, datos, cuerpo, error }`.
 */
export function leerNoticia(texto) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(texto);
  if (!m) return { error: 'no empieza por un bloque de frontmatter entre líneas `---`' };
  try {
    const datos = parseYaml(m[1]);
    if (!datos || typeof datos !== 'object') return { error: 'el frontmatter está vacío' };
    return { crudo: m[1], datos, cuerpo: m[2] };
  } catch (e) {
    return { error: `YAML inválido: ${String(e.message).split('\n')[0]}` };
  }
}

/** Palabras sueltas en inglés dentro del título, sumario o cuerpo de una noticia de otro idioma. */
export function palabrasForaneas(texto, lang) {
  const lista = INGLES_POR_IDIOMA[lang];
  if (!lista) return [];
  const encontrado = [];
  for (const palabra of lista) {
    const re = new RegExp(`\\b${palabra}\\b`, 'i');
    if (re.test(String(texto ?? ''))) encontrado.push(palabra);
  }
  return encontrado;
}

/** Devuelve el dominio de una URL si es de prensa (vetado) o si huele a prensa. */
export function fuenteEsPrensa(url) {
  let dominio;
  try { dominio = new URL(String(url ?? '')).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
  if (DOMINIOS_PRENSA.includes(dominio)) return dominio;
  if (HUELE_A_PRENSA.test(dominio)) return dominio;
  return null;
}

/** Detecta si el sumario afirma una aprobación que el cuerpo solo sitúa en comisión (sin pleno). */
export function entradillaExcedeCuerpo(sumario, cuerpo, categoria) {
  if (categoria !== 'legislacion') return null;
  const s = String(sumario ?? '').toLowerCase();
  const c = String(cuerpo ?? '').toLowerCase();
  const afirmaAprobacion = /aprueba(n)?|aprobó|aprueban|aprobada|aprobado|approve[ds]?|approves|passes|passed|vota(n)?|votó|votan|approv[a]?|approvano|aprov[a]?|aprovam|keurt|keurde|zatwierdza|zatwierdził/.test(s);
  const mencionaComision = /comisi[oó]n|commission|comitato|comiss[a]o|commissie|komisja|ausschuss|komitee/.test(c);
  const mencionaPleno = /pleno|plenary|pl[ée]ni[ée]re|plenario|plenaire|plenar|plenarne|plenario/.test(c);
  if (afirmaAprobacion && mencionaComision && !mencionaPleno) {
    return 'el sumario dice que aprobó pero el cuerpo solo menciona una comisión (sin pleno): ajusta el sumario al cuerpo';
  }
  return null;
}

/** Detecta si el texto cita un día de la semana que no cuadra con la fecha de la noticia. */
export function diaSemanaIncoherente(fecha, texto, lang) {
  const dias = DIA_SEMANA[lang];
  if (!dias) return null;
  const diaReal = new Date(String(fecha ?? '')).getUTCDay();
  const t = String(texto ?? '').toLowerCase();
  for (const [nombre, numero] of Object.entries(dias)) {
    if (new RegExp(`\\b${nombre}\\b`, 'i').test(t) && numero !== diaReal) {
      const diaCorrecto = Object.entries(dias).find(([, n]) => n === diaReal)?.[0] ?? '';
      return `el texto cita "${nombre}" pero la fecha ${fecha} es un ${diaCorrecto}`;
    }
  }
  return null;
}

/** Líneas del frontmatter cuyo valor de texto no va entre comillas. */
export function camposSinComillas(crudo) {
  const malos = [];
  for (const linea of crudo.split(/\r?\n/)) {
    const m = /^\s*(?:-\s+)?([A-Za-z]+):\s*(.+?)\s*$/.exec(linea);
    if (!m) continue;
    const [, campo, valor] = m;
    if (!CAMPOS_CON_COMILLAS.includes(campo)) continue;
    const ok = (valor.startsWith("'") && valor.endsWith("'")) || (valor.startsWith('"') && valor.endsWith('"'));
    if (!ok) malos.push(campo);
  }
  return malos;
}

const palabras = (t) => t.trim().split(/\s+/).filter(Boolean).length;

const sinAcentos = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palabras con significado de un titular (para detectar duplicados). */
function clave(titulo) {
  return new Set(sinAcentos(titulo).split(/[^a-z0-9]+/).filter((p) => p.length > 3));
}

/** Parecido entre dos titulares, de 0 a 1 (Jaccard). */
export function parecido(a, b) {
  const A = clave(a);
  const B = clave(b);
  if (!A.size || !B.size) return 0;
  let comunes = 0;
  for (const p of A) if (B.has(p)) comunes += 1;
  return comunes / (A.size + B.size - comunes);
}

const normalizaUrl = (u) => String(u || '').toLowerCase().replace(/^https?:\/\/(www\.|dx\.)?/, '').replace(/[/#?]+$/, '');

const fechaIso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/**
 * Comprueba UNA noticia aislada (sin mirar las demás).
 * @param n `{ lang, slug, crudo, datos, cuerpo }`
 * @param o `{ nueva, hoy }` — `nueva` activa las reglas estrictas; `hoy` es AAAA-MM-DD.
 * @returns `{ errores: string[], avisos: string[] }`
 */
export function comprobarNoticia(n, o = {}) {
  const errores = [];
  const avisos = [];
  const d = n.datos;
  const estricto = (msg) => (o.nueva ? errores : avisos).push(msg);
  const texto = (v) => typeof v === 'string' && v.trim().length > 0;

  // --- Frontmatter: contrato (lo mismo que exige el build) ---
  for (const campo of ['title', 'summary', 'translationKey', 'author']) {
    if (!texto(d[campo])) errores.push(`falta \`${campo}\``);
  }
  if (texto(d.title) && d.title.length > 90) errores.push(`\`title\` tiene ${d.title.length} caracteres (máximo 90)`);
  if (texto(d.summary) && d.summary.length > 200) errores.push(`\`summary\` tiene ${d.summary.length} caracteres (máximo 200)`);
  if (texto(d.instagramHook) && d.instagramHook.length > 80) errores.push(`\`instagramHook\` tiene ${d.instagramHook.length} caracteres (máximo 80)`);
  if (d.lang !== n.lang) errores.push(`\`lang: ${d.lang}\` no coincide con la carpeta \`${n.lang}/\``);
  if (!CATEGORIAS.includes(d.category)) errores.push(`\`category: ${d.category}\` no existe (valen: ${CATEGORIAS.join(', ')})`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n.slug)) errores.push(`el nombre del fichero \`${n.slug}\` debe ir en minúsculas, sin acentos y con guiones`);
  if (texto(d.translationKey) && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.translationKey)) errores.push('`translationKey` debe ir en minúsculas, sin acentos y con guiones');
  const fecha = fechaIso(d.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) errores.push('`date` debe ser AAAA-MM-DD');
  else if (o.hoy && fecha > o.hoy) errores.push(`\`date: ${fecha}\` está en el futuro (hoy es ${o.hoy})`);
  else if (o.nueva && o.hoy && (Date.parse(o.hoy) - Date.parse(fecha)) / 864e5 > 2) errores.push(`\`date: ${fecha}\` es antigua para una noticia nueva: pon la fecha de hoy (${o.hoy})`);
  if (d.instagram !== undefined && !['off', 'pending', 'published'].includes(d.instagram)) errores.push("`instagram` sólo admite 'off', 'pending' o 'published' (entre comillas)");

  const sinComillas = camposSinComillas(n.crudo);
  if (sinComillas.length) estricto(`valores sin comillas en: ${[...new Set(sinComillas)].join(', ')}. Todo texto del frontmatter va entre comillas simples`);

  if (d.draft === true) return { errores, avisos }; // un borrador no se publica: basta con que no rompa el build

  // --- Fuente ---
  if (!d.source || !texto(d.source.name) || !texto(d.source.url)) estricto('falta `source` con `name` y `url` (toda noticia enlaza su fuente primaria)');
  else if (!/^https:\/\//.test(d.source.url)) errores.push('`source.url` debe empezar por https://');

  // --- Imagen ---
  if (!texto(d.cover)) estricto('falta `cover`: toda noticia lleva foto (npm run noticias -- foto)');
  else {
    if (d.cover !== `../../../assets/news/${d.translationKey}.jpg`) errores.push(`\`cover\` debe ser exactamente '../../../assets/news/${d.translationKey}.jpg'`);
    if (!texto(d.coverAlt)) errores.push('falta `coverAlt` (describe lo que se ve en la foto)');
    const c = d.coverCredit;
    if (!c || !texto(c.autor) || !texto(c.licencia) || !texto(c.url)) errores.push('falta `coverCredit` con `autor`, `licencia` y `url`');
    else {
      if (!LICENCIA_OK.test(c.licencia.trim())) errores.push(`licencia de la foto no admitida: «${c.licencia}» (valen CC0, Public domain, CC BY y CC BY-SA)`);
      if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(c.url)) errores.push('`coverCredit.url` debe ser la página de la foto en Wikimedia Commons (https://commons.wikimedia.org/wiki/File:…)');
    }
  }

  // --- Gráfico ---
  const g = d.grafico;
  if (!g) estricto('falta `grafico` (cifra clave, etiqueta y 1–3 datos)');
  else {
    if (!texto(g.cifra) || g.cifra.length > 12) errores.push('`grafico.cifra` es obligatoria y de 12 caracteres como mucho');
    if (!texto(g.etiqueta) || g.etiqueta.length > 70) errores.push('`grafico.etiqueta` es obligatoria y de 70 caracteres como mucho');
    if (!Array.isArray(g.datos) || g.datos.length < 1 || g.datos.length > 3) errores.push('`grafico.datos` lleva de 1 a 3 filas');
    else for (const f of g.datos) if (!texto(f.texto) || f.texto.length > 64) errores.push(`fila de \`grafico.datos\` vacía o de más de 64 caracteres: «${f.texto}»`);
  }
  for (const e of d.evidencia ?? []) if (!EVIDENCIA.includes(e)) errores.push(`\`evidencia: ${e}\` no existe (valen: ${EVIDENCIA.join(', ')})`);

  // --- Variedad: tema y ángulo declarados ---
  if (!texto(d.tema) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.tema)) estricto('falta `tema` (una o dos palabras en minúsculas con guiones, p. ej. `sueno`)');
  if (!Object.keys(ANGULOS).includes(d.angulo)) estricto(`falta \`angulo\` o no existe (valen: ${Object.keys(ANGULOS).join(', ')})`);

  // --- Cuerpo ---
  const cuerpo = n.cuerpo;
  const total = palabras(cuerpo);
  if (/^# /m.test(cuerpo)) errores.push('el cuerpo no lleva título de primer nivel (`# `): el título sale del frontmatter');
  if (total < 250) estricto(`el cuerpo tiene ${total} palabras (mínimo 250)`);
  if (total > 750) estricto(`el cuerpo tiene ${total} palabras (máximo 750)`);
  if ((cuerpo.match(/^## /gm) ?? []).length < 3) estricto('el cuerpo necesita al menos 3 apartados `## ` (ver estructura fija)');
  if (ANGULOS_DE_ESTUDIO.includes(d.angulo)) {
    const fijos = APARTADOS[n.lang] ?? [];
    const puestos = [...cuerpo.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);
    const enOrden = fijos.every((t) => puestos.includes(t)) && fijos.map((t) => puestos.indexOf(t)).every((p, i, l) => i === 0 || p > l[i - 1]);
    if (!enOrden) estricto(`faltan los apartados fijos, con este texto exacto y en este orden: ${fijos.map((t) => `«## ${t}»`).join(', ')}`);
    if (!/^> \S/m.test(cuerpo)) estricto(`falta la frase destacada (una línea que empieza por \`> \`) dentro de «${fijos[2] ?? 'Cómo leerlo'}»`);
  }
  if (d.category === 'salud' || d.category === 'investigacion') {
    if (!CAUTELA.test(cuerpo)) estricto('falta la frase final de cautela («…no es consejo médico» / «…not medical advice», traducida en cada idioma)');
  }
  const enlaces = [...cuerpo.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]);
  if (d.source && texto(d.source.url) && !enlaces.some((u) => normalizaUrl(u) === normalizaUrl(d.source.url))) {
    estricto('el cuerpo no enlaza la fuente: la última línea debe llevar un enlace a la misma URL que `source.url`');
  }
  if (/^(##\s*)?(Qué ha pasado|What happened)/im.test(cuerpo) && /^## (Contexto|Context)\s*$/im.test(cuerpo)) {
    avisos.push('usa la plantilla antigua del bot (Qué ha pasado / Contexto): la estructura fija es otra');
  }

  // --- Inglés suelto en noticias de otro idioma ---
  const idioma = n.lang;
  if (idioma !== 'en') {
    const todo = `${d.title}\n${d.summary ?? ''}\n${cuerpo}`;
    const foraneas = palabrasForaneas(todo, idioma);
    if (foraneas.length) estricto(`palabras en inglés sueltas en ${idioma}: ${foraneas.join(', ')}`);
  }

  // --- Fuente de prensa en vez de oficial ---
  if (d.source && texto(d.source.url)) {
    const prensa = fuenteEsPrensa(d.source.url);
    if (prensa) estricto(`source.url es un dominio de prensa (${prensa}): toda noticia enlaza su fuente primaria oficial, no un periódico`);
  }

  // --- Sumario que afirma más que el cuerpo (trámite legislativo) ---
  const exceso = entradillaExcedeCuerpo(d.summary, cuerpo, d.category);
  if (exceso) estricto(exceso);

  // --- Día de la semana incoherente con la fecha ---
  const inco = diaSemanaIncoherente(fecha, `${d.title}\n${d.summary ?? ''}\n${cuerpo}`, idioma);
  if (inco) estricto(inco);

  // --- Cautelas sanitarias ---
  const todo = `${d.title}\n${d.summary}\n${d.instagramHook ?? ''}\n${cuerpo}`;
  for (const [re, porque] of FRASES_PROHIBIDAS) {
    const m = re.exec(todo);
    if (m) estricto(`frase prohibida («${m[0]}»): ${porque}`);
  }

  // --- A favor del proyecto: en positivo y sin publicidad ---
  const cabecera = `${d.title}\n${d.instagramHook ?? ''}`;
  for (const re of TITULAR_NEGATIVO) {
    const m = re.exec(cabecera);
    if (m) {
      estricto(`titular «en negativo» («${m[0]}»): esta web sólo publica avances y descubrimientos prometedores`);
      break;
    }
  }
  for (const u of [...enlaces, d.source?.url ?? '']) {
    if (URL_PUBLICITARIA.test(u)) errores.push(`enlace con marca de afiliado o de seguimiento (${u}): esta web no lleva publicidad ni afiliados`);
  }

  return { errores, avisos };
}

/**
 * Comprobaciones que necesitan ver todas las noticias: los 8 idiomas,
 * duplicados y variedad.
 * @param todas  noticias leídas `{ lang, slug, datos, nueva }`
 * @returns `Map<clave lang/slug, string[]>` de errores
 */
export function comprobarConjunto(todas) {
  const errores = new Map();
  const add = (n, msg) => {
    const k = `${n.lang}/${n.slug}`;
    errores.set(k, [...(errores.get(k) ?? []), msg]);
  };
  const publicadas = todas.filter((n) => n.datos.draft !== true);

  // Los 8 idiomas: misma noticia (translationKey) en cada carpeta, con los mismos datos.
  const porClave = new Map();
  for (const n of publicadas) porClave.set(n.datos.translationKey, [...(porClave.get(n.datos.translationKey) ?? []), n]);
  for (const versiones of porClave.values()) {
    for (const lang of IDIOMAS) {
      const gemelas = versiones.filter((x) => x.lang === lang);
      for (const n of gemelas.slice(1)) add(n, `\`translationKey: ${n.datos.translationKey}\` está repetido en \`${lang}/\``);
    }
    // Referencia: la versión española (si falta, la inglesa o la primera).
    const ref = versiones.find((x) => x.lang === 'es') ?? versiones.find((x) => x.lang === 'en') ?? versiones[0];
    const faltan = IDIOMAS.filter((lang) => !versiones.some((x) => x.lang === lang));
    if (faltan.length) {
      add(ref, `faltan las versiones en ${faltan.map((l) => `\`${l}/\``).join(', ')} con el mismo \`translationKey\`: toda noticia se publica en los ${IDIOMAS.length} idiomas de la web`);
    }
    for (const n of versiones) {
      if (n === ref) continue;
      for (const campo of ['date', 'category', 'cover', 'tema', 'angulo']) {
        const a = campo === 'date' ? fechaIso(n.datos.date) : n.datos[campo];
        const b = campo === 'date' ? fechaIso(ref.datos.date) : ref.datos[campo];
        if (a !== b) add(n, `\`${campo}\` no coincide con la versión en \`${ref.lang}/\` (${a} ≠ ${b})`);
      }
      if (normalizaUrl(n.datos.source?.url) !== normalizaUrl(ref.datos.source?.url)) add(n, `\`source.url\` no coincide con la versión en \`${ref.lang}/\``);
      if (n.nueva && n.lang === 'en' && ref.lang === 'es' && n.slug === ref.slug) add(n, 'el nombre del fichero en inglés es igual que el español: tradúcelo (palabras en inglés)');
    }
  }

  // Duplicados y variedad: se miran en español, que es la versión de referencia
  const es = publicadas.filter((n) => n.lang === 'es').sort((a, b) => fechaIso(b.datos.date).localeCompare(fechaIso(a.datos.date)));
  for (const n of es.filter((x) => x.nueva)) {
    const anteriores = es.filter((x) => x !== n && !x.nueva);
    for (const x of anteriores) {
      if (n.datos.source?.url && normalizaUrl(x.datos.source?.url) === normalizaUrl(n.datos.source.url)) add(n, `duplicada: la misma fuente ya se publicó en «${x.slug}»`);
      else if (parecido(n.datos.title, x.datos.title) >= 0.6) add(n, `duplicada: el titular es casi igual que «${x.slug}»`);
    }
    const mismoTema = anteriores.slice(0, VENTANA_TEMA).filter((x) => x.datos.tema && x.datos.tema === n.datos.tema);
    if (mismoTema.length) {
      const otroAngulo = mismoTema.every((x) => x.datos.angulo !== n.datos.angulo);
      const declarada = typeof n.datos.perspectiva === 'string' && n.datos.perspectiva.trim().length >= 30;
      if (!otroAngulo || !declarada) {
        add(n, `tema repetido: \`${n.datos.tema}\` ya salió en las últimas ${VENTANA_TEMA} noticias («${mismoTema[0].slug}»). Elige otro tema, o cambia de \`angulo\` y explica en \`perspectiva\` (30 caracteres o más) qué aporta de nuevo`);
      }
    }
    const [u1, u2] = anteriores;
    if (u1 && u2 && u1.datos.angulo && u1.datos.angulo === u2.datos.angulo && n.datos.angulo === u1.datos.angulo) {
      add(n, `ángulo repetido: las dos últimas noticias ya son \`${u1.datos.angulo}\`. Toca otro tipo de pieza`);
    }
    const ventana = anteriores.slice(0, VENTANA_CATEGORIA - 1);
    const mismas = ventana.filter((x) => x.datos.category === n.datos.category).length + 1;
    if (ventana.length >= VENTANA_CATEGORIA - 1 && mismas > MAX_MISMA_CATEGORIA) {
      add(n, `demasiadas noticias de \`${n.datos.category}\`: serían ${mismas} de las últimas ${VENTANA_CATEGORIA} (máximo ${MAX_MISMA_CATEGORIA}). Elige otra categoría`);
    }
  }
  return errores;
}

/**
 * Qué toca publicar: resumen de las últimas noticias en español.
 * @returns `{ ultimas, porCategoria, porAngulo, temasVetados, anguloVetado, categoriasVetadas, anguloSugerido }`
 */
export function queToca(todas) {
  const es = todas
    .filter((n) => n.lang === 'es' && n.datos.draft !== true)
    .sort((a, b) => fechaIso(b.datos.date).localeCompare(fechaIso(a.datos.date)));
  const ultimas = es.slice(0, VENTANA_CATEGORIA);
  const cuenta = (campo, lista) => {
    const r = {};
    for (const n of lista) r[n.datos[campo] ?? '—'] = (r[n.datos[campo] ?? '—'] ?? 0) + 1;
    return r;
  };
  const porCategoria = cuenta('category', ultimas);
  const porAngulo = cuenta('angulo', ultimas);
  const temasVetados = [...new Set(es.slice(0, VENTANA_TEMA).map((n) => n.datos.tema).filter(Boolean))];
  const anguloVetado = es[0] && es[1] && es[0].datos.angulo === es[1].datos.angulo ? es[0].datos.angulo : null;
  const previas = es.slice(0, VENTANA_CATEGORIA - 1);
  const categoriasVetadas = previas.length >= VENTANA_CATEGORIA - 1
    ? CATEGORIAS.filter((c) => previas.filter((n) => n.datos.category === c).length + 1 > MAX_MISMA_CATEGORIA)
    : [];
  const anguloSugerido = Object.keys(ANGULOS)
    .filter((a) => a !== anguloVetado && a !== 'fundacion')
    .sort((a, b) => (porAngulo[a] ?? 0) - (porAngulo[b] ?? 0))[0];
  return { ultimas, porCategoria, porAngulo, temasVetados, anguloVetado, categoriasVetadas, anguloSugerido };
}

/**
 * Título `File:…` de Wikimedia Commons a partir de lo que escriba quien llama:
 * el título tal cual, la URL de la página de la foto (también la de Wikipedia
 * con `#/media/File:…`) o la URL directa del fichero en upload.wikimedia.org.
 */
export function tituloCommons(entrada) {
  let t = String(entrada ?? '').trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      const media = /\/media\/(.+)$/.exec(u.hash);
      const subida = /^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(u.pathname);
      if (media) t = media[1];
      else if (u.searchParams.get('title')) t = u.searchParams.get('title');
      else if (u.hostname === 'upload.wikimedia.org' && subida) t = subida[1];
      else t = u.pathname.replace(/^\/wiki\//, '');
    } catch {
      /* no era una URL válida: se trata como título */
    }
    try {
      t = decodeURIComponent(t);
    } catch {
      /* ya venía sin codificar */
    }
  }
  t = t.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(File|Image|Archivo|Fichero|Imagen)\s*:\s*/i, '');
  return t ? `File:${t}` : '';
}

/**
 * Título reducido para comparar sin que importen las comillas (rectas o
 * tipográficas), los guiones largos, las mayúsculas ni los espacios.
 */
export function plegarTitulo(titulo) {
  return String(titulo ?? '')
    .replace(/_/g, ' ')
    .replace(/["'`´‘’‚‛“”„‟«»‹›′″]/g, '')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Identificadores de registros de ensayos y revisiones (ClinicalTrials.gov, ISRCTN, UE, PROSPERO…). */
const REGISTRO = /\b(NCT\d{8}|ISRCTN\d{8}|EUCTR\d{4}-\d{6}-\d{2}|\d{4}-\d{6}-\d{2}|CRD\d{8,}|ACTRN\d{14}|ChiCTR\d{8,}|DRKS\d{8})\b/i;

/**
 * Partes de una fuente que permiten reconocerla aunque la URL esté escrita de
 * otra forma: dominio, DOI (también dentro de la URL de la revista) y número
 * de registro.
 */
export function claveFuente(url) {
  let texto = String(url ?? '').trim();
  try {
    texto = decodeURIComponent(texto);
  } catch {
    /* se usa tal cual */
  }
  let dominio = '';
  try {
    dominio = new URL(texto).hostname.toLowerCase().replace(/^(www|dx)\./, '');
  } catch {
    /* sin dominio */
  }
  const doi = /\b(10\.\d{4,9}\/[^\s?#"<>]+)/.exec(texto)?.[1].toLowerCase().replace(/[/.,;)]+$/, '') ?? null;
  const registro = REGISTRO.exec(texto)?.[1].toUpperCase() ?? null;
  return { dominio, doi, registro };
}

/**
 * Avisos si una fuente coincide con la de alguna de las últimas noticias.
 * @param url      fuente que se quiere usar
 * @param ultimas  noticias recientes `{ slug, datos }` (se miran las `VENTANA_TEMA` primeras)
 * @returns `string[]` — vacío si no coincide con ninguna
 */
export function avisosDeFuente(url, ultimas) {
  const avisos = [];
  const a = claveFuente(url);
  for (const n of ultimas.slice(0, VENTANA_TEMA)) {
    const otra = n.datos?.source?.url;
    if (!otra) continue;
    const b = claveFuente(otra);
    if (a.doi && a.doi === b.doi) avisos.push(`MISMA FUENTE que «${n.slug}» (DOI ${a.doi}): esa noticia ya está publicada, elige otro estudio`);
    else if (a.registro && a.registro === b.registro) avisos.push(`MISMO REGISTRO que «${n.slug}» (${a.registro}): es el mismo estudio, elige otro`);
    else if (normalizaUrl(url) === normalizaUrl(otra)) avisos.push(`MISMA FUENTE que «${n.slug}» (${otra}): esa noticia ya está publicada, elige otra`);
    else if (a.dominio && a.dominio === b.dominio && a.dominio !== 'doi.org') avisos.push(`mismo sitio que «${n.slug}» (${a.dominio}): comprueba que no es el mismo documento y procura variar de fuente`);
  }
  return avisos;
}
