import { CONTENT_KEY } from '@quaerentor/contracts'
import botsLibraryDocs from '@/content/docs/bots-library.de.json'
import channelsDocs from '@/content/docs/channels.de.json'
import criteriaDocs from '@/content/docs/criteria.de.json'
import sharingDocs from '@/content/docs/sharing.de.json'
import setUpDocs from '@/content/docs/set-up-a-bot.de.json'
import templateDocs from '@/content/docs/template.de.json'
import cookiesLegal from '@/content/legal/cookies.de.json'
import privacyLegal from '@/content/legal/privacy.de.json'
import termsLegal from '@/content/legal/terms.de.json'
import type { LanguageContent } from './types'

/** What German holds besides its messages (task 26.3). Written by hand for the service, not by an outside translation service. */
export const GERMAN_CONTENT: LanguageContent = {
  docs: {
    'set-up-a-bot': setUpDocs,
    criteria: criteriaDocs,
    template: templateDocs,
    channels: channelsDocs,
    sharing: sharingDocs,
    'bots-library': botsLibraryDocs
  },
  // The same version as the Ukrainian pages; each says that the Ukrainian one counts
  legal: {
    terms: termsLegal,
    privacy: privacyLegal,
    cookies: cookiesLegal
  },
  // The three samples are the English ones of the landing page, put into German with their links and their sources left as they are
  samples: {
    news: {
      madeAt: '2026-12-22',
      body: '<b>📰 Technik-Nachrichten: 22. Dezember</b>\n\n<blockquote expandable>🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">KI-Agenten ziehen in Apps und Büros ein, und Tests deuten darauf hin, dass sie visuelle Details erfinden oder verändern können</a> · TechRepublic\n🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Die Lieferroboter von Coco testen die visuelle Ortung von Niantic Spatial dort, wo GPS unzuverlässig ist</a> · TechRepublic\n🔒 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Australia Post bestätigt, dass bei ihrem Datenleck auf Lieferanweisungen zugegriffen wurde</a> · TechRepublic</blockquote>'
    },
    prices: {
      madeAt: '2026-12-22',
      body: '<b>📰 Preise für Computerhardware: 22. Dezember</b>\n\n<blockquote expandable>📈 <a href="https://www.noobfeed.com/hardware/gpu-price-ram-ssd-market">Die RTX 5090 wird in den USA für etwa 7.100 US-Dollar verkauft, gegenüber einem Einführungspreis von 1.999 US-Dollar, die RTX 5070 Ti für etwa 1.400 gegenüber 749</a> · Noobfeed\n📈 <a href="https://www.noobfeed.com/hardware/nvidia-amd-gpu-price-increase">TSMC könnte die Fertigungskosten für GPUs von NVIDIA und AMD ab dem ersten Quartal 2027 um 10–15 % erhöhen</a> · Noobfeed\n💻 <a href="https://www.newegg.com/insider/?p=94066">Die Preise für Gaming-Laptops steigen 2026, und alle Anzeichen deuten darauf hin, dass sich die Erhöhungen beschleunigen</a> · Newegg</blockquote>'
    },
    tickets: {
      madeAt: '2026-12-22',
      body: '<b>📰 Konzerttickets: 22. Dezember</b>\n\n<blockquote expandable>🎟 <a href="https://www.ticketnews.com/2026/12/ella-langley-2027-dandelion-tour/">Ella Langley fügt ihrer Dandelion Tour 2027 Termine hinzu: Die Tickets gingen am 10. Dezember in den Verkauf, mit Vorab-Registrierung für Konzerte in Nordamerika</a> · Ticketnews\n🎟 <a href="https://www.themetalverse.net/rock-metal-tours-announced-december-13-2026/">Die drei zusätzlichen Abende von Rush in der Sphere gingen am 16. Dezember in den allgemeinen Verkauf, und Jack White fügte 11 Frühjahrstermine hinzu</a> · The Metalverse\n🎟 <a href="https://www.aol.com/articles/tyler-childers-snipe-hunt-2026-194554605">Die Snipe-Hunt-Tour von Tyler Childers hat einen Vorverkauf für Künstler und einen Termin für den allgemeinen Verkauf im Dezember</a> · AOL</blockquote>'
    }
  },
  catalog: {
    [CONTENT_KEY.SocialProject]: {
      name: 'Die Seite des sozialen Projekts',
      description:
        'Die Seite über das soziale Projekt, dem der Dienst hilft, und die Karte auf der Startseite, die zu ihr führt.'
    },
    [CONTENT_KEY.BotsLibrary]: {
      name: 'Die Bot-Bibliothek',
      description:
        'Die öffentliche Seite der Bots, die Nutzer teilen, die Seite jedes Bots und die Links zur Bibliothek in den Kopfzeilen, im Menü und auf der Startseite.'
    }
  }
}
