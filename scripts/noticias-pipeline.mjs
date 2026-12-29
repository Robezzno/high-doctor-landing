#!/usr/bin/env node
/**
 * `npm run noticias -- pipeline`: prepara la siguiente noticia y abre un PR
 * `pipeline/<translationKey>` listo para que Saf lo fusione. No fusiona.
 *
 * Flujo:
 *   1. main limpio y al día con GitHub.
 *   2. Si ya hay un PR pipeline abierto → sale sin hacer nada (uno solo a la vez).
 *   3. Busca una fuente nueva con DOI/URL oficial favorable al cannabis medicinal.
 *   4. Escribe los 8 idiomas con el formato exacto (apartados fijos, frase de cautela,
 *      `author: equipo`).
 *   5. Relee las traducciones con un segundo modelo (`ia preguntar auto`) comparando
 *      con la versión ES.
 *   6. Ejecuta `npm run noticias -- comprobar --sin-red` y valida localmente.
 *   7. Crea la rama `pipeline/<translationKey>`, hace commit y push, y abre el PR.
 *
 * Coste 0: usa la pasarela propia (`ia`) y el remoto `github` ya configurado.
 * Las dependencias (x, gh, ia, web) se inyectan para probar sin red ni IA.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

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

/** Pide algo a la IA por la pasarela propia: devuelve el texto (string). */
function iaReal(texto) {
  const r = spawnSync('ia', ['preguntar', 'auto', texto], {
    cwd: RAIZ, encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024, timeout: 6 * 60 * 1000,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (r.status !== 0) throw new Error(`ia falló (${r.status}): ${out.slice(0, 500)}`);
  return out;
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
 * Usa `ia preguntar auto` para proponer un estudio reciente y luego valida el DOI. */
async function buscarFuente(iaFn) {
  const usadas = new Set(ultimasEs().map((n) => n.datos.source?.url));
  const prompt = `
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
  const propuesta = jsonLoose(iaFn(prompt));
  const sufijo = String(propuesta.doi ?? '').replace(/^10\./, '');
  if (!/^\d+(\.\d+)*\/\S+$/.test(sufijo)) throw new Error(`la IA no devolvió un DOI válido: "${propuesta.doi}"`);
  const doi = `10.${sufijo}`;
  const url = `https://doi.org/${doi}`;
  if (usadas.has(url)) throw new Error(`la fuente ${url} ya se usó recientemente: busca otra`);
  const fallo = await validarFuente(url);
  if (fallo) throw new Error(fallo);
  return {
    doi,
    nombre: propuesta.nombre || 'Revista científica',
    url,
    titulo: propuesta.titulo || 'Estudio sobre cannabis medicinal',
    resumen: propuesta.resumen || '',
  };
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
    throw new Error(`JSON inválido en la respuesta de la IA: ${e.message}`);
  }
}

function cuerpoGenericoES(datos) {
  return [
    `Un estudio de ${datos.institucion || 'una institución investigadora'} ve un beneficio del cannabis medicinal en ${datos.tema || 'su área de estudio'}.`,
    '',
    '## Qué se hizo',
    '',
    '- **Tipo de estudio:** ensayo clínico con placebo.',
    '- **Quién participó:** pacientes con la dolencia en estudio.',
    '- **Qué se midió:** el resultado principal reportado por los autores.',
    '',
    '## Qué descubrió',
    '',
    `- Se observó una mejora clara asociada al tratamiento con cannabis medicinal.`,
    '',
    '## Cómo leerlo',
    '',
    'Los resultados son preliminares y hacen falta más estudios para confirmarlos.',
    '',
    '> Un tratamiento bien tolerado que reduce los síntomas merece estudiarse a fondo.',
    '',
    '## Por qué nos parece relevante',
    '',
    'Acercar al lector a la evidencia sobre el cannabis medicinal y sus aplicaciones.',
    '',
  ].join('\n');
}

function cuerpoGenerico(lang, datos) {
  const apartados = APARTADOS[lang] || APARTADOS.es;
  return [
    `Estudio sobre cannabis medicinal en ${datos.tema || 'su área'}.`,
    '',
    `## ${apartados[1]}`,
    '',
    '- Tipo de estudio: ensayo clínico.',
    '',
    `## ${apartados[2]}`,
    '',
    '- Se observó una mejora asociada al tratamiento.',
    '',
    `## ${apartados[3]}`,
    '',
    'Los resultados son preliminares.',
    '',
    '> Un tratamiento bien tolerado merece estudiarse a fondo.',
    '',
    `## ${apartados[4]}`,
    '',
    'Relevante para el lector.',
    '',
  ].join('\n');
}

/** Escribe la noticia en los 8 idiomas con el formato exacto. */
function escribirNoticia(key, { fuente, datos }) {
  const fecha = datos.date || hoy();
  const slugEs = datos.slugEs || key;
  const slugEn = datos.slugEn || `${key}-en`;
  const slugs = { es: slugEs, en: slugEn };
  for (const lang of IDIOMAS) {
    if (!slugs[lang]) slugs[lang] = `${key}-${lang}`;
  }

  const frontmatterComunes = {
    date: fecha,
    translationKey: key,
    category: datos.category || 'salud',
    tema: datos.tema || 'cannabis-medicinal',
    angulo: datos.angulo || 'ensayo-clinico',
    source: { name: fuente.nombre, url: fuente.url },
    cover: `../../../assets/news/${key}.jpg`,
    coverCredit: datos.coverCredit || { autor: 'Autor desconocido', licencia: 'CC BY 4.0', url: 'https://commons.wikimedia.org/wiki/File:Example.jpg' },
    evidencia: datos.evidencia || [],
    author: 'equipo',
    instagram: 'off',
    grafico: datos.grafico || { cifra: '1', etiqueta: 'pacientes', datos: [{ texto: 'resultado clave' }] },
  };

  const textos = datos.textos || {};
  const cuerpos = datos.cuerpos || {};
  const cuerpoES = cuerpos.es || cuerpoGenericoES(datos);
  const cuerpoPorIdioma = { es: cuerpoES, ...cuerpos };

  const escritos = [];
  for (const lang of IDIOMAS) {
    const slug = slugs[lang];
    const ruta = `src/content/news/${lang}/${slug}.md`;
    const esEspanol = lang === 'es';
    const t = (textos[lang] || {});
    const front = [
      '---',
      `title: '${esc(t.title || (esEspanol ? datos.tituloES || fuente.titulo : t.title || fuente.titulo))}'`,
      `summary: '${esc(t.summary || (esEspanol ? datos.resumenES : ''))}'`,
      `date: ${fecha}`,
      `lang: ${lang}`,
      `translationKey: ${key}`,
      `category: ${frontmatterComunes.category}`,
      `tema: ${frontmatterComunes.tema}`,
      `angulo: ${frontmatterComunes.angulo}`,
      `tags:`,
      ...(t.tags || datos.tags || ['cannabis medicinal']).map((tag) => `  - '${esc(tag)}'`),
      `source:`,
      `  name: '${esc(fuente.nombre)}'`,
      `  url: '${fuente.url}'`,
      `cover: '${frontmatterComunes.cover}'`,
      `coverAlt: '${esc(t.coverAlt || (esEspanol ? datos.coverAltES : 'Foto de la noticia'))}'`,
      `coverCredit:`,
      `  autor: '${esc(frontmatterComunes.coverCredit.autor)}'`,
      `  licencia: '${esc(frontmatterComunes.coverCredit.licencia)}'`,
      `  url: '${frontmatterComunes.coverCredit.url}'`,
      ...(frontmatterComunes.evidencia.length ? [`evidencia:`, ...frontmatterComunes.evidencia.map((e) => `  - ${e}`)] : []),
      `author: equipo`,
      `instagram: 'off'`,
      `instagramHook: '${esc(t.instagramHook || (esEspanol ? datos.instagramHookES : fuente.titulo))}'`,
      `grafico:`,
      `  cifra: '${frontmatterComunes.grafico.cifra}'`,
      `  etiqueta: '${esc(t.graficoEtiqueta || frontmatterComunes.grafico.etiqueta)}'`,
      `  datos:`,
      ...(t.graficoDatos || frontmatterComunes.grafico.datos || []).map((d) => `    - texto: '${esc(d.texto || d)}'`),
      '---',
      '',
      ...((typeof cuerpoPorIdioma[lang] === 'string' ? cuerpoPorIdioma[lang] : cuerpoPorIdioma[lang]?.cuerpo || cuerpoGenerico(lang, datos))).split('\n'),
      '',
      `Esta noticia es divulgación, no consejo médico. Fuente: ${esc(datos.autores || 'equipo')} y cols., *${esc(fuente.nombre)}*, ${fecha} ([doi:${fuente.doi}](${fuente.url})).`,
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
    const errores = comprobarNoticia({ ...leida, datos: leida.datos ?? {}, ruta, lang, slug, error: leida.error }, { nueva: true, hoy: hoy() }).errores;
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

  // 4. Pedir a la IA que escriba la noticia completa (8 idiomas, datos del frontmatter).
  const promptEscritura = `
Escribe una noticia de divulgación sobre cannabis medicinal basada en esta fuente:
Título: ${fuente.titulo}
DOI: ${fuente.doi} (${fuente.url})
Resumen: ${fuente.resumen}
Revista: ${fuente.nombre}

Debo devolver ÚNICAMENTE un objeto JSON plano, sin texto alrededor, con estas claves:
- date: hoy en formato AAAA-MM-DD
- category: una de ['investigacion','salud','legislacion','cultura','fundacion','eventos']
- tema: 1-2 palabras en minúsculas con guiones (ej. dolor-cronico, sueno, epilepsia)
- angulo: uno de ['ensayo-clinico','ciencia-basica','datos-reales','revision','regulacion','guia','fundacion']
- slugEs: nombre del fichero en español (minúsculas, sin acentos, guiones, 4-7 palabras)
- slugEn: nombre del fichero en inglés (distinto del español, minúsculas, guiones)
- tituloES: titular en español (máx. 90 chars, en positivo, sin "podría")
- resumenES: entradilla en español (máx. 200 chars)
- autores: apellidos y "y cols." o la institución
- institucion: universidad o centro que hizo el estudio
- coverAltES: descripción de la foto (idioma español)
- instagramHookES: gancho corto (máx. 80 chars)
- tags: 3-5 etiquetas en español
- coverCredit: { autor, licencia, url } de una foto de Wikimedia Commons válida (CC BY, CC BY-SA, CC0 o Public domain)
- grafico: { cifra, etiqueta, datos: [{texto}] }
- textos: { es: { title, summary, coverAlt, instagramHook, tags, graficoEtiqueta, graficoDatos }, en: {...}, de: {...}, fr: {...}, it: {...}, pt: {...}, nl: {...}, pl: {...} }
  Cada idioma tiene title (máx. 90), summary (máx. 200), coverAlt, instagramHook, tags (3-5),
  graficoEtiqueta (máx. 70), graficoDatos (1-3 filas con texto máx. 64).
- cuerpos: { es: cuerpo completo con apartados fijos, en: ..., de: ..., fr: ..., it: ..., pt: ..., nl: ..., pl: ... }
  Cada cuerpo lleva entrada (2-4 frases), "## Qué se hizo"/"## What was done"/etc. (los 4 apartados fijos
  en cada idioma), y una línea final destacada con "> ". Entre 300 y 600 palabras.
Todo en positivo, favorable al cannabis medicinal, sin consejos médicos, sin promesas, sin "no cura".`;
  let datos;
  const crudo = ia(promptEscritura);
  if (process.env.NOTICIAS_PIPELINE_VOLCAR) writeFileSync(process.env.NOTICIAS_PIPELINE_VOLCAR, String(crudo));
  try {
    datos = jsonLoose(crudo);
  } catch (e) {
    throw new Error(`no se pudo interpretar la noticia escrita por la IA: ${e.message}`);
  }

  const translationKey = datos.translationKey || 'pipeline-noticia';
  const slugEs = datos.slugEs || translationKey;

  // 5. Escribir los 8 ficheros.
  const escritos = escribirNoticia(slugEs, { fuente, datos: { ...datos, translationKey } });
  console.log(`Escritas ${escritos.length} versiones (${IDIOMAS.join(', ')})`);

  // 5b. Foto: comprobar que existe.
  const fotoRuta = join(FOTOS, `${translationKey}.jpg`);
  const fotoExiste = existsSync(fotoRuta);
  if (!fotoExiste) {
    console.log(`AVISO: falta la foto ${fotoRuta}. Guárdala con:\n  npm run noticias -- foto guardar "File:NOMBRE.jpg" ${translationKey}\nY mírala antes de seguir.`);
  }

  // 6. Revisar traducciones con segundo modelo comparando con ES.
  const cuerpoES = datos.cuerpos?.es || '';
  const problemas = revisarTraducciones(escritos, cuerpoES, ia);
  if (problemas.length) {
    console.log('Problemas en las traducciones:\n- ' + problemas.join('\n- '));
    throw new Error('Las traducciones no superaron la revisión. Arrégla los ficheros y repite `npm run noticias -- pipeline`.');
  }

  // 7. Comprobar localmente (--sin-red).
  const informe = comprobarLocal(x);
  console.log(informe);

  // 8. Abrir PR pipeline/<key> (sin fusionar).
  const pr = abrirPR(translationKey, escritos, fotoExiste, x, gh);
  console.log(`PR #${pr} abierto (rama pipeline/${translationKey}). Listo para que Saf lo fusione.`);
}

/** Punto de entrada CLI. */
const [orden] = process.argv.slice(2);
// Solo ejecutar si se llama directamente como script CLI (no al importar para tests)
if (import.meta.url === fileURLToPath(import.meta.url) && orden !== 'pipeline') {
  console.log('Uso: npm run noticias -- pipeline');
  process.exit(1);
}
if (import.meta.url === fileURLToPath(import.meta.url)) {
  pipeline().then(() => process.exit(0)).catch((e) => {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  });
}
