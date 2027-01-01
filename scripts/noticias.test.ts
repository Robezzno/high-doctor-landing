import { describe, expect, it } from 'vitest';

import { APARTADOS, BASE_BLOG, IDIOMAS, avisosDeFuente, camposSinComillas, claveFuente, comprobarConjunto, comprobarNoticia, leerNoticia, parecido, plegarTitulo, queToca, tituloCommons } from './noticias-lib.mjs';
import { Paro, publicar } from './noticias-publicar.mjs';
import { NEWS_LANGS, NEWS_ROUTES } from '../src/lib/news/schema';

const CUERPO = `Entrada de la noticia con el dato principal y quién lo firma.

## Qué se hizo

${'Explicación del método con palabras sencillas. '.repeat(14)}

## Qué descubrió

${'Resultado contado con su cifra y su unidad. '.repeat(14)}

## Cómo leerlo

${'Límites del estudio dichos con honestidad. '.repeat(10)}

> Una frase destacada que resume la idea.

## Por qué nos parece relevante

${'Motivo por el que le importa al lector. '.repeat(8)}

Esta noticia es divulgación, no consejo médico. Fuente: Autor A. y cols., *Revista*, 2026 ([doi:10.1000/ejemplo](https://doi.org/10.1000/ejemplo)).
`;

const FRONT = `title: 'El CBD alivia el dolor en un ensayo con placebo'
summary: 'Un ensayo con 120 pacientes ve menos dolor con CBD que con placebo a las ocho semanas.'
date: 2026-11-28
lang: es
translationKey: cbd-pain-trial
category: salud
tema: dolor-neuropatico
angulo: ensayo-clinico
source:
  name: 'Revista de Ejemplo'
  url: 'https://doi.org/10.1000/ejemplo'
cover: '../../../assets/news/cbd-pain-trial.jpg'
coverAlt: 'Investigadora en un laboratorio'
coverCredit:
  autor: 'Ana Autora'
  licencia: 'CC BY 4.0'
  url: 'https://commons.wikimedia.org/wiki/File:Ejemplo.jpg'
author: bot
instagram: 'off'
instagramHook: 'CBD y dolor: lo que vio un ensayo con placebo'
grafico:
  cifra: '120'
  etiqueta: 'pacientes en un ensayo de CBD frente a placebo'
  datos:
    - texto: 'Menos dolor con CBD que con placebo'`;

function noticia(cambios: (front: string) => string = (f) => f, cuerpo = CUERPO, lang = 'es', slug = 'cbd-alivia-dolor-ensayo') {
  const leida = leerNoticia(`---\n${cambios(FRONT)}\n---\n\n${cuerpo}`);
  return { lang, slug, nueva: true, ...leida };
}

function noticiaF(front: string, cuerpo: string, lang = 'es', slug = 'test-ley') {
  const leida = leerNoticia(`---\n${front}\n---\n\n${cuerpo}`);
  return { lang, slug, nueva: true, ...leida };
}

const errores = (n: ReturnType<typeof noticia>) => comprobarNoticia(n, { nueva: true, hoy: '2026-11-28' }).errores;

describe('comprobar una noticia', () => {
  it('acepta una noticia bien hecha', () => {
    expect(errores(noticia())).toEqual([]);
  });

  it('detecta el YAML roto por dos puntos sin comillas (rompió el despliegue)', () => {
    const rota = leerNoticia('---\ntitle: CBD y sueño: qué dice un ensayo\n---\n\nTexto');
    expect(rota.error).toMatch(/YAML inválido/);
  });

  it('exige comillas en los textos del frontmatter aunque el YAML sea válido', () => {
    expect(camposSinComillas("title: Hola\nsummary: 'bien'\ninstagram: off\ndate: 2026-11-28")).toEqual(['title', 'instagram']);
    expect(errores(noticia((f) => f.replace("instagram: 'off'", 'instagram: off'))).join()).toMatch(/sin comillas/);
  });

  it('rechaza una noticia sin foto o con la ruta de la foto mal', () => {
    expect(errores(noticia((f) => f.replace(/^cover: .*\n/m, ''))).join()).toMatch(/falta `cover`/);
    expect(errores(noticia((f) => f.replace('cbd-pain-trial.jpg', 'otra.jpg'))).join()).toMatch(/`cover` debe ser exactamente/);
  });

  it('rechaza licencias no libres y créditos que no son de Wikimedia Commons', () => {
    expect(errores(noticia((f) => f.replace('CC BY 4.0', 'CC BY-NC 4.0'))).join()).toMatch(/licencia de la foto no admitida/);
    expect(errores(noticia((f) => f.replace('https://commons.wikimedia.org/wiki/File:Ejemplo.jpg', 'https://unsplash.com/x'))).join()).toMatch(/Wikimedia Commons/);
  });

  it('rechaza fechas futuras', () => {
    expect(errores(noticia((f) => f.replace('2026-11-28', '2026-11-29'))).join()).toMatch(/futuro/);
  });

  it('rechaza promesas y consejos médicos', () => {
    expect(errores(noticia(undefined, CUERPO.replace('Entrada de la noticia', 'Deberías probar el CBD. Entrada'))).join()).toMatch(/frase prohibida/);
    expect(errores(noticia(undefined, CUERPO.replace('Entrada de la noticia', 'Un remedio milagroso. Entrada'))).join()).toMatch(/milagros/);
  });

  it('rechaza titulares «en negativo» (línea editorial)', () => {
    expect(errores(noticia((f) => f.replace('El CBD alivia el dolor', 'El CBD no mejora el dolor'))).join()).toMatch(/en negativo/);
  });

  it('rechaza enlaces de afiliado o con seguimiento', () => {
    const conAfiliado = CUERPO.replace('Entrada de la noticia', '[Un libro](https://www.amazon.es/dp/123?tag=hd-21) y la entrada');
    expect(errores(noticia(undefined, conAfiliado)).join()).toMatch(/afiliado/);
  });

  it('exige la estructura fija, la cautela final y el enlace a la fuente', () => {
    expect(errores(noticia(undefined, CUERPO.replace('## Cómo leerlo', '## Contexto'))).join()).toMatch(/apartados fijos/);
    expect(errores(noticia(undefined, CUERPO.replace('no consejo médico', 'nada más'))).join()).toMatch(/cautela/);
    expect(errores(noticia(undefined, CUERPO.replace('https://doi.org/10.1000/ejemplo', 'https://doi.org/10.1000/otro'))).join()).toMatch(/no enlaza la fuente/);
  });

  it('exige tema y ángulo', () => {
    expect(errores(noticia((f) => f.replace(/^tema: .*\n/m, '').replace(/^angulo: .*\n/m, ''))).join()).toMatch(/falta `tema`.*falta `angulo`/s);
  });

  it('a un borrador sólo le pide que no rompa el build', () => {
    expect(errores(noticia((f) => `${f.replace(/^cover: .*\n/m, '')}\ndraft: true`, 'Corto.'))).toEqual([]);
  });
});

describe('comprobar el conjunto', () => {
  const vieja = (slug: string, tema: string, angulo: string, fecha: string, extra = '') => ({
    ...noticia((f) => f.replace('dolor-neuropatico', tema).replace('ensayo-clinico', angulo).replace('2026-11-28', fecha)
      .replace('cbd-pain-trial', slug).replace('cbd-pain-trial', slug).replace('10.1000/ejemplo', `10.1000/${slug}`)
      .replace('El CBD alivia el dolor en un ensayo con placebo', `Titular distinto sobre ${slug.replace(/-/g, ' ')}`) + extra, CUERPO, 'es', slug),
    nueva: false,
  });
  const traducciones = (n: ReturnType<typeof noticia>) =>
    IDIOMAS.filter((l) => l !== 'es').map((lang) => ({ ...n, lang, slug: `${n.slug}-${lang}`, datos: { ...n.datos, lang } }));
  const conPares = (lista: ReturnType<typeof noticia>[]) => lista.flatMap((n) => [n, ...traducciones(n)]);

  it('pide la noticia en los 8 idiomas y dice cuáles faltan', () => {
    const r = comprobarConjunto([noticia()]);
    expect(r.get('es/cbd-alivia-dolor-ensayo')?.join()).toMatch(/faltan las versiones en `en\/`, `de\/`, `fr\/`, `it\/`, `pt\/`, `nl\/`, `pl\/`/);
    const sinPolaco = conPares([noticia()]).filter((n) => n.lang !== 'pl');
    expect(comprobarConjunto(sinPolaco).get('es/cbd-alivia-dolor-ensayo')?.join()).toMatch(/faltan las versiones en `pl\/`/);
    expect(comprobarConjunto(conPares([noticia()])).size).toBe(0);
  });

  it('exige los mismos datos (fecha, categoría, foto, fuente) en cada idioma', () => {
    const [es, ...resto] = conPares([noticia()]);
    const otraFecha = resto.map((n) => (n.lang === 'de' ? { ...n, datos: { ...n.datos, date: '2026-11-27' } } : n));
    expect(comprobarConjunto([es, ...otraFecha]).get('de/cbd-alivia-dolor-ensayo-de')?.join()).toMatch(/`date` no coincide con la versión en `es\/`/);
  });

  it('los idiomas y las rutas coinciden con los de la web', () => {
    expect(IDIOMAS).toEqual([...NEWS_LANGS]);
    expect(BASE_BLOG).toEqual(Object.fromEntries(NEWS_LANGS.map((l) => [l, NEWS_ROUTES[l].base])));
    expect(Object.keys(APARTADOS).sort()).toEqual([...IDIOMAS].sort());
  });

  it('no deja repetir un tema reciente sin otra perspectiva declarada', () => {
    const anteriores = [vieja('otra-uno', 'dolor-neuropatico', 'revision', '2026-11-20'), vieja('otra-dos', 'sueno', 'guia', '2026-11-10')];
    const repetida = comprobarConjunto(conPares([noticia(), ...anteriores]));
    expect(repetida.get('es/cbd-alivia-dolor-ensayo')?.join()).toMatch(/tema repetido/);
    const conPerspectiva = noticia((f) => `${f}\nperspectiva: 'Primer ensayo con placebo: antes sólo había una revisión general'`);
    expect(comprobarConjunto(conPares([conPerspectiva, ...anteriores])).get('es/cbd-alivia-dolor-ensayo')).toBeUndefined();
  });

  it('no deja publicar tres veces seguidas el mismo ángulo', () => {
    const anteriores = [vieja('otra-uno', 'ansiedad', 'ensayo-clinico', '2026-11-20'), vieja('otra-dos', 'sueno', 'ensayo-clinico', '2026-11-10')];
    expect(comprobarConjunto(conPares([noticia(), ...anteriores])).get('es/cbd-alivia-dolor-ensayo')?.join()).toMatch(/ángulo repetido/);
  });

  it('detecta duplicados por fuente y por titular', () => {
    const mismaFuente = { ...vieja('otra-uno', 'ansiedad', 'guia', '2026-11-20'), datos: { ...vieja('otra-uno', 'ansiedad', 'guia', '2026-11-20').datos, source: { name: 'x', url: 'https://doi.org/10.1000/ejemplo/' } } };
    expect(comprobarConjunto(conPares([noticia(), mismaFuente])).get('es/cbd-alivia-dolor-ensayo')?.join()).toMatch(/duplicada: la misma fuente/);
    expect(parecido('El CBD alivia el dolor en un ensayo con placebo', 'Un ensayo con placebo: el CBD alivia el dolor')).toBeGreaterThanOrEqual(0.6);
  });

  it('dice qué toca: temas vetados y ángulo recomendado', () => {
    const q = queToca([vieja('a-uno', 'sueno', 'guia', '2026-11-20'), vieja('a-dos', 'ansiedad', 'guia', '2026-11-10')]);
    expect(q.temasVetados).toEqual(['sueno', 'ansiedad']);
    expect(q.anguloVetado).toBe('guia');
    expect(q.anguloSugerido).not.toBe('guia');
  });
});

describe('foto: título de Wikimedia Commons', () => {
  it('acepta el título, la URL de la página y la URL del fichero', () => {
    const t = 'File:Precision pipetting in biology research.jpg';
    expect(tituloCommons(t)).toBe(t);
    expect(tituloCommons('Precision pipetting in biology research.jpg')).toBe(t);
    expect(tituloCommons('https://commons.wikimedia.org/wiki/File:Precision_pipetting_in_biology_research.jpg')).toBe(t);
    expect(tituloCommons('https://commons.wikimedia.org/w/index.php?title=File:Precision_pipetting_in_biology_research.jpg&action=info')).toBe(t);
    expect(tituloCommons('https://es.wikipedia.org/wiki/Pipeta#/media/Archivo:Precision_pipetting_in_biology_research.jpg')).toBe(t);
    expect(tituloCommons('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Precision_pipetting_in_biology_research.jpg/1600px-Precision_pipetting_in_biology_research.jpg')).toBe(t);
  });

  it('descodifica las comillas tipográficas de la URL', () => {
    expect(tituloCommons('https://commons.wikimedia.org/wiki/File:%E2%80%9CThe_Lab%E2%80%9D_(180431947).jpg')).toBe('File:“The Lab” (180431947).jpg');
    expect(tituloCommons('https://commons.wikimedia.org/wiki/File:Thomas_Edison%E2%80%99s_Laboratory_in_Fort_Myers.jpg')).toBe('File:Thomas Edison’s Laboratory in Fort Myers.jpg');
  });

  it('compara títulos sin que importe el tipo de comillas', () => {
    expect(plegarTitulo('File:“The Lab” (180431947).jpg')).toBe(plegarTitulo('File:"The Lab" (180431947).jpg'));
    expect(plegarTitulo('File:Thomas Edison’s Laboratory.jpg')).toBe(plegarTitulo("File:Thomas_Edison's laboratory.jpg"));
    expect(plegarTitulo('File:The Lab.jpg')).not.toBe(plegarTitulo('File:The Labs.jpg'));
  });
});

describe('lista: avisar de una fuente ya usada', () => {
  const ultimas = [
    { slug: 'fibromialgia', datos: { source: { url: 'https://doi.org/10.1007/s10067-025-07846-6' } } },
    { slug: 'ucla', datos: { source: { url: 'https://www.uclahealth.org/news/release/study-challenges-belief' } } },
    { slug: 'ensayo-registrado', datos: { source: { url: 'https://clinicaltrials.gov/study/NCT01234567' } } },
  ];

  it('saca dominio, DOI y registro de la URL', () => {
    expect(claveFuente('https://dx.doi.org/10.1007/S10067-025-07846-6/')).toEqual({ dominio: 'doi.org', doi: '10.1007/s10067-025-07846-6', registro: null });
    expect(claveFuente('https://link.springer.com/article/10.1007/s10067-025-07846-6?utm=x').doi).toBe('10.1007/s10067-025-07846-6');
    expect(claveFuente('https://www.clinicaltrials.gov/study/nct01234567').registro).toBe('NCT01234567');
  });

  it('avisa del mismo DOI aunque la URL sea la de la revista, y del mismo registro', () => {
    expect(avisosDeFuente('https://link.springer.com/article/10.1007/s10067-025-07846-6', ultimas).join()).toMatch(/MISMA FUENTE que «fibromialgia»/);
    expect(avisosDeFuente('https://www.isrctn.com/NCT01234567', ultimas).join()).toMatch(/MISMO REGISTRO que «ensayo-registrado»/);
    expect(avisosDeFuente('https://www.uclahealth.org/news/release/otra-nota', ultimas).join()).toMatch(/mismo sitio que «ucla»/);
  });

  it('no avisa de otro estudio de la misma editorial ni de fuentes fuera de las 6 últimas', () => {
    expect(avisosDeFuente('https://doi.org/10.1007/s00213-026-01234-5', ultimas)).toEqual([]);
    const relleno = Array.from({ length: 6 }, (_, i) => ({ slug: `n${i}`, datos: { source: { url: `https://doi.org/10.1000/n${i}` } } }));
    expect(avisosDeFuente('https://doi.org/10.1007/s10067-025-07846-6', [...relleno, ...ultimas])).toEqual([]);
  });
});

describe('publicar una noticia de un tirón', () => {
  const KEY = 'cbd-pain-trial';
  const SLUGS: Record<string, string> = {
    en: 'cbd-eases-pain', es: 'cbd-alivia-dolor', de: 'cbd-lindert-schmerz', fr: 'cbd-soulage-douleur',
    it: 'cbd-allevia-dolore', pt: 'cbd-alivia-dor', nl: 'cbd-verlicht-pijn', pl: 'cbd-lagodzi-bol',
  };
  const FICHEROS = [...IDIOMAS.map((l) => `src/content/news/${l}/${SLUGS[l]}.md`), `src/assets/news/${KEY}.jpg`];
  const noticias = IDIOMAS.map((lang, i) => ({
    lang, slug: SLUGS[lang], ruta: FICHEROS[i],
    datos: { translationKey: KEY, title: lang === 'es' ? 'El CBD alivia el dolor' : `CBD ${lang}`, source: { url: 'https://doi.org/10.1000/ejemplo' } },
  }));
  const URLS = (['es', 'en', 'de', 'fr', 'it', 'pt', 'nl', 'pl'] as const).map((l) => `https://highdoctor.foundation${BASE_BLOG[l]}${SLUGS[l]}/`).join(' ');

  /** Repo y GitHub de mentira: responde a cada orden según `e` y apunta todo lo que se ejecuta. */
  function mundo(e: Record<string, unknown> = {}) {
    const m = {
      rama: 'main', ramaLocal: false, enMain: false, igualQueMain: true, pendiente: true, subida: '', prs: [] as { number: number; state: string }[],
      falla: '', checks: [] as string[], web: 200, ordenes: [] as string[], ...e,
    };
    const ok = (out = '') => ({ ok: true, out });
    const x = (cmd: string, args: string[]) => {
      const o = `${cmd} ${args.join(' ')}`.replace(' -R Robezzno/high-doctor-landing', '');
      m.ordenes.push(o);
      if (m.falla && o.startsWith(m.falla)) return { ok: false, out: 'salida del fallo' };
      if (o === 'git remote get-url github') return ok('https://github.com/Robezzno/high-doctor-landing.git');
      if (o.startsWith('git grep')) return m.enMain ? ok(`github/main:${FICHEROS[0]}\ngithub/main:${FICHEROS[1]}`) : { ok: false, out: '' };
      if (o.startsWith('git rev-parse --verify --quiet github/main:')) return ok('aaa');
      if (o.startsWith('git hash-object')) return ok(m.igualQueMain ? 'aaa' : 'bbb');
      if (o === 'git rev-parse --abbrev-ref HEAD') return ok(m.rama);
      if (o === 'git rev-list --count github/main..main') return ok('0');
      if (o.startsWith('git rev-parse --verify --quiet refs/heads/')) return { ok: m.ramaLocal, out: '' };
      if (o.startsWith('git checkout')) { m.rama = args[args.length - 1]; return ok(); }
      if (o.startsWith('git status --porcelain')) return ok(m.pendiente ? `?? ${FICHEROS.join('\n?? ')}` : '');
      if (o === 'git rev-parse HEAD') return ok('c0ffee');
      if (o.startsWith('git ls-remote')) return ok(m.subida ? `${m.subida}\trefs/heads/noticia/${KEY}` : '');
      if (o.includes(' commit -m ')) { m.pendiente = false; return ok(); }
      if (o === 'git diff --name-only github/main...HEAD') return ok(FICHEROS.join('\n'));
      if (o.startsWith('gh pr list')) return ok(JSON.stringify(m.prs));
      if (o.startsWith('gh pr create')) return ok('https://github.com/Robezzno/high-doctor-landing/pull/8');
      if (o.startsWith('gh pr checks')) { const r = m.checks.shift(); return r ? { ok: false, out: r } : ok(); }
      if (o.startsWith('gh pr view')) return ok('f00d');
      if (o.startsWith('gh run list')) return ok('[{"databaseId":99,"status":"in_progress","conclusion":null}]');
      if (o.startsWith('git log -1')) return ok('f00d');
      if (o === 'git rev-parse main' || o === 'git rev-parse github/main') return ok('f00d');
      return ok();
    };
    const web = async (url: string) => ({ status: m.web as number, texto: url.includes('/noticias/?') ? '<a href="/noticias/cbd-alivia-dolor/">' : '' });
    const lanzar = (ensayo = false) => publicar({ key: KEY, ensayo, noticias, existe: () => true, x, web, log: () => {}, espera: async () => {} });
    const hizo = (trozo: string) => m.ordenes.some((o) => o.includes(trozo));
    return { m, lanzar, hizo };
  }

  it('hace todo el camino, en orden, y acaba en PUBLICADA', async () => {
    const { m, lanzar } = mundo();
    const r = await lanzar();
    expect(r.linea).toBe(`PUBLICADA: ${URLS}`);
    const pasos = [
      'git fetch github main', `git checkout -b noticia/${KEY}`, 'npm run noticias -- comprobar', 'npm run check', 'npm test', 'npm run build',
      `git add -- ${FICHEROS.join(' ')}`, 'git -c user.name=Robezzno -c user.email=robezzno@gmail.com commit -m noticia: El CBD alivia el dolor',
      `git push -u github noticia/${KEY}`, `gh pr create --base main --head noticia/${KEY}`, 'gh pr checks 8 --watch', 'gh pr merge 8 --squash --delete-branch',
      'gh run watch 99 --exit-status', 'git checkout main', 'git pull --ff-only github main', 'git push origin main',
    ];
    const posiciones = pasos.map((p) => m.ordenes.findIndex((o) => o.startsWith(p)));
    expect(posiciones.every((p) => p >= 0), `falta algún paso: ${posiciones}`).toBe(true);
    expect(posiciones).toEqual([...posiciones].sort((a, b) => a - b));
    // El commit lleva SÓLO los ficheros de la noticia.
    expect(m.ordenes.find((o) => o.includes(' commit -m '))).toMatch(new RegExp(`-- ${FICHEROS.join(' ')}$`));
  });

  it('con --ensayo no sube, no abre PR y no dice que esté publicada', async () => {
    const { lanzar, hizo } = mundo();
    const r = await lanzar(true);
    expect(r.publicada).toBe(false);
    expect(r.linea).toMatch(/^NO PUBLICADA: ensayo correcto/);
    expect(hizo('npm run build')).toBe(true);
    expect(hizo('git push') || hizo('gh pr') || hizo('gh run')).toBe(false);
  });

  it('para en la primera comprobación que falla, sin crear commit ni subir nada', async () => {
    const { lanzar, hizo } = mundo({ falla: 'npm run check' });
    const error = await lanzar().catch((e) => e);
    expect(error).toBeInstanceOf(Paro);
    expect(error.message).toMatch(/falla «npm run check»: arregla/);
    expect(error.detalle).toBe('salida del fallo');
    expect(hizo('npm test') || hizo(' commit ') || hizo('git push')).toBe(false);
  });

  it('aborta si el translationKey ya está en main con otro contenido', async () => {
    const { lanzar, hizo } = mundo({ enMain: true, igualQueMain: false });
    await expect(lanzar()).rejects.toThrow(/ya está publicado en main/);
    expect(hizo('npm') || hizo('git push') || hizo('gh pr')).toBe(false);
  });

  it('si se cortó después de fusionar, sólo verifica y deja Gitea al día', async () => {
    const { lanzar, hizo } = mundo({ enMain: true, rama: `noticia/${KEY}`, pendiente: false });
    expect((await lanzar()).publicada).toBe(true);
    expect(hizo('npm') || hizo('git push -u') || hizo('gh pr')).toBe(false);
    expect(hizo('git push origin main')).toBe(true);
  });

  it('si se cortó esperando al CI, retoma el PR abierto sin repetir comprobaciones ni commit', async () => {
    const { lanzar, hizo } = mundo({ rama: `noticia/${KEY}`, pendiente: false, subida: 'c0ffee', prs: [{ number: 5, state: 'CLOSED' }, { number: 7, state: 'OPEN' }] });
    expect((await lanzar()).publicada).toBe(true);
    expect(hizo('npm') || hizo(' commit ') || hizo('gh pr create')).toBe(false);
    expect(hizo('gh pr checks 7 --watch') && hizo('gh pr merge 7 --squash')).toBe(true);
  });

  it('espera a que GitHub registre los checks y no fusiona con el CI en rojo', async () => {
    const verde = mundo({ checks: ["no checks reported on the 'noticia/x' branch"] });
    expect((await verde.lanzar()).publicada).toBe(true);
    const rojo = mundo({ checks: ['build  fail'] });
    await expect(rojo.lanzar()).rejects.toThrow(/el CI del PR #8 no está en verde/);
    expect(rojo.hizo('gh pr merge')).toBe(false);
  });

  it('no dice PUBLICADA si la web no la sirve', async () => {
    const { lanzar } = mundo({ web: 404 });
    await expect(lanzar()).rejects.toThrow(/la web todavía no la muestra \(ES 404, EN 404, DE 404, FR 404, IT 404, PT 404, NL 404, PL 404, listado no\)/);
  });

  it('exige un fichero por idioma (los 8) y la foto', async () => {
    const base = { key: KEY, existe: () => true, x: () => ({ ok: true, out: '' }), web: async () => ({ status: 200, texto: '' }), log: () => {} };
    await expect(publicar({ ...base, noticias: noticias.filter((n) => n.lang === 'es' || n.lang === 'en') })).rejects.toThrow(/exactamente un fichero en cada carpeta de idioma .* no lo hay en de\/: 0, fr\/: 0, it\/: 0, pt\/: 0, nl\/: 0, pl\/: 0/);
    await expect(publicar({ ...base, noticias: [...noticias, { ...noticias[2], slug: 'otra', ruta: 'src/content/news/de/otra.md' }] })).rejects.toThrow(/no lo hay en de\/: 2/);
    await expect(publicar({ ...base, noticias, existe: () => false })).rejects.toThrow(/falta la foto/);
    await expect(publicar({ ...base, noticias, key: 'Con Mayúsculas' })).rejects.toThrow(/falta el translationKey/);
    await expect(publicar({ ...base, noticias: [...noticias, { lang: 'es', slug: 'rota', ruta: 'src/content/news/es/rota.md', error: 'YAML inválido: x', datos: {} }] })).rejects.toThrow(/rota\.md no se puede leer \(YAML inválido/);
  });
});

describe('nuevas reglas de contenido', () => {
  const FUENTE = 'https://doi.org/10.1000/ejemplo';

  // 2026-11-28 es sábado: la misma fecha y fuente que usa el FRONT principal.
  const CUERPO_LEY = `El proyecto de ley se debate en comisión.\n\n## Qué se hizo\n\n${'Se presentó un proyecto para regular el cannabis medicinal. '.repeat(14)}\n\n## Qué descubrió\n\n${'La comisión estudió el texto. '.repeat(14)}\n\n## Cómo leerlo\n\n${'La comisión estudió el acceso. '.repeat(10)}\n\n> Una frase destacada.\n\n## Por qué nos parece relevante\n\n${'Importa para el acceso. '.repeat(8)}\n\nEsta noticia es divulgación, no consejo médico. Fuente: [Asamblea Nacional](${FUENTE}).`;

  const erroresConHoy = (n: ReturnType<typeof noticia>, hoy: string) => comprobarNoticia(n, { nueva: true, hoy }).errores;

  it('rechaza palabras en inglés sueltas en español', () => {
    const n = noticia((f) => f.replace('El CBD alivia el dolor', 'La comisión estudia la reforma'), CUERPO_LEY.replace('comisión.', 'Podrían cultivate plantas. Los años showed avances.'), 'es', 'test-ley');
    expect(erroresConHoy(n, '2026-11-28').join()).toMatch(/cultivate/);
  });

  it('rechaza source.url de dominio de prensa', () => {
    const front = `title: 'La comisión estudia la reforma'\nsummary: 'La comisión estudia la reforma del cannabis medicinal.'\ndate: 2026-11-28\nlang: es\ntranslationKey: test-ley\ncategory: legislacion\ntema: cannabis-medicinal\nangulo: regulacion\nsource:\n  name: 'Prensa'\n  url: 'https://www.koreajoongangdaily.com/bill'\ncover: '../../../assets/news/test-ley.jpg'\ncoverAlt: 'Edificio del Parlamento'\ncoverCredit:\n  autor: 'Autor'\n  licencia: 'CC BY 4.0'\n  url: 'https://commons.wikimedia.org/wiki/File:Ejemplo.jpg'\nauthor: bot\ninstagram: 'off'\ninstagramHook: 'Ley de cannabis'\ngrafico:\n  cifra: '1'\n  etiqueta: 'proyecto de ley'\n  datos:\n    - texto: 'un proyecto'`;
    const n = noticiaF(front, CUERPO_LEY.replace(FUENTE, 'https://www.koreajoongangdaily.com/bill'), 'es', 'test-ley');
    expect(erroresConHoy(n, '2026-11-28').join()).toMatch(/dominio de prensa/);
  });

  it('rechaza sumario que dice aprobado pero el cuerpo solo menciona comisión', () => {
    const n = noticia((f) => f.replace('El CBD alivia el dolor', 'La comisión estudia la reforma').replace(/summary: .*/, "summary: 'El Parlamento aprueba la reforma del cannabis medicinal.'").replace('category: salud', 'category: legislacion'), CUERPO_LEY, 'es', 'test-ley');
    expect(erroresConHoy(n, '2026-11-28').join()).toMatch(/sumario dice que aprobó/);
  });

  it('rechaza día de la semana que no cuadra con la fecha (2026-11-28 es sábado)', () => {
    const n = noticia((f) => f.replace('El CBD alivia el dolor', 'La comisión estudia la reforma'), CUERPO_LEY.replace('comisión.', 'El martes se debate en comisión.'), 'es', 'test-ley');
    expect(erroresConHoy(n, '2026-11-28').join()).toMatch(/martes/);
  });

  it('pasa una noticia corregida (sin inglés, fuente oficial, sumario acorde, día correcto)', () => {
    const cuerpoOk = CUERPO_LEY.replace('comisión.', 'El sábado se debate en comisión.');
    const n = noticia((f) => f.replace('El CBD alivia el dolor', 'La comisión estudia la reforma').replace(/summary: .*/, "summary: 'La comisión estudia la reforma del cannabis medicinal.'"), cuerpoOk, 'es', 'test-ley');
    expect(erroresConHoy(n, '2026-11-28')).toEqual([]);
  });
});
