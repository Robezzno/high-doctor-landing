import rss from '@astrojs/rss';
import type { APIContext } from 'astro';

import { blogT } from '../../../i18n/blog';
import {
  blogBase,
  getPosts,
  newsSection,
  postUrl,
  PREFIXED_NEWS_LANGS,
  rssUrl,
  slugOf,
  type NewsLang,
} from '../../../lib/news';

/** Feed RSS del blog en los seis idiomas con prefijo: `/de/nachrichten/rss.xml`… */
export function getStaticPaths() {
  return PREFIXED_NEWS_LANGS.map((lang) => ({ params: { lang, section: newsSection(lang) } }));
}

export async function GET(context: APIContext) {
  const lang = context.params.lang as NewsLang;
  const posts = await getPosts(lang);
  const strings = blogT(lang);
  const site = context.site ?? 'https://highdoctor.foundation';

  return rss({
    title: `High Doctor Foundation — ${strings.newsTitle}`,
    description: strings.newsLead,
    site: new URL(blogBase(lang), site),
    trailingSlash: true,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData:
      `<language>${lang}</language>` +
      `<atom:link href="${new URL(rssUrl(lang), site).href}" rel="self" type="application/rss+xml" />`,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.summary,
      pubDate: post.data.date,
      link: postUrl(lang, slugOf(post)),
      categories: [...new Set([post.data.category, ...post.data.tags])],
    })),
  });
}
