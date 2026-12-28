import { CONTENT_KEY, LEGAL_DOCUMENT } from '@quaerentor/contracts'
import botsLibrary from '@/content/docs/bots-library.fr.json'
import channels from '@/content/docs/channels.fr.json'
import criteria from '@/content/docs/criteria.fr.json'
import sharing from '@/content/docs/sharing.fr.json'
import setUp from '@/content/docs/set-up-a-bot.fr.json'
import template from '@/content/docs/template.fr.json'
import cookies from '@/content/legal/cookies.fr.json'
import privacy from '@/content/legal/privacy.fr.json'
import terms from '@/content/legal/terms.fr.json'
import type { LanguageContent } from './types'

/**
 * What French holds besides its messages (task 26.2): the pages of the documentation, the legal pages (the same version as the Ukrainian ones, which
 * count), the sample posts of the landing page and the names of the content that an admin can hide. No person has read it yet (acceptance 16.9).
 */
export const FRENCH_CONTENT: LanguageContent = {
  docs: {
    'set-up-a-bot': setUp,
    criteria,
    template,
    channels,
    sharing,
    'bots-library': botsLibrary
  },
  legal: {
    [LEGAL_DOCUMENT.Terms]: terms,
    [LEGAL_DOCUMENT.Privacy]: privacy,
    [LEGAL_DOCUMENT.Cookies]: cookies
  },
  samples: {
    news: {
      madeAt: '2026-12-22',
      body: '<b>📰 Actualités technologiques : 22 décembre</b>\n\n<blockquote expandable>🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Les agents d’IA gagnent les applications et les bureaux, et des tests laissent penser qu’ils peuvent inventer ou altérer des détails visuels</a> · TechRepublic\n🤖 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Les robots de livraison de Coco testent le positionnement visuel de Niantic Spatial là où le GPS n’est pas fiable</a> · TechRepublic\n🔒 <a href="https://www.techrepublic.com/article/this-week-in-tech-ai-coworkers-delivery-robots-and-data-breaches/">Australia Post confirme que des consignes de livraison ont été consultées lors de sa fuite de données</a> · TechRepublic</blockquote>'
    },
    prices: {
      madeAt: '2026-12-22',
      body: '<b>📰 Prix du matériel informatique : 22 décembre</b>\n\n<blockquote expandable>📈 <a href="https://www.noobfeed.com/hardware/gpu-price-ram-ssd-market">La RTX 5090 se vend environ 7 100 $ aux États-Unis, contre 1 999 $ au lancement, et la RTX 5070 Ti environ 1 400 $, contre 749 $</a> · Noobfeed\n📈 <a href="https://www.noobfeed.com/hardware/nvidia-amd-gpu-price-increase">TSMC pourrait augmenter de 10 à 15 % le coût de fabrication des GPU de NVIDIA et d’AMD dès le premier trimestre de 2027</a> · Noobfeed\n💻 <a href="https://www.newegg.com/insider/?p=94066">Les prix des ordinateurs portables de jeu augmentent en 2026, et tous les signaux indiquent que les hausses s’accélèrent</a> · Newegg</blockquote>'
    },
    tickets: {
      madeAt: '2026-12-22',
      body: '<b>📰 Billets de concert : 22 décembre</b>\n\n<blockquote expandable>🎟 <a href="https://www.ticketnews.com/2026/12/ella-langley-2027-dandelion-tour/">Ella Langley ajoute des dates à sa tournée Dandelion Tour 2027 : les billets sont en vente depuis le 10 décembre, avec une préinscription pour les concerts en Amérique du Nord</a> · Ticketnews\n🎟 <a href="https://www.themetalverse.net/rock-metal-tours-announced-december-13-2026/">Les trois soirées supplémentaires de Rush au Sphere sont en vente générale depuis le 16 décembre, et Jack White a ajouté 11 dates au printemps</a> · The Metalverse\n🎟 <a href="https://www.aol.com/articles/tyler-childers-snipe-hunt-2026-194554605">La tournée Snipe Hunt de Tyler Childers a une prévente pour les fans de l’artiste et une date de vente générale en décembre</a> · AOL</blockquote>'
    }
  },
  catalog: {
    [CONTENT_KEY.SocialProject]: {
      name: 'La page du projet social',
      description: 'La page du projet social que le service aide, et la carte de la page d’accueil qui y mène.'
    },
    [CONTENT_KEY.BotsLibrary]: {
      name: 'La bibliothèque de bots',
      description:
        'La page publique des bots que les utilisateurs partagent, la page de chaque bot, et les liens vers la bibliothèque dans les en-têtes, le menu et la page d’accueil.'
    }
  }
}
