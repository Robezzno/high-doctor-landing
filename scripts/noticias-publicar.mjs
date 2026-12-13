/**
 * `npm run noticias -- publicar <translationKey>`: publica UNA noticia de un
 * tirón (comprobar → rama → commit → PR → CI → fusionar → despliegue →
 * verificar en producción → dejar `main` y Gitea al día).
 *
 * Para en el primer fallo diciendo qué arreglar y se puede repetir tal cual:
 * retoma donde se quedó (rama, commit o PR ya existentes, noticia ya fusionada).
 *
 * No toca disco ni red por su cuenta: todo pasa por `x` (ejecutar una orden) y
 * `web` (pedir una URL), que le da `scripts/noticias.mjs`. Así se prueba sin red
 * en `scripts/noticias.test.ts`.
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { IDIOMAS, rutaNoticia } from './noticias-lib.mjs';

/** Fallo que detiene la publicación. `message` es el motivo en una línea. */
export class Paro extends Error {
  constructor(motivo, detalle = '') {
    super(motivo);
    this.detalle = detalle;
  }
}

const cola = (texto, lineas = 40) => String(texto ?? '').trimEnd().split('\n').slice(-lineas).join('\n');

/** Comprobaciones locales, las mismas que pasa el CI. */
export const COMPROBACIONES = [
  ['npm', ['run', 'noticias', '--', 'comprobar']],
  ['npm', ['run', 'check']],
  ['npm', ['test']],
  ['npm', ['run', 'build']],
];

/**
 * @param o.key       translationKey de la noticia
 * @param o.ensayo    true = sólo los pasos locales (no sube ni fusiona nada)
 * @param o.noticias  noticias leídas del disco `{ lang, slug, ruta, datos }`
 * @param o.existe    `(ruta) => boolean` — si existe un fichero del repo
 * @param o.x         `(orden, args) => { ok, out }` — ejecuta una orden en el repo; no lanza
 * @param o.web       `async (url) => { status, texto }`
 * @param o.log       dónde escribir el progreso
 * @param o.espera    `async (ms)` — pausa entre reintentos
 * @param o.sitio     dominio de producción
 * @returns `{ publicada: boolean, linea: string }` — `linea` es la última línea que se imprime
 * @throws {Paro} si hay que parar
 */
export async function publicar({ key, ensayo = false, noticias, existe, x, web, log = console.log, espera = (ms) => new Promise((ok) => setTimeout(ok, ms)), sitio = 'https://highdoctor.foundation' }) {
  const orden = `npm run noticias -- publicar ${key}`;
  const git = (...a) => x('git', a);
  const exige = (r, motivo) => {
    if (!r.ok) throw new Paro(motivo, cola(r.out));
    return r.out.trim();
  };
  const paso = (texto) => log(`· ${texto}`);

  // --- Qué se publica ---
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key ?? '')) throw new Paro('falta el translationKey (minúsculas, sin acentos, con guiones). Uso: npm run noticias -- publicar <translationKey>');
  const rota = noticias.find((n) => n.error);
  if (rota) throw new Paro(`el fichero ${rota.ruta} no se puede leer (${rota.error}): arréglalo (casi siempre es un texto del frontmatter sin comillas simples) y repite «${orden}»`);
  const de = (lang) => noticias.filter((n) => n.lang === lang && n.datos?.translationKey === key);
  // Una versión por idioma de la web, ni más ni menos: la noticia sale en los 8 a la vez.
  const versiones = Object.fromEntries(IDIOMAS.map((lang) => [lang, de(lang)]));
  const mal = IDIOMAS.filter((lang) => versiones[lang].length !== 1);
  if (mal.length) {
    const detalle = mal.map((lang) => `${lang}/: ${versiones[lang].length}`).join(', ');
    throw new Paro(`con \`translationKey: ${key}\` tiene que haber exactamente un fichero en cada carpeta de idioma (${IDIOMAS.join(', ')}) y no lo hay en ${detalle}. Traduce la noticia a los idiomas que faltan (mismo translationKey) y repite «${orden}»`);
  }
  const es = versiones.es;
  const foto = `src/assets/news/${key}.jpg`;
  if (!existe(foto)) throw new Paro(`falta la foto ${foto}: guárdala con «npm run noticias -- foto guardar "File:…" ${key}»`);
  const ficheros = [...IDIOMAS.map((lang) => versiones[lang][0].ruta), foto];
  const rama = `noticia/${key}`;
  const titulo = `noticia: ${es[0].datos.title}`;
  const urls = Object.fromEntries(IDIOMAS.map((lang) => [lang, `${sitio}${rutaNoticia(lang, versiones[lang][0].slug)}`]));
  // ES y EN primero (como siempre); detrás, los otros seis idiomas.
  const lineaUrls = ['es', 'en', ...IDIOMAS.filter((l) => l !== 'es' && l !== 'en')].map((l) => urls[l]).join(' ');

  // --- GitHub es la referencia ---
  const remoto = exige(git('remote', 'get-url', 'github'), 'no existe el remoto `github` en este repo: avisa a Saf');
  const repo = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(remoto)?.[1];
  if (!repo) throw new Paro(`el remoto \`github\` no apunta a GitHub (${remoto}): avisa a Saf`);
  const gh = (...a) => x('gh', [...a, '-R', repo]);
  paso('consulto main en GitHub');
  exige(git('fetch', 'github', 'main'), `no se pudo consultar GitHub (git fetch github main): revisa la red y repite «${orden}»`);

  // --- ¿Ya está en main? ---
  const enMain = git('grep', '-l', '-E', `^translationKey:[[:space:]]*['"]?${key}['"]?[[:space:]]*$`, 'github/main', '--', 'src/content/news').out.trim();
  const yaEnMain = enMain.length > 0;
  let pr = null;
  let commit = null;

  if (yaEnMain) {
    const igual = (f) => {
      const enGithub = git('rev-parse', '--verify', '--quiet', `github/main:${f}`);
      return enGithub.ok && enGithub.out.trim() === git('hash-object', '--', f).out.trim();
    };
    if (!ficheros.every(igual)) {
      throw new Paro(`el translationKey «${key}» ya está publicado en main y tus ficheros son distintos: una noticia nueva necesita otro translationKey (y no se retoca una publicada con esta orden)`);
    }
    paso('esta noticia ya está fusionada en main: sólo verifico que está publicada');
    commit = git('log', '-1', '--format=%H', 'github/main', '--', es[0].ruta).out.trim() || null;
  } else {
    // --- Rama ---
    const actual = exige(git('rev-parse', '--abbrev-ref', 'HEAD'), 'no se pudo saber en qué rama estás');
    if (actual === 'main') {
      const delante = Number(git('rev-list', '--count', 'github/main..main').out.trim());
      if (delante > 0) throw new Paro(`tu \`main\` local tiene ${delante} commit(s) que no están en GitHub: nunca se trabaja en main. No sigas y avisa a Saf`);
      exige(git('merge', '--ff-only', 'github/main'), 'no se pudo poner `main` al día con GitHub (git merge --ff-only github/main): mira el error de arriba');
      if (git('rev-parse', '--verify', '--quiet', `refs/heads/${rama}`).ok) exige(git('checkout', rama), `no se pudo cambiar a la rama ${rama} que ya existía: mira el error de arriba`);
      else exige(git('checkout', '-b', rama), `no se pudo crear la rama ${rama}`);
      paso(`rama ${rama}`);
    } else if (actual !== rama) {
      throw new Paro(`estás en la rama «${actual}» y esta noticia va en «${rama}»: ejecuta «git checkout main» y repite «${orden}»`);
    }

    // --- Comprobaciones (se saltan si esto mismo ya está subido tal cual) ---
    const pendiente = git('status', '--porcelain', '--', ...ficheros).out.trim().length > 0;
    const cabeza = git('rev-parse', 'HEAD').out.trim();
    const subida = git('ls-remote', 'github', `refs/heads/${rama}`).out.trim().split(/\s+/)[0];
    if (pendiente || subida !== cabeza) {
      for (const [cmd, args] of COMPROBACIONES) {
        const nombre = `${cmd} ${args.join(' ')}`;
        paso(`${nombre} …`);
        const r = x(cmd, args);
        // De `comprobar` sólo interesan los ERROR (los avisos de noticias antiguas los tapan).
        const errores = r.out.split('\n').filter((l) => /^MAL |^\s+ERROR /.test(l)).join('\n');
        if (!r.ok) throw new Paro(`falla «${nombre}»: arregla los errores que salen arriba y repite «${orden}»`, (args.includes('comprobar') && errores) || cola(r.out));
      }
    } else paso('la rama ya estaba subida tal cual: no repito las comprobaciones locales');

    // --- Commit: sólo los ficheros de esta noticia ---
    if (pendiente) {
      exige(git('add', '--', ...ficheros), 'no se pudieron preparar los ficheros de la noticia (git add)');
      exige(git('-c', 'user.name=Robezzno', '-c', 'user.email=robezzno@gmail.com', 'commit', '-m', titulo, '--', ...ficheros), 'no se pudo hacer el commit de la noticia');
      paso(`commit «${titulo}»`);
    }
    const cambiados = git('diff', '--name-only', 'github/main...HEAD').out.trim().split('\n').filter(Boolean);
    if (!cambiados.length) throw new Paro(`la rama ${rama} no tiene ningún cambio respecto a main: no hay nada que publicar`);
    const ajenos = cambiados.filter((f) => !ficheros.includes(f));
    if (ajenos.length) throw new Paro(`la rama ${rama} lleva ficheros que no son de esta noticia (${ajenos.join(', ')}): un PR de noticia sólo lleva sus ${ficheros.length} ficheros (uno por idioma y la foto). Quítalos de la rama y repite «${orden}»`);

    if (ensayo) {
      log(`· ENSAYO: aquí se haría git push -u github ${rama}, PR a main, espera del CI, fusión, espera del despliegue y verificación de las ${IDIOMAS.length} URL (${lineaUrls})`);
      return { publicada: false, linea: `NO PUBLICADA: ensayo correcto (--ensayo), no se ha subido nada. Para publicar de verdad: ${orden}` };
    }

    // --- Subir y PR ---
    paso(`git push -u github ${rama}`);
    exige(git('push', '-u', 'github', rama), `no se pudo subir la rama (git push -u github ${rama}): mira el error de arriba y repite «${orden}»`);
    const lista = JSON.parse(exige(gh('pr', 'list', '--head', rama, '--state', 'all', '--json', 'number,state'), 'no se pudo consultar los PR en GitHub (gh pr list): revisa `gh auth status`') || '[]');
    pr = lista.find((p) => p.state === 'OPEN')?.number ?? null;
    if (pr) paso(`el PR #${pr} ya existía: lo retomo`);
    else {
      const cuerpo = join(tmpdir(), `noticia-${key}-pr.md`);
      writeFileSync(cuerpo, `Fuente: ${es[0].datos.source?.url ?? '(sin fuente)'}\n`);
      const salida = exige(gh('pr', 'create', '--base', 'main', '--head', rama, '--title', titulo, '--body-file', cuerpo), `no se pudo abrir el PR (gh pr create): mira el error de arriba y repite «${orden}»`);
      pr = Number(/\/pull\/(\d+)/.exec(salida)?.[1]);
      if (!pr) throw new Paro(`se abrió el PR pero no se pudo leer su número: repite «${orden}»`, salida);
      paso(`PR #${pr} abierto`);
    }

    // --- CI ---
    paso(`espero al CI del PR #${pr} (gh pr checks ${pr} --watch)`);
    for (let intento = 1; ; intento += 1) {
      const r = gh('pr', 'checks', String(pr), '--watch', '--interval', '10');
      if (r.ok) break;
      // Recién abierto el PR, GitHub tarda unos segundos en registrar los checks.
      if (/no checks reported/i.test(r.out) && intento < 12) {
        await espera(10000);
        continue;
      }
      throw new Paro(`el CI del PR #${pr} no está en verde: mira el fallo con «gh pr checks ${pr}» y «gh run view --log-failed», arréglalo en los ficheros y repite «${orden}». No fusiones en rojo`, cola(r.out));
    }

    // --- Fusionar ---
    paso(`fusiono el PR #${pr} (squash)`);
    exige(gh('pr', 'merge', String(pr), '--squash', '--delete-branch'), `no se pudo fusionar el PR #${pr}: mira el error de arriba y repite «${orden}»`);
    commit = gh('pr', 'view', String(pr), '--json', 'mergeCommit', '--jq', '.mergeCommit.oid').out.trim() || null;
  }

  // --- Despliegue: se espera al run de `deploy.yml` de ese commit ---
  const recien = !yaEnMain;
  let run = null;
  for (let intento = 1; commit && intento <= (recien ? 24 : 1); intento += 1) {
    const r = gh('run', 'list', '--workflow', 'deploy.yml', '--branch', 'main', '--commit', commit, '--limit', '1', '--json', 'databaseId,status,conclusion');
    try {
      run = JSON.parse(r.out || '[]')[0] ?? null;
    } catch {
      run = null;
    }
    if (run || intento === (recien ? 24 : 1)) break;
    await espera(5000);
  }
  if (run && run.status !== 'completed') {
    paso(`espero al despliegue (gh run watch ${run.databaseId})`);
    const r = gh('run', 'watch', String(run.databaseId), '--exit-status', '--interval', '10');
    if (!r.ok) log(`· aviso: el despliegue ${run.databaseId} no acabó bien; compruebo la web igualmente`);
  } else if (!run) log('· aviso: no encuentro el despliegue de ese commit; compruebo la web igualmente');

  // --- Verificar en producción (lo que manda es lo que sirve la web) ---
  let fallo = '';
  for (let intento = 1; intento <= (recien ? 18 : 3); intento += 1) {
    const sello = `?v=${Date.now()}`;
    const [l, ...paginas] = await Promise.all([web(`${sitio}/noticias/${sello}`), ...IDIOMAS.map((lang) => web(urls[lang] + sello))]);
    const enListado = l.status === 200 && l.texto.includes(`/noticias/${es[0].slug}/`);
    const caidas = IDIOMAS.filter((lang, i) => paginas[i].status !== 200);
    if (!caidas.length && enListado) {
      fallo = '';
      break;
    }
    const estado = (lang) => `${lang.toUpperCase()} ${paginas[IDIOMAS.indexOf(lang)].status}`;
    fallo = `${['es', 'en', ...caidas.filter((x) => x !== 'es' && x !== 'en')].map(estado).join(', ')}, listado ${enListado ? 'sí' : 'no'}`;
    if (intento < (recien ? 18 : 3)) await espera(10000);
  }
  if (fallo) {
    throw new Paro(`está fusionada en main${pr ? ` (PR #${pr})` : ''} pero la web todavía no la muestra (${fallo}). Espera unos minutos y repite «${orden}»: sólo volverá a verificar. Si sigue igual, mira «gh run list --workflow deploy.yml» y avisa`);
  }
  paso(`en producción: las ${IDIOMAS.length} versiones responden 200 y sale en el listado`);

  // --- IndexNow: avisar a buscadores ---
  try {
    const idx = x('~/bin/indexnow', [sitio]);
    if (idx.ok) paso(`IndexNow: ${idx.out.trim().split('\\n').pop()}`);
    else log(`· aviso IndexNow: ${idx.out.trim().split('\\n').pop()}`);
  } catch {
    log('· aviso IndexNow: no se pudo ejecutar');
  }

  // --- Verificación completa con verificar-web (sin afiliado) ---
  const urlEs = urls.es;
  const vw = x('~/bin/verificar-web', ['noticia', urlEs, '--sin-afiliado']);
  if (!vw.ok) {
    throw new Paro('verificar-web noticia falló: la noticia no está completa para buscadores', vw.out.trim());
  }
  paso('verificar-web noticia: COMPLETA');

  // --- Dejar `main` local y Gitea al día ---
  if (ensayo) return { publicada: true, linea: `PUBLICADA: ${lineaUrls}` };
  const aviso = (r, texto) => {
    if (!r.ok) log(`· AVISO (la noticia SÍ está publicada): ${texto}\n${cola(r.out, 8)}`);
    return r.ok;
  };
  if (aviso(git('checkout', 'main'), 'no se pudo volver a main; hazlo a mano: git checkout main && git pull --ff-only github main && git push origin main')
    && aviso(git('pull', '--ff-only', 'github', 'main'), 'no se pudo actualizar main desde GitHub (git pull --ff-only github main)')) {
    if (git('rev-parse', 'main').out.trim() !== git('rev-parse', 'github/main').out.trim()) log('· AVISO (la noticia SÍ está publicada): `main` local no coincide con GitHub; no subo nada a Gitea. Avisa a Saf');
    else if (aviso(git('push', 'origin', 'main'), 'no se pudo dejar Gitea al día (git push origin main)')) paso('main al día en local y en Gitea');
    if (git('rev-parse', '--verify', '--quiet', `refs/heads/${rama}`).ok) git('branch', '-D', rama);
  }
  return { publicada: true, linea: `PUBLICADA: ${lineaUrls}` };
}
