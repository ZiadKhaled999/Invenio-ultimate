import { dailymotionScraper } from '../providers/English/Dailymotion.js';
import { internetArchiveScraper } from '../providers/English/InternetArchive.js';
import { invidiousScraper } from '../providers/English/Invidious.js';
import { twitchScraper } from '../providers/English/Twitch.js';
import { youtubeScraper } from '../providers/English/Youtube.js';
import { netflixMirrorScraper } from '../providers/English/NetflixMirror.js';
import { disneyPlusScraper } from '../providers/English/DisneyPlus.js';
import { hotStarMirrorScraper } from '../providers/English/HotStarMirror.js';
import { primeVideoMirrorScraper } from '../providers/English/PrimeVideoMirror.js';
import { streamFlixScraper } from '../providers/Brazilian/StreamFlix.js';
import { cineAgoraScraper } from '../providers/Brazilian/CineAgora.js';
import { embedTvScraper } from '../providers/Brazilian/EmbedTV.js';
import { aniTubeScraper } from '../providers/Brazilian/AniTube.js';
import { animeFireScraper } from '../providers/Brazilian/AnimeFire.js';
import { goyabuScraper } from '../providers/Brazilian/Goyabu.js';
import { reiDosEmbedsScraper } from '../providers/Brazilian/ReiDosEmbeds.js';
import { dattebayoBRScraper } from '../providers/Brazilian/DattebayoBR.js';
import { mendigoFlixScraper } from '../providers/Brazilian/MendigoFlix.js';
import { pobreFlixScraper } from '../providers/Brazilian/PobreFlix.js';
import { doramogoScraper } from '../providers/Brazilian/Doramogo.js';
import { aniworldScraper } from '../providers/German/Aniworld.js';
import { ardScraper } from '../providers/German/ARD.js';
import { arteScraper } from '../providers/German/Arte.js';
import { dmaxScraper } from '../providers/German/Dmax.js';
import { einschaltenInProviderScraper } from '../providers/German/EinschaltenInProvider.js';
import { filmFreiScraper } from '../providers/German/FilmFrei.js';
import { filmoScraper } from '../providers/German/Filmo.js';
import { filmpalastScraper } from '../providers/German/FilmpalastProvider.js';
import { flixiTVScraper } from '../providers/German/FlixiTV.js';
import { hdfilmeScraper } from '../providers/German/HDFilme.js';
import { huhuToLiveScraper } from '../providers/German/HuhuToLIve.js';
import { huhuToScraper } from '../providers/German/HuhuTo.js';
import { iptvOrgProviderScraper } from '../providers/German/IptvOrgProvider.js';
import { kellerKinoScraper } from '../providers/German/KellerKino.js';
import { kinoKingScraper } from '../providers/German/KinoKing.js';
import { kinogerScraper } from '../providers/German/Kinoger.js';
import { mediaCCCScraper } from '../providers/German/MediaCCC.js';
import { megakinoScraper } from '../providers/German/Megakino.js';
import { moflixScraper } from '../providers/German/Moflix.js';
import { netzkinoScraper } from '../providers/German/NetzkinoProvider.js';
import { plutoTVScraper } from '../providers/German/PlutoTV.js';
import { serienstreamScraper } from '../providers/German/Serienstream.js';
import { southparkScraper } from '../providers/German/Southpark.js';
import { spiegelTVScraper } from '../providers/German/SpiegelTV.js';
import { weltDeScraper } from '../providers/German/WeltDe.js';
import { xCineBaseScraper } from '../providers/German/XCineBase.js';
import { bollyflixScraper } from '../providers/Hindi/Bollyflix.js';
import { cineSimklScraper } from '../providers/Hindi/CineSimkl.js';
import { cineStreamScraper } from '../providers/Hindi/CineStream.js';
import { cineTmdbScraper } from '../providers/Hindi/CineTmdb.js';
import { moviesDriveScraper } from '../providers/Hindi/MoviesDrive.js';
import { moviesmodScraper } from '../providers/Hindi/Moviesmod.js';
import { vegaMoviesScraper } from '../providers/Hindi/VegaMovies.js';
import { watchWrestlingScraper } from '../providers/Multi/WatchWrestling.js';
import { basketballReplaysScraper } from '../providers/Multi/BasketballReplays.js';
import { f1FullracesScraper } from '../providers/Multi/F1Fullraces.js';
import { footballiaScraper } from '../providers/Multi/Footballia.js';
import { footreplaysScraper } from '../providers/Multi/Footreplays.js';
import { fullRacesScraper } from '../providers/Multi/FullRaces.js';
import { animeAVScraper } from '../providers/Multi/AnimeAV.js';
import { animeWorldScraper } from '../providers/Multi/AnimeWorld.js';
import { animeYTXScraper } from '../providers/Multi/AnimeYTX.js';
import { animejaraScraper } from '../providers/Multi/Animejara.js';
import { nekokunScraper } from '../providers/Multi/Nekokun.js';
import { subspleaseScraper } from '../providers/Multi/Subsplease.js';
import { gnulaHDScraper } from '../providers/Multi/GnulaHD.js';
import { jpFilmsScraper } from '../providers/Multi/JPFilms.js';
import { krmzyScraper } from '../providers/Multi/Krmzy.js';
import { latanimeScraper } from '../providers/Multi/Latanime.js';
import { layarKacaScraper } from '../providers/Multi/LayarKaca.js';
import { onShortScraper } from '../providers/Multi/OnShort.js';
import { sokujaScraper } from '../providers/Multi/Sokuja.js';
import { wcoflixScraper } from '../providers/Multi/Wcoflix.js';
import { yablomScraper } from '../providers/Multi/Yablom.js';
import { yoTurkishScraper } from '../providers/Multi/YoTurkish.js';
import { temelScraper } from '../providers/Multi/Temel.js';
import { cinemaCityScraper } from '../providers/Multi/CinemaCity.js';
import { movixScraper } from '../providers/Multi/Movix.js';
import { streamedScraper } from '../providers/Multi/Streamed.js';
import { documentaryAreaScraper } from '../providers/Multi/DocumentaryArea.js';
import { doramasLatinoXScraper } from '../providers/Multi/DoramasLatinoX.js';
import { dubbindoScraper } from '../providers/Multi/Dubbindo.js';
import { esheaqScraper } from '../providers/Multi/Esheaq.js';
import { flixlatamScraper } from '../providers/Multi/Flixlatam.js';
import { iwtoScraper } from '../providers/Multi/IWTO.js';
import { kissKHScraper } from '../providers/Multi/KissKH.js';
import { newScraper } from '../providers/Multi/New.js';
import { okruScraper } from '../providers/Multi/OKRU.js';
import { superCartoonsScraper } from '../providers/Multi/SuperCartoons.js';
import { tvGardenScraper } from '../providers/Multi/TVGarden.js';
import { tokybookScraper } from '../providers/Multi/Tokybook.js';
import { xtreamIPTVScraper } from '../providers/Multi/XtreamIPTV.js';
import { akwamScraper } from '../providers/Arabic/Akwam.js';
import { ceeScraper } from '../providers/Arabic/Cee.js';
import { aflaamScraper } from '../providers/Arabic/Aflaam.js';
import { alooyScraper } from '../providers/Arabic/Alooy.js';
import { dimaToonScraper } from '../providers/Arabic/DimaToon.js';
import { eishkScraper } from '../providers/Arabic/Eishk.js';
import { gessehScraper } from '../providers/Arabic/Eseek.js';
import { lodyScraper } from '../providers/Arabic/Lody.js';
import { syriaScraper } from '../providers/Arabic/Syria.js';
import { tunScraper } from '../providers/Arabic/Tun.js';
import { youtubeArScraper } from '../providers/Arabic/YoutubeAr.js';
import { asia2tvScraper } from '../providers/Arabic/Asia2tv.js';
import { cinemanaScraper } from '../providers/Arabic/Cinemana.js';
import { myCimaScraper } from '../providers/Arabic/MyCima.js';
import { phoenixScraper } from '../providers/Arabic/Phoenix.js';
import { shahid4uScraper } from '../providers/Arabic/Shahid4u.js';
import { brstejScraper } from '../providers/Arabic/Bristeg.js';
import { egydeadScraper } from '../providers/Arabic/Egydead.js';
import { anim3rbScraper } from '../providers/Arabic/Anim3rb.js';
import { anime4upScraper } from '../providers/Arabic/Anime4up.js';
import { cimaLightScraper } from '../providers/Arabic/Cimalight.js';
import { elifScraper } from '../providers/Arabic/Elif.js';
import { faselhdScraper } from '../providers/Arabic/Faselhd.js';
import { witAnimeScraper } from '../providers/Arabic/Witanime.js';
import { krmziScraper } from '../providers/Arabic/Krmzi.js';
import { tukScraper } from '../providers/Arabic/Tuk.js';
import { yacinScraper } from '../providers/Arabic/Yacin.js';
import { animercoScraper } from '../providers/Arabic/Animerco.js';
import { cimaClubScraper } from '../providers/Arabic/CimaClub.js';
import { replaymatchScraper } from '../providers/Arabic/Replaymatch.js';
import { animeRiftScraper } from '../providers/Arabic/AnimeRift.js';
import { animeWitcherScraper } from '../providers/Arabic/AnimeWitcher.js';
import { cimaTnScraper } from '../providers/Arabic/CimaTn.js';
import { shahidWBasScraper } from '../providers/Arabic/ShahidWBas.js';
import { topCinemaScraper } from '../providers/Arabic/TopCinema.js';
import { tuniflixScraper } from '../providers/Arabic/Tuniflix.js';
import { famelackScraper } from '../providers/Arabic/Famelack.js';
import { viuScraper } from '../providers/Arabic/Viu.js';
import { wecimaScraper } from '../providers/Arabic/Wecima.js';
import type { ProviderScraper } from '../types/index.js';

const SCRAPERS: ProviderScraper[] = [
  dailymotionScraper,
  internetArchiveScraper,
  invidiousScraper,
  twitchScraper,
  youtubeScraper,
  netflixMirrorScraper,
  disneyPlusScraper,
  hotStarMirrorScraper,
  primeVideoMirrorScraper,
  streamFlixScraper,
  cineAgoraScraper,
  embedTvScraper,
  aniTubeScraper,
  animeFireScraper,
  goyabuScraper,
  reiDosEmbedsScraper,
  dattebayoBRScraper,
  mendigoFlixScraper,
  pobreFlixScraper,
  doramogoScraper,
  aniworldScraper,
  ardScraper,
  arteScraper,
  dmaxScraper,
  einschaltenInProviderScraper,
  filmFreiScraper,
  filmoScraper,
  filmpalastScraper,
  flixiTVScraper,
  hdfilmeScraper,
  huhuToLiveScraper,
  huhuToScraper,
  iptvOrgProviderScraper,
  kellerKinoScraper,
  kinoKingScraper,
  kinogerScraper,
  mediaCCCScraper,
  megakinoScraper,
  moflixScraper,
  netzkinoScraper,
  plutoTVScraper,
  serienstreamScraper,
  southparkScraper,
  spiegelTVScraper,
  weltDeScraper,
  xCineBaseScraper,
  bollyflixScraper,
  cineSimklScraper,
  cineStreamScraper,
  cineTmdbScraper,
  moviesDriveScraper,
  moviesmodScraper,
  vegaMoviesScraper,
  basketballReplaysScraper,
  f1FullracesScraper,
  footballiaScraper,
  footreplaysScraper,
  fullRacesScraper,
  watchWrestlingScraper,
  animeAVScraper,
  animeWorldScraper,
  animeYTXScraper,
  animejaraScraper,
  nekokunScraper,
  subspleaseScraper,
  gnulaHDScraper,
  jpFilmsScraper,
  krmzyScraper,
  latanimeScraper,
  layarKacaScraper,
  onShortScraper,
  sokujaScraper,
  wcoflixScraper,
  yablomScraper,
  yoTurkishScraper,
  temelScraper,
  cinemaCityScraper,
  movixScraper,
  streamedScraper,
  documentaryAreaScraper,
  doramasLatinoXScraper,
  dubbindoScraper,
  esheaqScraper,
  flixlatamScraper,
  iwtoScraper,
  kissKHScraper,
  newScraper,
  okruScraper,
  superCartoonsScraper,
  tvGardenScraper,
  tokybookScraper,
  xtreamIPTVScraper,
  akwamScraper,
  ceeScraper,
  aflaamScraper,
  alooyScraper,
  dimaToonScraper,
  eishkScraper,
  gessehScraper,
  lodyScraper,
  syriaScraper,
  tunScraper,
  youtubeArScraper,
  asia2tvScraper,
  cinemanaScraper,
  myCimaScraper,
  phoenixScraper,
  shahid4uScraper,
  brstejScraper,
  egydeadScraper,
  anim3rbScraper,
  anime4upScraper,
  cimaLightScraper,
  elifScraper,
  faselhdScraper,
  witAnimeScraper,
  krmziScraper,
  tukScraper,
  yacinScraper,
  animercoScraper,
  cimaClubScraper,
  replaymatchScraper,
  animeRiftScraper,
  animeWitcherScraper,
  cimaTnScraper,
  shahidWBasScraper,
  topCinemaScraper,
  tuniflixScraper,
  famelackScraper,
  viuScraper,
  wecimaScraper,
];

export const SCRAPER_REGISTRY: Record<string, ProviderScraper> = Object.fromEntries(
  SCRAPERS.map((s) => [s.id, s])
);

export function validateRegistry(): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [id, s] of Object.entries(SCRAPER_REGISTRY)) {
    if (seen.has(id)) problems.push(`${id}: duplicate registry key`);
    seen.add(id);
    if (typeof s.id !== 'string' || s.id.length === 0) problems.push(`${id}: bad id`);
    if (typeof s.name !== 'string' || s.name.length === 0) problems.push(`${id}: bad name`);
    if (typeof s.language !== 'string' || s.language.length === 0) problems.push(`${id}: bad language`);
    if (!Array.isArray(s.types) || s.types.length === 0) problems.push(`${id}: bad types`);
    if (typeof s.search !== 'function') problems.push(`${id}: search is not a function`);
    if (typeof s.load !== 'function') problems.push(`${id}: load is not a function`);
    if (typeof s.loadLinks !== 'function') problems.push(`${id}: loadLinks is not a function`);
  }
  return problems;
}
