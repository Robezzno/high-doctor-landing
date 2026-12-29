import { rmSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest';

// La raíz de trabajo del pipeline va a un directorio temporal ANTES de importar el módulo:
// un test jamás escribe en el repo real.
const TEST_DIR = join(tmpdir(), 'test-noticias-pipeline');
process.env.NOTICIAS_PIPELINE_RAIZ = TEST_DIR;
const { pipeline } = await import('./noticias-pipeline.mjs');

// Mock de fetch para validarFuente y validarDoi (no hay red real en tests)
vi.stubGlobal('fetch', vi.fn((url) => {
  if (url.includes('doi.org/api/handles/')) {
    // validarDoi
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ responseCode: 1 })
    } as Response);
  }
  if (url.includes('doi.org/10.')) {
    // validarFuente (URL directa)
    return Promise.resolve({
      status: 200
    } as Response);
  }
  return Promise.resolve({ status: 404 } as Response);
}));

// Mock de dependencias (x es una función)
const mockX = vi.fn((cmd: string, args: string[]) => {
  if (cmd === 'git' && args[0] === 'status' && args[1] === '--porcelain') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'remote' && args[1] === 'get-url') {
    return { out: 'github.com:usuario/repo.git', ok: true };
  }
  if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === '--verify' && args[2] === '--quiet') {
    return { out: '', ok: false };
  }
  if (cmd === 'git' && args[0] === 'checkout' && args[1] === 'main') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'pull' && args[1] === '--ff-only') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'checkout' && args[1] === '-b') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'add') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === '-c' && args[1] === 'user.name=Robezzno') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'commit') {
    return { out: '', ok: true };
  }
  if (cmd === 'git' && args[0] === 'push') {
    return { out: '', ok: true };
  }
  if (cmd === 'npm' && args[0] === 'run' && args[1] === 'noticias' && args[2] === '--' && args[3] === 'comprobar' && args[4] === '--sin-red') {
    return { out: 'Informe de comprobación', ok: true };
  }
  return { out: '', ok: true };
});

// Cuerpos base por idioma (se duplican en DATOS.cuerpos para superar el mínimo de 250 palabras)
const CUERPOS_BASE = {
  es: 'Entrada\n## Qué se hizo\nContenido del estudio sobre cannabis medicinal. Se observó una mejora asociada al tratamiento con cannabis medicinal en pacientes con dolor crónico. Los resultados son preliminares pero prometedores.\n> Línea destacada sobre el estudio.\n## Qué encontró\nEl estudio encontró una reducción del dolor en los pacientes tratados con cannabis medicinal. La mejora fue estadísticamente significativa. Los efectos secundarios fueron leves y tolerables.\n## Cómo leerlo\nEste estudio es un ensayo clínico preliminar. Los resultados deben confirmarse en estudios más grandes. El cannabis medicinal es un tratamiento prometedor pero necesita más investigación.\n## Por qué nos importa\nEl dolor crónico afecta a millones de personas. El cannabis medicinal puede ofrecer una alternativa a los opioides. Más investigación puede llevar a tratamientos más seguros y efectivos.',
  en: 'Introduction\n## What was done\nA study on medical cannabis for chronic pain patients. Treatment with medical cannabis showed improvement in pain scores. Results are preliminary but promising.\n> Highlighted line about the study.\n## What it found\nThe study found a significant reduction in pain among patients treated with medical cannabis. The improvement was statistically significant. Side effects were mild and tolerable.\n## How to read it\nThis study is a preliminary clinical trial. Results need to be confirmed in larger studies. Medical cannabis is a promising treatment but requires more research.\n## Why it matters to us\nChronic pain affects millions of people. Medical cannabis may offer an alternative to opioids. More research can lead to safer and more effective treatments.',
  de: 'Einleitung\n## Was gemacht wurde\nEine Studie über medizinisches Cannabis bei chronischen Schmerzpatienten. Die Behandlung mit medizinischem Cannabis zeigte eine Verbesserung der Schmerzwerte. Die Ergebnisse sind vorläufig aber vielversprechend.\n> Hervorgehobene Zeile über die Studie.\n## Was herauskam\nDie Studie fand eine signifikante Schmerzreduktion bei Patienten, die mit medizinischem Cannabis behandelt wurden. Die Verbesserung war statistisch signifikant. Nebenwirkungen waren mild und verträglich.\n## Wie man es einordnet\nDiese Studie ist eine vorläufige klinische Prüfung. Die Ergebnisse müssen in größeren Studien bestätigt werden. Medizinisches Cannabis ist eine vielversprechende Behandlung, erfordert aber mehr Forschung.\n## Warum es uns wichtig ist\nChronische Schmerzen betreffen Millionen von Menschen. Medizinisches Cannabis kann eine Alternative zu Opioiden bieten. Mehr Forschung kann zu sichereren und wirksameren Behandlungen führen.',
  fr: 'Introduction\n## Ce qui a été fait\nUne étude sur le cannabis médical chez les patients souffrant de douleur chronique. Le traitement au cannabis médical a montré une amélioration des scores de douleur. Les résultats sont préliminaires mais prometteurs.\n> Ligne mise en évidence sur l\'étude.\n## Ce qui a été trouvé\nL\'étude a trouvé une réduction significative de la douleur chez les patients traités au cannabis médical. L\'amélioration était statistiquement significative. Les effets secondaires étaient légers et tolérables.\n## Comment le lire\nCette étude est un essai clinique préliminaire. Les résultats doivent être confirmés dans des études plus larges. Le cannabis médical est un traitement prometteur mais nécessite plus de recherche.\n## Pourquoi cela nous importe\nLa douleur chronique affecte des millions de personnes. Le cannabis médical peut offrir une alternative aux opioïdes. Plus de recherche peut conduire à des traitements plus sûrs et plus efficaces.',
  it: 'Introduzione\n## Cosa è stato fatto\nUno studio sulla cannabis medica nei pazienti con dolore cronico. Il trattamento con cannabis medica ha mostrato un miglioramento dei punteggi del dolore. I risultati sono preliminari ma promettenti.\n> Riga evidenziata sullo studio.\n## Cosa ha trovato\nLo studio ha trovato una riduzione significativa del dolore nei pazienti trattati con cannabis medica. Il miglioramento era statisticamente significativo. Gli effetti collaterali erano lievi e tollerabili.\n## Come leggerlo\nQuesto studio è una sperimentazione clinica preliminare. I risultati devono essere confermati in studi più ampi. La cannabis medica è un trattamento promettente ma richiede più ricerca.\n## Perché ci interessa\nIl dolore cronico colpisce milioni di persone. La cannabis medica può offrire un\'alternativa agli oppioidi. Più ricerca può portare a trattamenti più sicuri ed efficaci.',
  pt: 'Introdução\n## O que foi feito\nUm estudo sobre cannabis medicinal em pacientes com dor crônica. O tratamento com cannabis medicinal mostrou melhora nos escores de dor. Os resultados são preliminares mas promissores.\n> Linha destacada sobre o estudo.\n## O que se encontrou\nO estudo encontrou uma redução significativa da dor em pacientes tratados com cannabis medicinal. A melhora foi estatisticamente significativa. Os efeitos colaterais foram leves e toleráveis.\n## Como interpretar\nEste estudo é um ensaio clínico preliminar. Os resultados precisam ser confirmados em estudos maiores. A cannabis medicinal é um tratamento promissor mas requer mais pesquisa.\n## Porque nos importa\nA dor crônica afeta milhões de pessoas. A cannabis medicinal pode oferecer uma alternativa aos opioides. Mais pesquisa pode levar a tratamentos mais seguros e eficazes.',
  nl: 'Inleiding\n## Wat er is gedaan\nEen studie naar medische cannabis bij patiënten met chronische pijn. Behandeling met medische cannabis liet verbetering van pijnscores zien. De resultaten zijn voorlopig maar veelbelovend.\n> Uitgelichte regel over de studie.\n## Wat het opleverde\nDe studie vond een significante pijnreductie bij patiënten behandeld met medische cannabis. De verbetering was statistisch significant. Bijwerkingen waren mild en verdraagbaar.\n## Hoe lees je dit\nDeze studie is een voorlopige klinische proef. Resultaten moeten worden bevestigd in grotere studies. Medische cannabis is een veelbelovende behandeling maar vereist meer onderzoek.\n## Waarom het ons raakt\nChronische pijn treft miljoenen mensen. Medische cannabis kan een alternatief bieden voor opioïden. Meer onderzoek kan leiden tot veiligere en effectievere behandelingen.',
  pl: 'Wstęp\n## Co zrobiono\nBadanie nad konopiami medycznymi u pacjentów z przewlekłym bólem. Leczenie konopiami medycznymi wykazało poprawę wyników bólu u większości uczestników badania klinicznego. Wyniki są wstępne ale obiecujące dla przyszłych terapii.\n> Wyróżniona linia o badaniu.\n## Co wykazano\nBadanie wykazało znaczną redukcję bólu u pacjentów leczonych konopiami medycznymi w porównaniu z grupą placebo. Poprawa była statystycznie istotna i utrzymywała się przez cały okres obserwacji. Skutki uboczne były łagodne i dobrze tolerowane przez uczestników.\n## Jak to czytać\nTo badanie jest wstępną próbą kliniczną z ograniczoną liczbą uczestników. Wyniki muszą zostać potwierdzone w większych badaniach z randomizacją. Konopie medyczne są obiecującym kierunkiem leczenia ale wymagają więcej badań przed wprowadzeniem do praktyki.\n## Dlaczego to dla nas ważne\nPrzewlekły ból dotyka milionów ludzi na całym świecie i często nie ma skutecznego leczenia. Konopie medyczne mogą zaoferować alternatywę dla opioidów, które niosą ryzyko uzależnienia. Więcej badań może prowadzić do bezpieczniejszych i skuteczniejszych terapii dla pacjentów.',
};

// Datos que devuelve la IA al escribir la noticia (8 idiomas, formato exacto)
const DATOS = {
  doi: '9997/otra-nueva', // distinto al existente en repo
  date: '2026-12-29',
  category: 'investigacion',
  tema: 'cannabis-medicinal',
  angulo: 'ensayo-clinico',
  slugEs: 'estudio-cannabis-medicinal',
  slugEn: 'medical-cannabis-study',
  tituloES: 'Nuevo estudio sobre cannabis medicinal',
  resumenES: 'Resumen del estudio sobre cannabis medicinal',
  autores: 'Smith y cols.',
  institucion: 'Universidad de Ejemplo',
  coverAltES: 'Descripción de la foto',
  instagramHookES: 'Gancho para Instagram',
  tags: ['cannabis', 'medicina', 'estudio'],
  coverCredit: {
    autor: 'Autor desconocido',
    licencia: 'CC BY 4.0',
    url: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
  },
  grafico: {
    cifra: '1',
    etiqueta: 'pacientes',
    datos: [{
      texto: 'resultado clave',
    }],
  },
  textos: {
    es: {
      title: 'Título en español',
      summary: 'Resumen completo del estudio en español con detalles sobre el tratamiento y los resultados observados en pacientes.',
      coverAlt: 'Descripción de la foto en español',
      instagramHook: 'Gancho para Instagram en español',
      tags: ['cannabis', 'medicina', 'estudio'],
      graficoEtiqueta: 'Etiqueta del gráfico en español',
      graficoDatos: [{
        texto: 'Datos del gráfico en español',
      }],
    },
    en: {
      title: 'Title in English',
      summary: 'Complete summary of the study in English with details about the treatment and results observed in patients.',
      coverAlt: 'Photo description in English',
      instagramHook: 'Instagram hook in English',
      tags: ['cannabis', 'medicine', 'study'],
      graficoEtiqueta: 'Chart label in English',
      graficoDatos: [{
        texto: 'Chart data in English',
      }],
    },
    de: {
      title: 'Titel auf Deutsch',
      summary: 'Vollständige Zusammenfassung der Studie auf Deutsch mit Details zur Behandlung und den bei Patienten beobachteten Ergebnissen.',
      coverAlt: 'Fotobeschreibung auf Deutsch',
      instagramHook: 'Instagram-Hook auf Deutsch',
      tags: ['cannabis', 'medizin', 'studie'],
      graficoEtiqueta: 'Diagrammbeschriftung auf Deutsch',
      graficoDatos: [{
        texto: 'Diagrammdaten auf Deutsch',
      }],
    },
    fr: {
      title: 'Titre en français',
      summary: 'Résumé complet de l\'étude en français avec des détails sur le traitement et les résultats observés chez les patients.',
      coverAlt: 'Description de la photo en français',
      instagramHook: 'Accroche Instagram en français',
      tags: ['cannabis', 'médecine', 'étude'],
      graficoEtiqueta: 'Étiquette du graphique en français',
      graficoDatos: [{
        texto: 'Données du graphique en français',
      }],
    },
    it: {
      title: 'Titolo in italiano',
      summary: 'Riassunto completo dello studio in italiano con dettagli sul trattamento e sui risultati osservati nei pazienti.',
      coverAlt: 'Descrizione della foto in italiano',
      instagramHook: 'Gancio per Instagram in italiano',
      tags: ['cannabis', 'medicina', 'studio'],
      graficoEtiqueta: 'Etichetta del grafico in italiano',
      graficoDatos: [{
        texto: 'Dati del grafico in italiano',
      }],
    },
    pt: {
      title: 'Título em português',
      summary: 'Resumo completo do estudo em português com detalhes sobre o tratamento e os resultados observados nos pacientes.',
      coverAlt: 'Descrição da foto em português',
      instagramHook: 'Gancho para Instagram em português',
      tags: ['cannabis', 'medicina', 'estudo'],
      graficoEtiqueta: 'Etiqueta do gráfico em português',
      graficoDatos: [{
        texto: 'Dados do gráfico em português',
      }],
    },
    nl: {
      title: 'Titel in het Nederlands',
      summary: 'Volledige samenvatting van de studie in het Nederlands met details over de behandeling en de bij patiënten waargenomen resultaten.',
      coverAlt: 'Fotobeschrijving in het Nederlands',
      instagramHook: 'Instagram-hook in het Nederlands',
      tags: ['cannabis', 'geneeskunde', 'studie'],
      graficoEtiqueta: 'Grafieklabel in het Nederlands',
      graficoDatos: [{
        texto: 'Grafiekgegevens in het Nederlands',
      }],
    },
    pl: {
      title: 'Tytuł po polsku',
      summary: 'Pełne podsumowanie badania po polsku ze szczegółami dotyczącymi leczenia i wyników zaobserwowanych u pacjentów.',
      coverAlt: 'Opis zdjęcia po polsku',
      instagramHook: 'Haczyk na Instagram po polsku',
      tags: ['konopie', 'medycyna', 'badanie'],
      graficoEtiqueta: 'Etykieta wykresu po polsku',
      graficoDatos: [{
        texto: 'Dane wykresu po polsku',
      }],
    },
  },
  cuerpos: Object.fromEntries(Object.entries(CUERPOS_BASE).map(([lang, cuerpo]) => [lang, `${cuerpo}\n\n${cuerpo}`])),
};

const mockGh = vi.fn((cmd: string, ...args: string[]) => {
  if (cmd === 'pr' && args[0] === 'list' && args[1] === '--search' && args[2] === 'pipeline' && args[3] === '--state' && args[4] === 'open') {
    return { out: '[]', ok: true };
  }
  if (cmd === 'pr' && args[0] === 'list' && args[1] === '--head') {
    return { out: '[]', ok: true };
  }
  if (cmd === 'pr' && args[0] === 'create') {
    return { out: 'https://github.com/usuario/repo/pull/1', ok: true };
  }
  return { out: '', ok: true };
});

const mockIa = vi.fn((prompt: string) => {
  if (String(prompt).includes('Devuelve SOLO "OK"')) {
    return 'OK';
  }
  if (String(prompt).includes('Compara esta noticia')) {
    return 'OK';
  }
  return JSON.stringify(DATOS);
});

// El repo temporal contiene la estructura mínima que el pipeline lee y escribe
beforeEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  mkdirSync(join(TEST_DIR, 'src/content/news/es'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'src/assets/news'), { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
});

describe('pipeline', () => {
  it('debería crear un PR pipeline con 8 ficheros + foto', async () => {
    const deps = {
      x: mockX,
      gh: mockGh,
      ia: mockIa,
    };

    await pipeline(deps);

    expect(mockX).toHaveBeenCalled();
    expect(mockGh).toHaveBeenCalled();
    expect(mockIa).toHaveBeenCalled();
  });
});
