#!/usr/bin/env python3
"""
Script para insertar un bloque de afiliado en múltiples archivos de noticias
antes del disclaimer final. Diseñado para editar los 8 idiomas de una noticia
de forma automatizada en lugar de 16 llamadas read_file/write_file manuales.

Uso: python3 insert_affiliate_block.py <translationKey> [--dry-run]
"""

import sys
import os
import re
import argparse
from pathlib import Path
from typing import List, Tuple, Optional

# Configuración de idiomas y sus disclaimers finales
# Usamos patrones más flexibles que coincidan con el inicio distintivo de cada disclaimer
LANG_DISCLAIMERS = {
    'es': r'Esta noticia es divulgaci[oó]n, no consejo m[eé]dico',
    'en': r'This article is science communication, not medical advice',
    'de': r'Dieser Artikel ist Wissenschaftskommunikation, keine medizinische Beratung',
    'fr': r'Cet article est de la vulgarisation scientifique, pas un avis m[eé]dical',
    'it': r'Questo articolo \u00e8 divulgazione scientifica, non un consiglio medico',
    'pt': r'Este artigo \u00e9 divulga\u00e7\u00e3o cient\u00edfica, n\u00e3o aconselhamento m\u00e9dico',
    'nl': r'Dit artikel is wetenschapscommunicatie, geen medisch advies',
    'pl': r'Ten artyku\u0142 ma charakter popularnonaukowy i nie jest porad\u0105 medyczn\u0105',
}

# Bloque de afiliado por idioma
AFFILIATE_BLOCKS = {
    'es': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Aceite CBD premium de espectro completo</a></p>
<p class="affiliate-disclaimer"><strong>Aviso de afiliado:</strong> Este enlace contiene un identificador de afiliado. Si realizas una compra a través de él, High Doctor Foundation puede recibir una comisión sin coste adicional para ti. Esto no influye en nuestra independencia editorial.</p>''',
    'en': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Full-spectrum premium CBD oil</a></p>
<p class="affiliate-disclaimer"><strong>Affiliate disclaimer:</strong> This link contains an affiliate identifier. If you make a purchase through it, High Doctor Foundation may receive a commission at no additional cost to you. This does not influence our editorial independence.</p>''',
    'de': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Premium-Vollspektrum-CBD-\u00d6l</a></p>
<p class="affiliate-disclaimer"><strong>Affiliate-Hinweis:</strong> Dieser Link enth\u00e4lt eine Affiliate-Kennung. Wenn Sie dar\u00fcber einkaufen, kann die High Doctor Foundation eine Provision erhalten, ohne dass Ihnen zus\u00e4tzliche Kosten entstehen. Dies beeintr\u00e4chtigt nicht unsere redaktionelle Unabh\u00e4ngigkeit.</p>''',
    'fr': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Huile de CBD premium \u00e0 spectre complet</a></p>
<p class="affiliate-disclaimer"><strong>Avertissement d'affiliation :</strong> Ce lien contient un identifiant d'affiliation. Si vous effectuez un achat via ce lien, la Fondation High Doctor peut recevoir une commission sans co\u00fbt suppl\u00e9mentaire pour vous. Cela n'affecte pas notre ind\u00e9pendance \u00e9ditoriale.</p>''',
    'it': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Olio CBD premium a spettro completo</a></p>
<p class="affiliate-disclaimer"><strong>Avviso di affiliazione:</strong> Questo link contiene un identificatore di affiliazione. Se effettui un acquisto tramite esso, High Doctor Foundation pu\u00f2 ricevere una commissione senza costi aggiuntivi per te. Ci\u00f2 non influenza la nostra indipendenza editoriale.</p>''',
    'pt': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Óleo CBD premium de espectro completo</a></p>
<p class="affiliate-disclaimer"><strong>Aviso de afiliado:</strong> Este link contém um identificador de afiliado. Se você fizer uma compra através dele, a High Doctor Foundation pode receber uma comissão sem custo adicional para você. Isso não influencia nossa independência editorial.</p>''',
    'nl': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Premium full-spectrum CBD-olie</a></p>
<p class="affiliate-disclaimer"><strong>Affiliate-disclaimer:</strong> Deze link bevat een affiliate-identificatie. Als u een aankoop doet via deze link, kan de High Doctor Foundation een commissie ontvangen zonder extra kosten voor u. Dit be\u00efnvloedt onze redaktionele onafhankelijkheid niet.</p>''',
    'pl': '''<p><a href="https://cbddaily.es/productos/aceite-cbd-premium" data-aff="highdoctor-cbd" rel="sponsored">Pełnospektralny olej CBD premium</a></p>
<p class="affiliate-disclaimer"><strong>Zrzeczenie afiliacyjne:</strong> Ten link zawiera identyfikator afiliacyjny. Jeśli dokonasz zakupu przez niego, Fundacja High Doctor może otrzymać prowizję bez dodatkowych kosztów dla Ciebie. Nie wpływa to na naszą niezależność redakcyjną.</p>''',
}

# Idiomas soportados
LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'pl']

# Ruta base del repo (por defecto)
DEFAULT_REPO_BASE = Path('/home/safberry/repos/high-doctor-landing')


def extract_translation_key(content: str) -> Optional[str]:
    """Extrae el translationKey del frontmatter YAML."""
    # Buscar translationKey en las primeras líneas (frontmatter)
    for line in content.split('\n')[:20]:
        if line.strip().startswith('translationKey:'):
            # Extraer valor después de los dos puntos, quitar comillas y espacios
            value = line.split(':', 1)[1].strip()
            return value.strip('"\'')
    return None


def find_news_files(translation_key: str, repo_base: Path) -> List[Tuple[str, Path]]:
    """Encuentra los archivos de noticia para un translationKey en todos los idiomas leyendo el frontmatter."""
    found = []
    for lang in LANGUAGES:
        lang_dir = repo_base / 'src' / 'content' / 'news' / lang
        if not lang_dir.exists():
            continue
        for f in lang_dir.glob('*.md'):
            try:
                content = f.read_text(encoding='utf-8')
                tk = extract_translation_key(content)
                if tk == translation_key:
                    found.append((lang, f))
                    break
            except Exception:
                continue
    return found


def read_file(filepath: Path) -> str:
    """Lee el contenido de un archivo."""
    return filepath.read_text(encoding='utf-8')


def write_file(filepath: Path, content: str) -> None:
    """Escribe contenido a un archivo."""
    filepath.write_text(content, encoding='utf-8')


def insert_affiliate_block(content: str, lang: str) -> Tuple[str, bool]:
    """
    Inserta el bloque de afiliado antes del disclaimer final.
    Retorna (nuevo_contenido, se_modifico).
    """
    disclaimer_pattern = LANG_DISCLAIMERS.get(lang)
    if not disclaimer_pattern:
        return content, False

    affiliate_block = AFFILIATE_BLOCKS.get(lang)
    if not affiliate_block:
        return content, False

    # Buscar la línea del disclaimer final
    lines = content.split('\n')
    disclaimer_line_idx = None

    for i, line in enumerate(lines):
        if re.search(disclaimer_pattern, line):
            disclaimer_line_idx = i
            break

    if disclaimer_line_idx is None:
        return content, False

    # Verificar si ya existe el bloque de afiliado (evitar duplicados)
    # Buscar hacia atrás desde el disclaimer
    for i in range(max(0, disclaimer_line_idx - 10), disclaimer_line_idx):
        if 'data-aff="highdoctor-cbd"' in lines[i]:
            return content, False  # Ya existe

    # Insertar antes del disclaimer: añadir bloque + línea en blanco
    new_lines = lines[:disclaimer_line_idx] + ['', affiliate_block, ''] + lines[disclaimer_line_idx:]
    return '\n'.join(new_lines), True


def process_translation_key(translation_key: str, repo_base: Path, dry_run: bool = False) -> dict:
    """
    Procesa todos los archivos de una noticia en los 8 idiomas.
    Retorna estadísticas del procesamiento.
    """
    files = find_news_files(translation_key, repo_base)
    results = {
        'translation_key': translation_key,
        'found_files': len(files),
        'updated_files': 0,
        'skipped_files': 0,
        'errors': [],
        'details': []
    }

    for lang, filepath in files:
        try:
            content = read_file(filepath)
            new_content, modified = insert_affiliate_block(content, lang)

            if modified:
                results['updated_files'] += 1
                results['details'].append(f"{lang}: ACTUALIZADO")
                if not dry_run:
                    write_file(filepath, new_content)
            else:
                results['skipped_files'] += 1
                results['details'].append(f"{lang}: SIN CAMBIOS (ya existe o no se encontró disclaimer)")
        except Exception as e:
            results['errors'].append(f"{lang}: {str(e)}")
            results['details'].append(f"{lang}: ERROR - {str(e)}")

    return results


def main():
    parser = argparse.ArgumentParser(
        description='Inserta bloque de afiliado en archivos de noticias multi-idioma'
    )
    parser.add_argument('translation_key', help='Translation key de la noticia (ej: nuevo-cannabinoide-ferroptosis-2026)')
    parser.add_argument('--dry-run', action='store_true', help='Solo muestra qué haría sin modificar archivos')
    parser.add_argument('--repo', default=str(DEFAULT_REPO_BASE), help='Ruta base del repositorio')

    args = parser.parse_args()

    repo_base = Path(args.repo)

    print(f"Procesando translationKey: {args.translation_key}")
    print(f"Modo: {'DRY-RUN (sin cambios)' if args.dry_run else 'REAL (modifica archivos)'}")
    print("-" * 60)

    results = process_translation_key(args.translation_key, repo_base, args.dry_run)

    print(f"Archivos encontrados: {results['found_files']}/8")
    print(f"Archivos actualizados: {results['updated_files']}")
    print(f"Archivos sin cambios: {results['skipped_files']}")
    print(f"Errores: {len(results['errors'])}")
    print()
    for detail in results['details']:
        print(f"  {detail}")

    if results['errors']:
        print("\nERRORES:")
        for err in results['errors']:
            print(f"  {err}")
        sys.exit(1)

    if args.dry_run:
        print("\n[DRY-RUN] No se modificaron archivos. Ejecuta sin --dry-run para aplicar.")
    else:
        print(f"\n✅ Completado: {results['updated_files']} archivos actualizados.")


if __name__ == '__main__':
    main()
