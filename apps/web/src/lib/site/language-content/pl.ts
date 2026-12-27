import channels from '@/content/docs/channels.pl.json'
import botsLibrary from '@/content/docs/bots-library.pl.json'
import criteria from '@/content/docs/criteria.pl.json'
import sharing from '@/content/docs/sharing.pl.json'
import setUp from '@/content/docs/set-up-a-bot.pl.json'
import template from '@/content/docs/template.pl.json'
import cookies from '@/content/legal/cookies.pl.json'
import privacy from '@/content/legal/privacy.pl.json'
import terms from '@/content/legal/terms.pl.json'
import { CONTENT_KEY, LEGAL_DOCUMENT } from '@quaerentor/contracts'
import type { LanguageContent } from './types'

/** The sample posts of the landing page in Polish: the Ukrainian ones, with the same links, written for a Polish reader (task 26.4). */
const SAMPLES: LanguageContent['samples'] = {
  news: {
    madeAt: '2026-12-22',
    body: '<b>📰 Wiadomości technologiczne: 22 grudnia</b>\n\n<blockquote expandable>🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Agenci AI trafiają do aplikacji i biur, a testy sugerują, że mogą zmyślać lub zmieniać szczegóły obrazów</a> · TechRepublic\n🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Roboty dostawcze Coco testują wizualne pozycjonowanie Niantic Spatial tam, gdzie GPS jest zawodny</a> · TechRepublic\n🔒 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Australia Post potwierdza, że podczas wycieku danych ujawniono także instrukcje dostawy</a> · TechRepublic</blockquote>'
  },
  prices: {
    madeAt: '2026-12-22',
    body: '<b>📰 Ceny sprzętu komputerowego: 22 grudnia</b>\n\n<blockquote expandable>📈 <a href="https://www.noobfeed.com/hardware/gpu-price-ram-ssd-market">RTX 5090 kosztuje w USA około 7100 dolarów przy cenie startowej 1999 dolarów, a RTX 5070 Ti około 1400 dolarów przy 749</a> · Noobfeed\n📈 <a href="https://www.noobfeed.com/hardware/nvidia-amd-gpu-price-increase">TSMC może podnieść koszty produkcji procesorów graficznych dla NVIDIA i AMD o 10–15% od pierwszego kwartału 2027 roku</a> · Noobfeed\n💻 <a href="https://www.newegg.com/insider/?p=94066">Ceny laptopów gamingowych rosną w 2026 roku, a wszystkie sygnały wskazują, że wzrosty przyspieszą</a> · Newegg</blockquote>'
  },
  tickets: {
    madeAt: '2026-12-22',
    body: '<b>📰 Bilety na koncerty: 22 grudnia</b>\n\n<blockquote expandable>🎟 <a href="https://www.ticketnews.com/2026/12/ella-langley-2027-dandelion-tour/">Ella Langley dodaje daty do trasy Dandelion Tour 2027: bilety trafiły do sprzedaży 10 grudnia, z rejestracją z wyprzedzeniem na koncerty w Ameryce Północnej</a> · Ticketnews\n🎟 <a href="https://www.themetalverse.net/rock-metal-tours-announced-december-13-2026/">Trzy dodatkowe wieczory Rush w Sphere weszły do sprzedaży ogólnej 16 grudnia, a Jack White dodał 11 wiosennych dat</a> · The Metalverse\n🎟 <a href="https://www.aol.com/articles/tyler-childers-snipe-hunt-2026-194554605">Trasa Snipe Hunt Tylera Childersa ma przedsprzedaż dla fanów artysty i datę sprzedaży ogólnej w grudniu</a> · AOL</blockquote>'
  }
}

/** What Polish holds besides its messages: the pages of the documentation, the legal pages (the Ukrainian version counts), the sample posts and the names of the content catalog. */
export const POLISH_CONTENT: LanguageContent = {
  docs: { 'set-up-a-bot': setUp, criteria, template, channels, sharing, 'bots-library': botsLibrary },
  legal: { [LEGAL_DOCUMENT.Terms]: terms, [LEGAL_DOCUMENT.Privacy]: privacy, [LEGAL_DOCUMENT.Cookies]: cookies },
  samples: SAMPLES,
  catalog: {
    [CONTENT_KEY.SocialProject]: {
      name: 'Strona projektu społecznego',
      description:
        'Strona o projekcie społecznym, któremu pomaga usługa, i karta na stronie głównej, która do niej prowadzi.'
    },
    [CONTENT_KEY.BotsLibrary]: {
      name: 'Biblioteka botów',
      description:
        'Publiczna strona z botami, które pokazali użytkownicy, strona każdego bota oraz linki do biblioteki w nagłówkach, menu i na stronie głównej.'
    }
  }
}
