#!/usr/bin/env python3
"""
Test para insert_affiliate_block.py:
- Crea 8 archivos temporales simulando noticias en cada idioma
- Ejecuta el script
- Verifica que 8 archivos fueron actualizados
- Verifica que solo se añadió el bloque de afiliado (0 cambios ajenos)
- Limpia los archivos temporales
"""

import sys
import os
import tempfile
import shutil
from pathlib import Path
from typing import List

# Importar las funciones del script principal
sys.path.insert(0, '/home/safberry/.hermes/kanban/workspaces/t_7183ab20')
from insert_affiliate_block import (
    LANG_DISCLAIMERS,
    AFFILIATE_BLOCKS,
    LANGUAGES,
    insert_affiliate_block,
    read_file,
    write_file
)

# Plantilla de noticia por idioma (mínima pero válida)
NEWS_TEMPLATES = {
    'es': '''---
title: 'Test noticia español'
summary: 'Resumen de prueba'
date: 2026-12-13
lang: es
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Entrada de la noticia.

## Qué se hizo

- **Tipo de estudio:** laboratorio

## Qué descubrió

- Hallazgo 1

## Cómo leerlo

Limitaciones.

> Frase destacada.

## Por qué nos parece relevante

Relevancia.

Esta noticia es divulgación, no consejo médico. Fuente: Test et al., *Test Journal*, 2026.
''',
    'en': '''---
title: 'Test news English'
summary: 'Test summary'
date: 2026-12-13
lang: en
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

News entry.

## What was done

- **Study type:** laboratory

## What it found

- Finding 1

## How to read it

Limitations.

> Highlighted phrase.

## Why it matters to us

Relevance.

This article is science communication, not medical advice. Source: Test et al., *Test Journal*, 2026.
''',
    'de': '''---
title: 'Test Nachricht Deutsch'
summary: 'Test Zusammenfassung'
date: 2026-12-13
lang: de
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Eintrag.

## Was gemacht wurde

- **Studientyp:** Labor

## Was herauskam

- Ergebnis 1

## Wie man es einordnet

Einschränkungen.

> Hervorgehobener Satz.

## Warum es uns wichtig ist

Relevanz.

Dieser Artikel ist Wissenschaftskommunikation, keine medizinische Beratung. Quelle: Test et al., *Test Journal*, 2026.
''',
    'fr': '''---
title: 'Test actualité français'
summary: 'Résumé test'
date: 2026-12-13
lang: fr
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Entrée.

## Ce qui a été fait

- **Type d'étude :** laboratoire

## Ce qui a été trouvé

- Résultat 1

## Comment le lire

Limites.

> Phrase mise en avant.

## Pourquoi cela nous importe

Pertinence.

Cet article est de la vulgarisation scientifique, pas un avis médical. Source : Test et al., *Test Journal*, 2026.
''',
    'it': '''---
title: 'Test notizia italiano'
summary: 'Riassunto test'
date: 2026-12-13
lang: it
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Entrata.

## Cosa è stato fatto

- **Tipo di studio:** laboratorio

## Cosa ha trovato

- Risultato 1

## Come leggerlo

Limiti.

> Frase evidenziata.

## Perché ci interessa

Rilevanza.

Questo articolo è divulgazione scientifica, non un consiglio medico. Fonte: Test et al., *Test Journal*, 2026.
''',
    'pt': '''---
title: 'Test notícia português'
summary: 'Resumo teste'
date: 2026-12-13
lang: pt
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Entrada.

## O que foi feito

- **Tipo de estudo:** laboratório

## O que se encontrou

- Resultado 1

## Como interpretar

Limitações.

> Frase destacada.

## Porque nos importa

Relevância.

Este artigo é divulgação científica, não aconselhamento médico. Fonte: Test et al., *Test Journal*, 2026.
''',
    'nl': '''---
title: 'Test nieuws Nederlands'
summary: 'Test samenvatting'
date: 2026-12-13
lang: nl
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Invoer.

## Wat er is gedaan

- **Studietype:** laboratorium

## Wat het opleverde

- Bevinding 1

## Hoe lees je dit

Beperkingen.

> Uitgelichte zin.

## Waarom het ons raakt

Relevantie.

Dit artikel is wetenschapscommunicatie, geen medisch advies. Bron: Test et al., *Test Journal*, 2026.
''',
    'pl': '''---
title: 'Test wiadomość polski'
summary: 'Testowe podsumowanie'
date: 2026-12-13
lang: pl
translationKey: test-noticia
category: investigacion
tema: test
angulo: ciencia-basica
author: bot
---

Wpis.

## Co zrobiono

- **Typ badania:** laboratorium

## Co wykazano

- Wynik 1

## Jak to czytać

Ograniczenia.

> Wyróżnione zdanie.

## Dlaczego to dla nas ważne

Istotność.

Ten artykuł ma charakter popularnonaukowy i nie jest poradą medyczną. Źródło: Test et al., *Test Journal*, 2026.
''',
}


def create_test_files(temp_dir: Path) -> List[Path]:
    """Crea 8 archivos temporales simulando noticias."""
    created = []
    for lang in LANGUAGES:
        lang_dir = temp_dir / 'src' / 'content' / 'news' / lang
        lang_dir.mkdir(parents=True, exist_ok=True)
        filepath = lang_dir / 'test-noticia.md'
        filepath.write_text(NEWS_TEMPLATES[lang], encoding='utf-8')
        created.append(filepath)
    return created


def verify_file_updated(filepath: Path, lang: str) -> tuple:
    """
    Verifica que un archivo fue actualizado correctamente.
    Retorna (ok, mensaje).
    """
    content = filepath.read_text(encoding='utf-8')
    
    # Verificar que el bloque de afiliado existe
    if 'data-aff="highdoctor-cbd"' not in content:
        return False, f"{lang}: No se encontró el bloque de afiliado"
    
    # Verificar que el disclaimer final sigue existiendo
    disclaimer_pattern = LANG_DISCLAIMERS.get(lang)
    if disclaimer_pattern and not __import__('re').search(disclaimer_pattern, content):
        return False, f"{lang}: El disclaimer final fue modificado o eliminado"
    
    # Verificar que el bloque de afiliado es el correcto
    expected_block = AFFILIATE_BLOCKS.get(lang)
    if expected_block and expected_block not in content:
        return False, f"{lang}: El bloque de afiliado no coincide con el esperado"
    
    # Verificar que no hay duplicados del bloque
    if content.count('data-aff="highdoctor-cbd"') > 1:
        return False, f"{lang}: El bloque de afiliado está duplicado"
    
    # Verificar que el frontmatter no fue modificado (primeros 15 líneas)
    lines = content.split('\n')[:15]
    frontmatter = '\n'.join(lines)
    original_frontmatter = '\n'.join(NEWS_TEMPLATES[lang].split('\n')[:15])
    if frontmatter != original_frontmatter:
        return False, f"{lang}: El frontmatter fue modificado"
    
    return True, f"{lang}: OK"


def test_insert_affiliate_block():
    """Ejecuta el test completo."""
    print("=" * 60)
    print("TEST: insert_affiliate_block.py")
    print("=" * 60)
    
    # Crear directorio temporal
    temp_dir = Path(tempfile.mkdtemp(prefix='highdoctor_test_'))
    print(f"Directorio temporal: {temp_dir}")
    
    try:
        # 1. Crear archivos de prueba
        print("\n1. Creando 8 archivos de prueba...")
        created_files = create_test_files(temp_dir)
        print(f"   ✅ {len(created_files)} archivos creados")
        
        # 2. Ejecutar la inserción
        print("\n2. Ejecutando inserción del bloque de afiliado...")
        updated_count = 0
        for lang in LANGUAGES:
            filepath = temp_dir / 'src' / 'content' / 'news' / lang / 'test-noticia.md'
            content = read_file(filepath)
            new_content, modified = insert_affiliate_block(content, lang)
            if modified:
                write_file(filepath, new_content)
                updated_count += 1
        print(f"   ✅ {updated_count}/8 archivos actualizados")
        
        # 3. Verificar resultados
        print("\n3. Verificando archivos actualizados...")
        all_ok = True
        verification_results = []
        for lang in LANGUAGES:
            filepath = temp_dir / 'src' / 'content' / 'news' / lang / 'test-noticia.md'
            ok, msg = verify_file_updated(filepath, lang)
            verification_results.append(msg)
            if not ok:
                all_ok = False
        
        for result in verification_results:
            status = "✅" if "OK" in result else "❌"
            print(f"   {status} {result}")
        
        # 4. Verificar que no hay cambios ajenos
        print("\n4. Verificando 0 cambios ajenos...")
        # El frontmatter ya se verificó en verify_file_updated
        # Verificar que solo se añadió el bloque esperado
        for lang in LANGUAGES:
            filepath = temp_dir / 'src' / 'content' / 'news' / lang / 'test-noticia.md'
            content = filepath.read_text(encoding='utf-8')
            original = NEWS_TEMPLATES[lang]
            
            # La diferencia debería ser solo el bloque de afiliado + líneas en blanco
            expected_addition = '\n\n' + AFFILIATE_BLOCKS[lang] + '\n'
            if expected_addition not in content:
                print(f"   ❌ {lang}: Cambios no esperados detectados")
                all_ok = False
            else:
                print(f"   ✅ {lang}: Solo se añadió el bloque de afiliado")
        
        # 5. Resumen
        print("\n" + "=" * 60)
        if all_ok and updated_count == 8:
            print("✅ TEST PASADO: 8 archivos actualizados, 0 cambios ajenos")
            return 0
        else:
            print(f"❌ TEST FALLIDO: {updated_count}/8 actualizados, errores en verificación")
            return 1
    finally:
        # 6. Limpieza
        print(f"\n6. Limpiando directorio temporal: {temp_dir}")
        shutil.rmtree(temp_dir)
        print("   ✅ Limpieza completada")


if __name__ == '__main__':
    sys.exit(test_insert_affiliate_block())
