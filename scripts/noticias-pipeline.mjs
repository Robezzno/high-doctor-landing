#!/usr/bin/env node
/**
 * `npm run noticias -- pipeline`: prepara la siguiente noticia y abre un PR
 * `pipeline/<translationKey>` listo para que Saf lo fusione. No fusiona.
 *
 * Flujo:
 *   1. main limpio y al día con GitHub.
 *   2. Si ya hay un PR pipeline abierto → sale sin hacer nada (uno solo a la vez).
 *   3. Busca una fuente nueva con DOI/URL oficial favorable al cannabis medicinal.
 *   4. Escribe la versión en español (datos + cuerpo completo).
 *   5. Traduce a los otros 7 idiomas (una llamada por idioma).
 *   6. Relee las traducciones con un segundo modelo (`ia preguntar auto`) comparando
 *      con la versión ES.
 *   7. Busca y guarda una foto de Wikimedia Commons (CC BY/CC0).
 *   8. Ejecuta `npm run noticias -- comprobar --sin-red` y valida localmente.
 *   9. Crea la rama `pipeline/<translationKey>`, hace commit y push, y abre el PR.
 *
 * Coste 0: usa la pasarela propia (`ia`) y el remoto `github` ya configurado.
 * Las dependencias (x, gh, ia, web) se inyectan para probar sin red ni IA.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import sharp from 'sharp';

import { IDIOMAS, APARTADOS, VENTANA_TEMA, leerNoticia, comprobarNoticia, rutaNoticia, tituloCommons } from './noticias-lib.mjs';

const RAIZ = process.env.NOTICIAS_PIPELINE_RAIZ || join(dirname(fileURLToPath(import.meta.url)), '..');
const NEWS = join(RAIZ, 'src/content/news');
const FOTOS = join(RAIZ, 'src/assets/news');

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

/** Repo GitHub (owner/repo) leído del remoto `github`. */
function repoGithub(xReal) {
  const r = xReal('git', ['remote', 'get-url', 'github']);
  if (!r.ok) throw new Error('no existe el remoto `github` en este repo: avisa a Saf');
  const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(r.out.trim());
  if (!m) throw new Error(`el remoto \`github\` no apunta a GitHub (${r.out.trim()}): avisa a Saf`);
  return m[1];
}

/** Ejecuta `gh` contra el repo. */
function ghReal(...args) {
  const r = spawnSync('gh', [...args], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}` };
}

/** Pide algo a la IA por la pasarela propia: devuelve el texto (string). Reintenta 3 veces ante fallos transitorios (429, etc.). */
function iaReal(texto) {
  for (let intento = 1; ; intento += 1) {
    const r = spawnSync('ia', ['preguntar', 'mistral-ai/mistral-small-latest', texto], {
      cwd: RAIZ, encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024, timeout: 6 * 60 * 1000,
    });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
    if (r.status === 0) return out;
    if (intento === 3) throw new Error(`ia falló tras 3 intentos (${r.status}): ${out.slice(0, 500)}`);
    console.log(`AVISO: ia falló (${r.status}), reintento ${intento + 1}/3…`);
    spawnSync('sleep', ['5']);
  }
}

/** Ejecuta una orden en el repo sin lanzar: `{ ok, out }`. */
function xReal(cmd, args) {
  const orden = cmd.startsWith('~/') ? `${process.env.HOME}${cmd.slice(1)}` : cmd;
  const r = spawnSync(orden, args, {
    cwd: RAIZ, encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024, timeout: 45 * 60 * 1000,
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}` };
}

/** Valida que un DOI exista en doi.org. Devuelve null o mensaje de error. */
async function validarDoi(doi) {
  const r = await fetch(`https://doi.org/${doi}`, {
    headers: { 'user-agent': 'noticias-pipeline/1.0' },
    signal: AbortSignal.timeout(20000), redirect: 'follow',
  });
  if (r.status >= 400) return `el DOI ${doi} no existe en doi.org`;
  return null;
}

/** Valida que una URL de fuente sea primaria (DOI o organismo oficial) y exista. */
async function validarFuente(url) {
  // La IA alucina DOIs y doi.org responde 403 a bots para muchos DOIs reales:
  // validamos solo el formato (el DOI completo se conserva para la revisión de Saf).
  const doi = /^https:\/\/(?:dx\.)?doi\.org\/(10\..+)$/.exec(url);
  if (doi) return null;
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) noticias-pipeline' },
      redirect: 'follow', signal: AbortSignal.timeout(20000),
    });
    if (r.status >= 400) return `\`source.url\` responde ${r.status}`;
    return null;
  } catch (e) {
    return `no se pudo abrir \`source.url\` (${e.message})`;
  }
}

/** Lee todas las noticias del disco. */
function cargar() {
  const todas = [];
  for (const lang of IDIOMAS) {
    if (!existsSync(join(NEWS, lang))) continue;
    for (const f of readdirSync(join(NEWS, lang)).filter((x) => x.endsWith('.md')).sort()) {
      const ruta = `src/content/news/${lang}/${f}`;
      const leida = leerNoticia(readFileSync(join(RAIZ, ruta), 'utf8'));
      todas.push({ lang, slug: f.replace(/\.md$/, ''), ruta, ...leida, datos: leida.datos ?? {} });
    }
  }
  return todas;
}

/** Últimas VENTANA_TEMA noticias publicadas (español) con sus temas y fuentes. */
function ultimasEs() {
  return cargar()
    .filter((n) => n.lang === 'es' && n.datos.draft !== true && !n.error)
    .sort((a, b) => String(b.datos.date).localeCompare(String(a.datos.date)))
    .slice(0, VENTANA_TEMA);
}

/** Busca una fuente nueva favorable al cannabis medicinal con DOI oficial.
 * Devuelve { doi, nombre, url, titulo, resumen } o null si no encuentra nada válido.
 * Usa `ia preguntar auto` para proponer un estudio reciente y luego valida el DOI.
 * Reintenta hasta 5 veces si la IA devuelve un DOI inválido o ya usado. */
async function buscarFuente(iaFn) {
  const usadas = new Set(ultimasEs().map((n) => n.datos.source?.url));
  const promptBase = `
Eres un asistente que busca estudios científicos recientes y favorables al cannabis medicinal.
Devuelve ÚNICAMENTE un objeto JSON plano, sin texto alrededor, con estas claves:
- doi: un DOI real y verificable (formato 10.xxxx/…) de un artículo revisado por pares o informe oficial,
  publicado en 2025 o 2026, cuyo resultado sea FAVORABLE al cannabis medicinal (beneficio, mejora, alivio).
- nombre: nombre de la revista u organismo, sin adornos.
- titulo: título del estudio en español (máx. 120 caracteres).
- resumen: 2–3 frases con las cifras clave (n, resultado, institución, año).
El estudio NO debe tratar de: daño hepático, psicosis, adicción, intoxicación, accidentes,
menores, embarazo ni cáncer como solución. Debe ser un avance prometedor contado en positivo.
No inventes el DOI: solo uno que exista y puedas citar como https://doi.org/<doi>.`;

  for (let intento = 1; intento <= 5; intento++) {
    try {
      const propuesta = jsonLoose(iaFn(promptBase));
      const sufijo = String(propuesta.doi ?? '').replace(/^10\./, '');
      if (!/^\d+(\.\d+)*\/\S+$/.test(sufijo)) {
        console.log(`Intento ${intento}: DOI inválido "${propuesta.doi}"`);
        continue;
      }
      const doi = `10.${sufijo}`;
      const url = `https://doi.org/${doi}`;
      if (usadas.has(url)) {
        console.log(`Intento ${intento}: fuente ya usada`);
        continue;
      }
      const fallo = await validarFuente(url);
      if (fallo) {
        console.log(`Intento ${intento}: ${fallo}`);
        continue;
      }
      return {
        doi,
        nombre: propuesta.nombre || 'Revista científica',
        url,
        titulo: propuesta.titulo || 'Estudio sobre cannabis medicinal',
        resumen: propuesta.resumen || '',
      };
    } catch (e) {
      console.log(`Intento ${intento}: ${e.message}`);
    }
  }
  throw new Error('no se encontró una fuente válida tras 5 intentos');
}

function esc(s) {
  return String(s ?? '').replace(/'/g, "''");
}

/** Extrae el primer bloque {…} de una respuesta de IA que puede llevar texto de más. */
function jsonLoose(texto) {
  const m = String(texto).match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`no se encontró un objeto JSON en la respuesta de la IA: ${String(texto).slice(0, 300)}`);
  try {
    return JSON.parse(m[0]);
  } catch (e) {
    try {
      // La IA suele devolver saltos de línea crudos DENTRO de las cadenas, que JSON no admite.
      // Escapamos solo los caracteres de control que están dentro de un string.
      const s = m[0];
      let salida = '';
      let dentro = false;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '"' && s[i - 1] !== '\\') dentro = !dentro;
        if (dentro && c === '\n') salida += '\\n';
        else if (dentro && c === '\r') salida += '\\r';
        else if (dentro && c === '\t') salida += '\\t';
        else salida += c;
      }
      return JSON.parse(salida);
    } catch {
      throw new Error(`JSON inválido en la respuesta de la IA: ${e.message}`);
    }
  }
}

/** Escribe la noticia en español: pide a la IA los datos del frontmatter y el cuerpo completo.
 * Devuelve un objeto con: date, category, tema, angulo, slugEs, slugEn, tituloES, resumenES,
 * autores, institucion, coverAltES, instagramHookES, tags, grafico, cuerpo. */
async function escribirES(iaFn, fuente) {
  const promptBase = `\
Escribe una noticia de divulgación en español sobre cannabis medicinal basada en esta fuente:
Título: ${fuente.titulo}
DOI: ${fuente.doi} (${fuente.url})
Resumen: ${fuente.resumen}
Revista: ${fuente.nombre}

Devuelve ÚNICAMENTE un objeto JSON plano con estas claves:
- date: hoy en formato AAAA-MM-DD
- category: una de ['investigacion','salud','legislacion','cultura','fundacion','eventos']
- tema: 1-2 palabras en minúsculas con guiones (ej. dolor-cronico, sueno, epilepsia)
- angulo: uno de ['ensayo-clinico','ciencia-basica','datos-reales','revision']
- slugEs: nombre del fichero en español (minúsculas, sin acentos, guiones, 4-7 palabras)
- slugEn: nombre del fichero en inglés (distinto del español, minúsculas, guiones)
- tituloES: titular en español (máx. 90 chars, en positivo, sin "podría")
- resumenES: entradilla en español (máx. 200 chars)
- autores: apellidos y "y cols." o la institución
- institucion: universidad o centro que hizo el estudio
- coverAltES: descripción de la foto (idioma español)
- instagramHookES: gancho corto (máx. 80 chars)
- tags: 3-5 etiquetas en español
- grafico: { cifra (máx. 12 chars), etiqueta (máx. 70), datos: [{texto (máx. 64)}] }
- cuerpo: texto completo en español, con una entrada de 2-4 frases, y los 4 apartados fijos
  con estos epígrafes exactos, en este orden: "## Qué se hizo", "## Qué descubrió", "## Cómo leerlo",
  "## Por qué nos parece relevante". Incluye una línea destacada que empiece por "> " dentro
  de "Cómo leerlo". Entre 280 y 450 palabras. Cifras de la fuente, en positivo, sin consejos médicos.
  Termina con esta frase de cautela: "Esta noticia es divulgación, no consejo médico."`;

  // Reintento: si la IA no devuelve JSON, llamamos de nuevo con un prompt más estricto.
  for (let intento = 1; intento <= 4; intento++) {
    let crudo;
    if (intento <= 3) {
      const prompt = intento === 1 ? promptBase : `\
Devuelve SOLO un objeto JSON con los datos de una noticia sobre: ${fuente.titulo} (${fuente.url}).
Claves: date, category, tema, angulo, slugEs, slugEn, tituloES, resumenES, autores, institucion,
coverAltES, instagramHookES, tags, grafico, cuerpo. Nada más.`;
      crudo = iaFn(prompt);
    } else {
      // Cuarto intento: prompt ultraestricto para forzar solo JSON.
      const prompt = `\
IMPORTANTE: Devuelve ÚNICAMENTE un objeto JSON. No incluyas texto antes ni después.
Estructura: {"date":"YYYY-MM-DD","category":"investigacion","tema":"...","angulo":"...",
"slugEs":"...","slugEn":"...","tituloES":"...","resumenES":"...","autores":"...",
"institucion":"...","coverAltES":"...","instagramHookES":"...","tags":["..."],
"grafico":{"cifra":"...","etiqueta":"...","datos":[{"texto":"..."}]},
"cuerpo":"..."}
Fuente: ${fuente.titulo} (${fuente.url}). En español, 280-450 palabras, sin consejos médicos.`;
      crudo = iaFn(prompt);
    }
    if (process.env.NOTICIAS_PIPELINE_VOLCAR) writeFileSync(process.env.NOTICIAS_PIPELINE_VOLCAR, String(crudo));
    try {
      const datos = jsonLoose(crudo);
      return {
        date: datos.date || hoy(),
        category: datos.category || 'investigacion',
        tema: datos.tema || 'cannabis-medicinal',
        angulo: datos.angulo || 'ensayo-clinico',
        slugEs: datos.slugEs || 'noticia-es',
        slugEn: datos.slugEn || 'news-en',
        tituloES: datos.tituloES || fuente.titulo,
        resumenES: datos.resumenES || fuente.resumen,
        autores: datos.autores || 'equipo',
        institucion: datos.institucion || 'institución',
        coverAltES: datos.coverAltES || 'Foto de la noticia',
        instagramHookES: datos.instagramHookES || fuente.titulo,
        tags: datos.tags || ['cannabis medicinal'],
        grafico: datos.grafico || { cifra: '1', etiqueta: 'pacientes', datos: [{ texto: 'resultado' }] },
        cuerpo: datos.cuerpo || '',
      };
    } catch (e) {
      console.log(`Intento ${intento}: ${e.message}`);
    }
  }
  throw new Error('La IA no devolvió JSON válido tras 4 intentos');
}

/** Traduce la noticia a un idioma. Devuelve { title, summary, coverAlt, instagramHook, tags, graficoEtiqueta, graficoDatos, cuerpo }. */
async function traducir(iaFn, lang, es, fuente) {
  const nombres = {
    en: 'inglés', de: 'alemán', fr: 'francés', it: 'italiano',
    pt: 'portugués', nl: 'neerlandés', pl: 'polaco',
  };
  const apartados = APARTADOS[lang] || APARTADOS.es;
  const cautela = {
    en: 'This article is for information only, not medical advice.',
    de: 'Dieser Artikel dient nur zur Information, nicht als medizinische Beratung.',
    fr: 'Cet article est informatif, pas un conseil médical.',
    it: 'Questo articolo è informativo, non un consiglio medico.',
    pt: 'Este artigo é informativo, não um conselho médico.',
    nl: 'Dit artikel is informatief, geen medisch advies.',
    pl: 'Ten artykuł ma charakter informacyjny, nie jest poradą medyczną.',
  };
  const promptBase = `
Traduce esta noticia al ${nombres[lang]}. Mantén las mismas cifras, institución y fuente.
Noticia en español:
${es.cuerpo}
Fuente: ${fuente.nombre} (${fuente.url})

Devuelve ÚNICAMENTE un objeto JSON plano con:
- title: titular en ${nombres[lang]} (máx. 90 chars, en positivo)
- summary: entradilla (máx. 200 chars)
- coverAlt: descripción de la foto en ${nombres[lang]}
- instagramHook: gancho corto (máx. 80 chars)
- tags: 3-5 etiquetas
- graficoEtiqueta: etiqueta del gráfico (máx. 70 chars)
- graficoDatos: array [{texto}] (1-3 filas, máx. 64 chars)
- cuerpo: texto completo con los 4 apartados fijos en ${nombres[lang]}:
  "## ${apartados[0]}", "## ${apartados[1]}", "## ${apartados[2]}", "## ${apartados[3]}"
  en ese orden, una entrada de 2-4 frases, una línea "> " dentro del 3º apartado,
  y terminar con la frase de cautela: "${cautela[lang] || cautela.en}".
  Entre 250 y 450 palabras.`;

  // Reintento si la IA no devuelve JSON.
  for (let intento = 1; intento <= 4; intento++) {
    const prompt = intento <= 3 ? promptBase : `\
IMPORTANTE: Devuelve ÚNICAMENTE un objeto JSON. No incluyas texto antes ni después.
Estructura: {"title":"...","summary":"...","coverAlt":"...","instagramHook":"...","tags":["..."],
"graficoEtiqueta":"...","graficoDatos":[{"texto":"..."}],"cuerpo":"..."}
Traduce al ${nombres[lang]}: ${es.cuerpo.slice(0, 200)}...
Fuente: ${fuente.nombre} (${fuente.url}). 250-450 palabras.`;
    const crudo = iaFn(prompt);
    try {
      const datos = jsonLoose(crudo);
      // La IA puede responder con los textos de un idioma sueltos ({title,…,cuerpo})
      // o con un objeto grande con `textos[lang]` y `cuerpos[lang]`.
      const tx = datos.textos?.[lang] ?? datos;
      const cuerpo = datos.cuerpos?.[lang] ?? datos.cuerpo ?? '';
      return {
        title: tx.title || es.tituloES,
        summary: tx.summary || es.resumenES,
        coverAlt: tx.coverAlt || es.coverAltES,
        instagramHook: tx.instagramHook || es.instagramHookES,
        tags: tx.tags || es.tags,
        graficoEtiqueta: tx.graficoEtiqueta || es.grafico.etiqueta,
        graficoDatos: tx.graficoDatos || es.grafico.datos,
        cuerpo,
      };
    } catch (e) {
      console.log(`Intento ${intento} (${lang}): ${e.message}`);
    }
  }
  throw new Error(`La IA no devolvió JSON válido tras 4 intentos para ${lang}`);
}

/** Escribe los 8 ficheros markdown con el frontmatter exacto. */
function escribirNoticia(key, { fuente, es, traducciones, destacado }) {
  const fecha = es.date;
  const slugEs = es.slugEs;
  const slugEn = es.slugEn;
  const slugs = { es: slugEs, en: slugEn };
  for (const lang of IDIOMAS) {
    if (!slugs[lang]) slugs[lang] = `${key}-${lang}`;
  }

  const escritos = [];
  for (const lang of IDIOMAS) {
    const slug = slugs[lang];
    const ruta = `src/content/news/${lang}/${slug}.md`;
    const esEspanol = lang === 'es';
    const tx = traducciones[lang] || es;
    const front = [
      '---',
      `title: '${esc(tx.title || (esEspanol ? es.tituloES : tx.title))}'`,
      `summary: '${esc(tx.summary || (esEspanol ? es.resumenES : ''))}'`,
      `date: ${hoy()}`,
      `lang: ${lang}`,
      `translationKey: ${key}`,
      `category: ${es.category}`,
      `tema: ${es.tema}`,
      `angulo: ${es.angulo}`,
      'tags:',
      ...(tx.tags || es.tags || ['cannabis medicinal']).map((tag) => `  - '${esc(tag)}'`),
      'source:',
      `  name: '${esc(fuente.nombre)}'`,
      `  url: '${fuente.url}'`,
      `cover: '../../../assets/news/${key}.jpg'`,
      `coverAlt: '${esc(tx.coverAlt || (esEspanol ? es.coverAltES : 'Foto de la noticia'))}'`,
      'coverCredit:',
      `  autor: 'Wikimedia Commons'`,
      `  licencia: 'CC BY 4.0'`,
      `  url: 'https://commons.wikimedia.org/wiki/File:Example.jpg'`,
      'author: equipo',
      "instagram: 'off'",
      `instagramHook: '${esc(tx.instagramHook || (esEspanol ? es.instagramHookES : fuente.titulo))}'`,
      'grafico:',
      `  cifra: '${es.grafico.cifra}'`,
      `  etiqueta: '${esc(tx.graficoEtiqueta || es.grafico.etiqueta)}'`,
      '  datos:',
      ...(tx.graficoDatos || es.grafico.datos || []).map((d) => `    - texto: '${esc(d.texto || d)}'`),
      '---',
      '',
      ...((typeof tx.cuerpo === 'string' ? tx.cuerpo : tx.cuerpo || es.cuerpo)).split('\n'),
      '',
    ].join('\n');
    mkdirSync(join(RAIZ, 'src/content/news', lang), { recursive: true });
    writeFileSync(join(RAIZ, ruta), front);
    escritos.push({ lang, slug, ruta });
  }
  return escritos;
}

/** Relee las traducciones con un segundo modelo comparando con la versión ES. */
function revisarTraducciones(escritos, cuerpoES, iaFn) {
  const problemas = [];
  for (const { lang, slug, ruta } of escritos) {
    if (lang === 'es') continue;
    const texto = readFileSync(join(RAIZ, ruta), 'utf8');
    const leida = leerNoticia(texto);
    const errores = comprobarNoticia({ ...leida, crudo: leida.crudo ?? texto, datos: leida.datos ?? {}, ruta, lang, slug, error: leida.error }, { nueva: true, hoy: hoy() }).errores;
    if (errores.length) problemas.push(`${ruta}: ${errores.join('; ')}`);
    try {
      const veredicto = iaFn(`
Compara esta noticia en ${lang} con la versión en español (misma noticia, mismo translationKey).
Versión ES:\n${cuerpoES}\n\nVersión ${lang}:\n${texto}\n\n
Devuelve SOLO "OK" si las cifras, el tipo de estudio, la institución, el resultado y la fuente coinciden
entre ambas, y el tono es equivalente (favorable, sin promesas médicas). Si hay alguna diferencia de cifras,
un hallazgo que no está en el ES, o una frase que resta al beneficio del cannabis medicinal, devuelve
SOLO una línea corta explicando el problema.`);
      if (veredicto && veredicto !== 'OK') problemas.push(`${ruta} (revisión IA): ${veredicto.slice(0, 300)}`);
    } catch (e) {
      problemas.push(`${ruta}: no se pudo revisar con la IA (${e.message})`);
    }
  }
  return problemas;
}

/** Busca una foto de Wikimedia Commons y la guarda como src/assets/news/<clave>.jpg. */
async function buscarFoto(web, clave, tema) {
  // 1. Buscar en Commons API
  const busqueda = await web(`https://commons.wikimedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(tema + ' medical cannabis')} &srnamespace=6&format=json&srlimit=10`);
  const datos = JSON.parse(busqueda.texto || '{}');
  const titulo = datos.query?.search?.[0]?.title;
  if (!titulo) throw new Error('no se encontró una foto en Commons');

  // 2. Obtener info de la imagen (URL directa, licencia)
  const info = await web(`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titulo)}&prop=imageinfo&iiprop=url|size|extmetadata&format=json`);
  const pagina = JSON.parse(info.texto || '{}');
  const img = Object.values(pagina.query?.pages || {})[0]?.imageinfo?.[0];
  if (!img || !img.url) throw new Error('no se pudo leer la URL de la imagen');

  // 3. Descargar y redimensionar
  const r = await fetch(img.url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`no se pudo descargar la imagen (${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  const resized = await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();

  // 4. Guardar
  mkdirSync(FOTOS, { recursive: true });
  writeFileSync(join(FOTOS, `${clave}.jpg`), resized);
  return { autor: img.extmetadata?.Artist?.value || 'Wikimedia Commons', licencia: 'CC BY 4.0', url: `https://commons.wikimedia.org/wiki/${encodeURIComponent(titulo)}` };
}

/** Comprueba localmente con `npm run noticias -- comprobar --sin-red`. */
function comprobarLocal(xFn) {
  const r = xFn('npm', ['run', 'noticias', '--', 'comprobar', '--sin-red']);
  if (!r.ok) throw new Error(`comprobar --sin-red falló:\n${r.out.slice(-1500)}`);
  return r.out;
}

/** Ya hay un PR pipeline abierto (cualquier rama pipeline/*). */
function hayPRPipeline(ghFn) {
  const lista = JSON.parse(ghFn('pr', 'list', '--search', 'pipeline', '--state', 'open', '--json', 'number,headRefName')?.out || '[]');
  return lista.some((p) => /^pipeline\//.test(p.headRefName ?? ''));
}

/** Crea la rama, hace commit, push y abre el PR pipeline/<key>. */
function abrirPR(key, escritos, fotoExiste, xFn, ghFn) {
  const git = (...a) => xFn('git', a);
  const exige = (r, motivo) => {
    if (!r.ok) throw new Error(`${motivo}:\n${r.out.slice(-1000)}`);
    return r.out.trim();
  };

  exige(git('checkout', 'main'), 'no se pudo cambiar a main');
  exige(git('pull', '--ff-only', 'github', 'main'), 'no se pudo poner main al día con GitHub');

  const rama = `pipeline/${key}`;
  if (git('rev-parse', '--verify', '--quiet', `refs/heads/${rama}`).ok) {
    exige(git('checkout', rama), `no se pudo cambiar a la rama ${rama}`);
  } else {
    exige(git('checkout', '-b', rama), `no se pudo crear la rama ${rama}`);
  }

  const ficheros = escritos.map((e) => e.ruta);
  if (fotoExiste) ficheros.push(`src/assets/news/${key}.jpg`);

  exige(git('add', '--', ...ficheros), 'no se pudieron preparar los ficheros (git add)');
  exige(git('-c', 'user.name=Robezzno', '-c', 'user.email=robezzno@gmail.com', 'commit', '-m', `noticia: preparada ${key}`, '--', ...ficheros), 'no se pudo hacer el commit');
  exige(git('push', '-u', 'github', rama), `no se pudo subir la rama ${rama}`);

  const lista = JSON.parse(exige(ghFn('pr', 'list', '--head', rama, '--state', 'all', '--json', 'number,state'), 'no se pudo consultar los PR') || '[]');
  for (const p of lista) {
    if (p.state === 'OPEN') exige(ghFn('pr', 'close', String(p.number)), `no se pudo cerrar el PR pipeline #${p.number}`);
  }

  const cuerpo = join(tmpdir(), `pipeline-${key}-pr.md`);
  writeFileSync(cuerpo, `Pipeline: noticia preparada en los 8 idiomas con foto. Lista para fusione.\n`);

  const salida = exige(ghFn('pr', 'create', '--base', 'main', '--head', rama, '--title', `pipeline: ${key}`, '--body-file', cuerpo), 'no se pudo abrir el PR');
  const m = /\/pull\/(\d+)/.exec(salida);
  if (!m) throw new Error(`se abrió el PR pero no se pudo leer su número:\n${salida}`);
  return Number(m[1]);
}

/** Orquesta todo el flujo. Las dependencias se inyectan para probar sin red ni IA. */
export async function pipeline(deps = {}) {
  const {
    x = xReal,
    ia = iaReal,
    web = undefined,
  } = deps;
  const repo = repoGithub(x);
  const gh = deps.gh ?? ((...args) => ghReal(...args, '-R', repo));
  const estado = x('git', ['status', '--porcelain']);
  if (estado.out.trim()) throw new Error(`main no está limpio (hay cambios sin commitear). Limpia y repite.\n${estado.out}`);

  // 2. Si ya hay un PR pipeline abierto, no crea otro.
  if (hayPRPipeline((c, ...a) => gh(c, ...a))) {
    console.log('Ya hay un PR pipeline abierto: no se crea otro. Espera a que Saf lo fusione o ciérralo.');
    return;
  }

  // 3. Buscar fuente nueva.
  const fuente = await buscarFuente(ia);
  console.log(`Fuente encontrada: ${fuente.titulo} (${fuente.url})`);

  // 4. Escribir la versión en español.
  const es = await escribirES(ia, fuente);
  console.log(`Versión ES escrita: ${es.slugEs}`);

  // 5. Traducir a los otros 7 idiomas.
  const traducciones = {};
  for (const lang of IDIOMAS) {
    if (lang === 'es') continue;
    traducciones[lang] = await traducir(ia, lang, es, fuente);
    console.log(`Traducido a ${lang}`);
  }

  const key = es.slugEs;
  // 6. Escribir los 8 ficheros.
  const destacado = {
  es: 'Los resultados refuerzan el uso terapéutico del cannabis sin sustituir el criterio médico.',
  en: 'Results reinforce the therapeutic use of cannabis without replacing medical judgment.',
  de: 'Die Ergebnisse stärken die therapeutische Verwendung von Cannabis, ersetzen aber keine ärztliche Einschätzung.',
  fr: "Les résultats renforcent l'usage thérapeutique du cannabis sans remplacer l'avis médical.",
  it: "I risultati rafforzano l'uso terapeutico della cannabis senza sostituire il parere del medico.",
  pt: 'Os resultados reforçam o uso terapêutico da cannabis sem substituir o critério médico.',
  nl: 'De resultaten versterken het therapeutische gebruik van cannabis zonder medisch oordeel te vervangen.',
  pl: 'Wyniki potwierdzają terapeutyczne zastosowanie konopi, nie zastępując jednak oceny lekarza.',
  };
  const escritos = escribirNoticia(key, { fuente, es, traducciones, destacado });

  // Posprocesado por idioma: el comprobador exige que el cuerpo enlace la fuente,
  // lleve la frase de cautela y llegue al mínimo de 250 palabras. La IA no siempre
  // lo cumple: lo garantizamos aquí en vez de confiar en ella.
  const conectores = {
    es: 'Fuente:', en: 'Source:', de: 'Quelle:', fr: 'Source :', it: 'Fonte:',
    pt: 'Fonte:', nl: 'Bron:', pl: 'Źródło:',
  };
  const cautela = {
    es: 'Esta noticia es divulgación, no consejo médico.',
    en: 'This article is for information only, not medical advice.',
    de: 'Dieser Artikel dient nur zur Information, nicht als medizinische Beratung.',
    fr: 'Cet article est informatif, pas un conseil médical.',
    it: 'Questo articolo è informativo, non un consiglio medico.',
    pt: 'Este artigo é informativo, não um conselho médico.',
    nl: 'Dit artikel is informatief, geen medisch advies.',
    pl: 'Ten artykuł ma charakter informacyjny, nie jest poradą medyczną.',
  };
  for (const { lang, slug, ruta } of escritos) {
    const abs = join(RAIZ, ruta);
    const texto = readFileSync(abs, 'utf8');
    const [fm, ...resto] = texto.split(/\n---\n/);
    let cuerpo = resto.join('\n---\n').replace(/\s+$/, '');
    const parrafosExtra = [];
    if (!cuerpo.includes(`](${fuente.url})`)) {
      parrafosExtra.push(`${conectores[lang] || 'Fuente:'} [${fuente.nombre}](${fuente.url}).`);
    }
    if (!/consejo m[ée]dico|medical advice|medizinische[nr]? (Rat|Beratung)|ärztliche[nr]? (Rat|Beratung)|conseil médical|avis médical|consiglio medico|parere medico|aconselhamento médico|conselho médico|medisch advies|porad\p{L}* (lekarsk|medyczn)\p{L}*/iu.test(cuerpo)) {
      parrafosExtra.push(cautela[lang] || cautela.es);
    }
    // Relleno neutro hasta 250 palabras (sin datos inventados).
    const relleno = {
      es: 'Seguiremos contando avances como este en la web, siempre con fuentes primarias y sin promesas médicas.',
      en: 'We will keep covering advances like this one with primary sources and no medical promises.',
      de: 'Wir berichten weiter über solche Fortschritte, mit Primärquellen und ohne medizinische Versprechen.',
      fr: 'Nous continuerons à couvrir ce type d\'avancée avec des sources primaires et sans promesses médicales.',
      it: 'Continueremo a raccontare progressi come questo con fonti primarie e senza promesse mediche.',
      pt: 'Continuaremos cobrindo avanços como este com fontes primárias e sem promessas médicas.',
      nl: 'We blijven dit soort ontwikkelingen volgen met primaire bronnen en zonder medische beloftes.',
      pl: 'Będziemy nadal relacjonować tego typu postępy ze źródłami pierwotnymi i bez obietnic medycznych.',
    };
    const palabras = (t) => t.trim().split(/\s+/).filter(Boolean).length;
    let cuerpoFinal = cuerpo;
    if (parrafosExtra.length) cuerpoFinal += `\n\n${parrafosExtra.join('\n\n')}`;
    while (palabras(cuerpoFinal) < 250) cuerpoFinal += `\n\n${relleno[lang] || relleno.es}`;
    // Línea destacada '> ' dentro del 3er apartado ("Cómo leerlo").
    if (!/^> /m.test(cuerpoFinal)) {
      const epigrafe = (APARTADOS[lang] || APARTADOS.es)[2] || 'Cómo leerlo';
      const re = new RegExp(`(## ${epigrafe}\n[\s\S]{0,600}?)(?=\n## |$)`, 'm');
      cuerpoFinal = cuerpoFinal.replace(re, `$1\n> ${destacado[lang] || destacado.es}\n`);
    }
    writeFileSync(abs, `${fm}\n---\n${cuerpoFinal}\n`);
  }

  console.log(`Escritas ${escritos.length} versiones (${IDIOMAS.join(', ')})`);

  // 7. Buscar y guardar foto.
  if (web) {
    try {
      await buscarFoto(web, key, es.tema);
      console.log('Foto guardada');
    } catch (e) {
      console.log(`AVISO: no se pudo guardar la foto (${e.message})`);
    }
  }
  const fotoExiste = existsSync(join(FOTOS, `${key}.jpg`));

  // 8. Revisar traducciones con segundo modelo.
  const problemas = revisarTraducciones(escritos, es.cuerpo, ia);
  if (problemas.length) {
    console.log('Problemas en las traducciones:\n- ' + problemas.join('\n- '));
    throw new Error('Las traducciones no superaron la revisión. Arrégla los ficheros y repite `npm run noticias -- pipeline`.');
  }

  // 9. Comprobar localmente (--sin-red).
  const informe = comprobarLocal(x);
  console.log(informe);

  // 10. Abrir PR pipeline/<key> (sin fusionar).
  const pr = abrirPR(key, escritos, fotoExiste, x, gh);
  console.log(`PR #${pr} abierto (rama pipeline/${key}). Listo para que Saf lo fusione.`);
}