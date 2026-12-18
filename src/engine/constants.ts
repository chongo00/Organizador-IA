import { L } from '../shared/i18n';
import type { CategoryId } from './types';

export interface CategoryInfo {
  id: CategoryId;
  folder: string;
  label: string;
  /** Nombres de carpeta que se reconocen como esta categoría (normalizados) */
  aliases: string[];
}

export const CATEGORIES: Record<CategoryId, CategoryInfo> = {
  peliculas: {
    id: 'peliculas',
    folder: 'Películas',
    label: 'Películas',
    aliases: ['peliculas', 'pelicula', 'pelis', 'movies', 'movie', 'films', 'film', 'cine'],
  },
  series: {
    id: 'series',
    folder: 'Series',
    label: 'Series',
    aliases: ['series', 'serie', 'tv', 'tv shows', 'tvshows', 'series de tv', 'series tv'],
  },
  anime: { id: 'anime', folder: 'Anime', label: 'Anime', aliases: ['anime', 'animes'] },
  documentales: {
    id: 'documentales',
    folder: 'Documentales',
    label: 'Documentales',
    aliases: ['documentales', 'documental', 'documentaries', 'documentary', 'docs'],
  },
  shows: {
    id: 'shows',
    folder: 'Shows y especiales',
    label: 'Shows y especiales',
    aliases: ['shows y especiales', 'shows', 'especiales', 'conciertos', 'specials', 'stand up', 'standup'],
  },
  videos: {
    id: 'videos',
    folder: 'Videos',
    label: 'Videos',
    aliases: ['videos', 'video', 'clips', 'grabaciones'],
  },
  musica: {
    id: 'musica',
    folder: 'Música',
    label: 'Música',
    aliases: ['musica', 'music', 'canciones', 'audio', 'audios'],
  },
  imagenes: {
    id: 'imagenes',
    folder: 'Imágenes',
    label: 'Imágenes',
    aliases: ['imagenes', 'imagen', 'fotos', 'foto', 'pictures', 'photos', 'images', 'wallpapers', 'fondos'],
  },
  documentos: {
    id: 'documentos',
    folder: 'Documentos',
    label: 'Documentos',
    aliases: ['documentos', 'documento', 'documents', 'docs', 'pdf', 'pdfs'],
  },
  libros: { id: 'libros', folder: 'Libros', label: 'Libros', aliases: ['libros', 'books', 'ebooks', 'ebook'] },
  comics: { id: 'comics', folder: 'Cómics', label: 'Cómics', aliases: ['comics', 'comic', 'manga', 'mangas'] },
  subtitulos: {
    id: 'subtitulos',
    folder: 'Subtítulos',
    label: 'Subtítulos',
    aliases: ['subtitulos', 'subs', 'subtitles'],
  },
  comprimidos: {
    id: 'comprimidos',
    folder: 'Comprimidos',
    label: 'Comprimidos',
    aliases: ['comprimidos', 'archivos comprimidos', 'zips', 'rars', 'archives'],
  },
  programas: {
    id: 'programas',
    folder: 'Programas',
    label: 'Programas',
    aliases: ['programas', 'programs', 'apps', 'aplicaciones', 'software', 'instaladores', 'juegos', 'games'],
  },
  proyectos: {
    id: 'proyectos',
    folder: 'Proyectos',
    label: 'Proyectos de código',
    aliases: ['proyectos', 'projects', 'repos', 'code', 'codigo'],
  },
  otros: { id: 'otros', folder: 'Otros', label: 'Otros', aliases: ['otros', 'others', 'misc', 'varios'] },
};

// Nombre de cada categoría en inglés. Las carpetas que se crean conservan su nombre en español
// (folder) en los dos idiomas: cambiar el idioma no debe reordenar una biblioteca ya ordenada.
const CATEGORY_EN: Record<CategoryId, string> = {
  peliculas: 'Movies',
  series: 'Series',
  anime: 'Anime',
  documentales: 'Documentaries',
  shows: 'Shows and specials',
  videos: 'Videos',
  musica: 'Music',
  imagenes: 'Images',
  documentos: 'Documents',
  libros: 'Books',
  comics: 'Comics',
  subtitulos: 'Subtitles',
  comprimidos: 'Archives',
  programas: 'Programs',
  proyectos: 'Code projects',
  otros: 'Other',
};

/** Nombre de la categoría en el idioma de la interfaz */
export function categoryLabel(c: CategoryId): string {
  return L(CATEGORIES[c]?.label ?? c, CATEGORY_EN[c] ?? c);
}

export const CATEGORY_ORDER: CategoryId[] = [
  'peliculas',
  'series',
  'anime',
  'documentales',
  'shows',
  'videos',
  'musica',
  'imagenes',
  'documentos',
  'libros',
  'comics',
  'subtitulos',
  'comprimidos',
  'programas',
  'proyectos',
  'otros',
];

const ext = (list: string) => new Set(list.split(/\s+/).filter(Boolean));

export const VIDEO_EXT = ext(
  'mkv mp4 avi mov wmv flv webm m4v ts m2ts mts mpg mpeg 3gp vob ogv rmvb divx xvid f4v asf',
);
export const SUBTITLE_EXT = ext('srt ass ssa sub idx vtt sup smi');
export const AUDIO_EXT = ext('mp3 flac wav aac m4a ogg opus wma alac aiff aif ape mka mid midi');
export const IMAGE_EXT = ext(
  'jpg jpeg png gif webp bmp tif tiff heic heif svg ico raw cr2 cr3 nef arw dng orf rw2 psd avif jfif',
);
export const DOC_EXT = ext(
  'pdf doc docx odt rtf txt md xls xlsx xlsm ods csv ppt pptx odp pages key numbers xml json log',
);
export const BOOK_EXT = ext('epub mobi azw azw3 fb2 djvu lit');
export const COMIC_EXT = ext('cbr cbz cb7 cbt');
export const ARCHIVE_EXT = ext('zip rar 7z tar gz tgz bz2 xz iso img r00 r01 001 cab');
export const PROGRAM_EXT = ext('exe msi msix appx apk xapk bat cmd ps1 jar deb rpm dmg appimage');
export const META_EXT = ext('nfo url torrent sfv md5 par2');
/** Archivos basura del sistema que se pueden enviar a la papelera */
export const JUNK_NAMES = new Set(['thumbs.db', 'desktop.ini', '.ds_store', 'ehthumbs.db', 'ehthumbs_vista.db']);

export function categoryForExt(extension: string): CategoryId {
  const e = extension.toLowerCase();
  if (VIDEO_EXT.has(e)) return 'videos';
  if (SUBTITLE_EXT.has(e)) return 'subtitulos';
  if (AUDIO_EXT.has(e)) return 'musica';
  if (IMAGE_EXT.has(e)) return 'imagenes';
  if (BOOK_EXT.has(e)) return 'libros';
  if (COMIC_EXT.has(e)) return 'comics';
  if (DOC_EXT.has(e)) return 'documentos';
  if (ARCHIVE_EXT.has(e)) return 'comprimidos';
  if (PROGRAM_EXT.has(e)) return 'programas';
  return 'otros';
}

/** Marcadores de proyectos de código: la carpeta se mueve completa */
export const PROJECT_MARKERS = new Set([
  '.git',
  'package.json',
  'pom.xml',
  'build.gradle',
  'cargo.toml',
  'go.mod',
  'pyproject.toml',
  'requirements.txt',
  'composer.json',
  'gemfile',
  'makefile',
  'cmakelists.txt',
  '.vscode',
  'node_modules',
]);
export const PROJECT_MARKER_EXT = new Set(['sln', 'csproj', 'vcxproj', 'xcodeproj', 'uproject']);

/** Carpetas que nunca se tocan */
export const SKIP_DIRS = new Set([
  '$recycle.bin',
  'system volume information',
  'recycler',
  '$windows.~bt',
  '$windows.~ws',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
]);

/**
 * Etiquetas técnicas de descargas. Cuando aparecen, lo que sigue ya no es parte del título.
 * Se comparan en minúsculas contra cada palabra.
 */
export const RELEASE_TAGS = new Set(
  (
    '480p 540p 576p 720p 1080p 1080i 2160p 4320p 4k 8k uhd fhd hd sd hdr hdr10 hdr10+ dv dovi sdr ' +
    'bluray blu-ray bdrip brrip bdremux remux bd web webrip web-dl webdl web-rip hdtv hdtvrip dvdrip dvd dvdscr dvd5 dvd9 ' +
    'hdrip hdscr hdcam hdts cam camrip telesync telecine tc screener scr r5 ' +
    'x264 x265 h264 h265 h.264 h.265 hevc avc xvid divx vp9 av1 10bit 8bit 10-bit 12bit hi10p ' +
    'aac aac2 aac5 ac3 eac3 dts dts-hd truehd atmos ddp ddp2 ddp5 dd5 dd2 dd+ flac mp3 opus 2ch 6ch 8ch 5.1 7.1 2.0 ' +
    'nf amzn dsnp hmax atvp pcok pmtp hulu cr max stan itunes ' +
    'internal proper repack rerip limited extended unrated uncut remastered imax directors theatrical ' +
    'dual multi multisub multisubs msubs esub esubs subbed dubbed vose vos vostfr vost latino lat castellano cast spa esp eng ' +
    'ligero ligera completa yify yts pahe psa rarbg ettv eztv galaxytv tgx hdhub4u mkvcage'
  ).split(/\s+/),
);

/** Etiquetas que se eliminan del título pero no cortan el resto */
export const SOFT_TAGS = new Set(
  ('movie pelicula película film hd fullhd full color colour sub subs subtitulado subtitulada subtitulos español espanol ' +
    'spanish english ingles japones japanese japa jap korean coreano chino chinese french frances sin censura uncensored online ver gratis')
    .split(/\s+/),
);

/** Grupos de fansub / sitios típicos de anime */
export const ANIME_GROUPS = [
  'erai-raws',
  'subsplease',
  'horriblesubs',
  'animeonlineninja',
  'judas',
  'asw',
  'ember',
  'yameii',
  'toonshub',
  'nyaa',
  'commie',
  'gjm',
  'anime time',
  'animetime',
  'varyg',
  'adoser',
  'fansub',
  'tsundere',
  'sallysubs',
  'golumpa',
  'df68',
  'jkanime',
  'animeflv',
  'monoschinos',
  'tioanime',
  'animefenix',
];

/** Títulos de anime populares (para clasificar sin conexión). Se comparan normalizados. */
export const KNOWN_ANIME = [
  'naruto',
  'boruto',
  'one piece',
  'dragon ball',
  'hunter x hunter',
  'attack on titan',
  'shingeki no kyojin',
  'demon slayer',
  'kimetsu no yaiba',
  'jujutsu kaisen',
  'my hero academia',
  'boku no hero',
  'death note',
  'fullmetal alchemist',
  'bleach',
  'one punch man',
  'solo leveling',
  'ore dake level up',
  'chainsaw man',
  'spy x family',
  'tokyo ghoul',
  'sword art online',
  're zero',
  'konosuba',
  'mob psycho',
  'haikyuu',
  'black clover',
  'fairy tail',
  'dr stone',
  'vinland saga',
  'frieren',
  'sousou no frieren',
  'oshi no ko',
  'blue lock',
  'code geass',
  'evangelion',
  'cowboy bebop',
  'steins gate',
  'gintama',
  'overlord',
  'mushoku tensei',
  'tensei shitara slime',
  'dandadan',
  'kaiju no 8',
  'sakamoto days',
  'gachiakuta',
  'fate',
  'mobile suit gundam',
  'gundam',
  'pokemon',
  'digimon',
  'sailor moon',
  'saint seiya',
  'caballeros del zodiaco',
  'detective conan',
  'inuyasha',
  'yu yu hakusho',
  'yu gi oh',
  'bungo stray dogs',
  'classroom of the elite',
  'youkoso jitsuryoku',
  'fire force',
  'hells paradise',
  'jigokuraku',
  'mashle',
  'undead unluck',
  'tokyo revengers',
  'kaifuku jutsushi',
  'release that witch',
  'fool night',
  'the apothecary diaries',
  'kusuriya no hitorigoto',
  'blue exorcist',
  'ao no exorcist',
  'made in abyss',
  'akame ga kill',
  'kill la kill',
  'parasyte',
  'kiseijuu',
  'hellsing',
  'berserk',
  'trigun',
  'samurai champloo',
  'nichijou',
  'toradora',
  'clannad',
  'violet evergarden',
  'your lie in april',
  'shigatsu wa kimi no uso',
  'kaguya sama',
  'horimiya',
  'the rising of the shield hero',
  'tate no yuusha',
  'that time i got reincarnated',
  'goblin slayer',
  'no game no life',
  'log horizon',
  'tokyo mew mew',
  'beyblade',
  'captain tsubasa',
  'super campeones',
  'slam dunk',
  'kuroko no basket',
  'jojo',
  'castlevania',
  'arcane',
  'blood of zeus',
  'lookism',
  'tower of god',
  'the god of high school',
  'wind breaker',
  'ranking of kings',
  'ousama ranking',
  'cyberpunk edgerunners',
  'devilman',
  'dorohedoro',
  'kakegurui',
  'erased',
  'boku dake ga inai machi',
  'psycho pass',
  'darling in the franxx',
  'promised neverland',
  'yakusoku no neverland',
  'zom 100',
  'rent a girlfriend',
  'kanojo okarishimasu',
  'tokyo 24th ward',
];

/** Palabras que indican contenido especial / show en vivo */
export const SHOW_WORDS = [
  'special',
  'especial',
  'concert',
  'concierto',
  'live at',
  'live in',
  'en vivo',
  'en directo',
  'stand up',
  'standup',
  'stand-up',
  'comedy special',
  'tour',
  'awards',
  'premios',
  'gala',
  'reunion',
  'anniversary',
  'aniversario',
];

export const DOCUMENTARY_WORDS = ['docu', 'documental', 'documentary', 'docuseries', 'docuserie'];

/** Patrones de nombres de videos personales / genéricos */
export const GENERIC_VIDEO_PATTERNS: RegExp[] = [
  /^video[_ -]?\d{4}[-_]?\d{2}[-_]?\d{2}/i,
  /^vid[_-]?\d{6,}/i,
  /^img[_-]?\d{4,}/i,
  /^pxl[_-]\d{6,}/i,
  /^mov[_-]?\d{3,}/i,
  /^dsc[_-]?\d{3,}/i,
  /^gopr\d+/i,
  /^whatsapp (video|vídeo)/i,
  /^screen ?recording/i,
  /^grabaci[oó]n de pantalla/i,
  /^captura de pantalla/i,
  /^screencast/i,
  /^\d{8}[_-]\d{6}/,
  /[_ -]\d{14}$/,
  /[_ -]\d{8}[_-]\d{6}$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i,
  /^telegram/i,
  /^snapchat/i,
  /^tiktok/i,
  /^instagram/i,
  /^reel/i,
];

/** Palabras de idioma (se buscan fuera del título para no confundir "de", "en", "it"...) */
export const LANGUAGE_PATTERNS: Array<[RegExp, string]> = [
  [/(?:^|[^\p{L}])(latino|latinoam[eé]rica|lat)(?=$|[^\p{L}])/iu, 'es-419'],
  [/(?:^|[^\p{L}])(espa[ñn]ol|spanish|castellano|spa|esp)(?=$|[^\p{L}])/iu, 'es'],
  [/(?:^|[^\p{L}])(english|ingl[eé]s|eng)(?=$|[^\p{L}])/iu, 'en'],
  [/(?:^|[^\p{L}])(vostfr|french|fran[cç]ais|fre|fra)(?=$|[^\p{L}])/iu, 'fr'],
  [/(?:^|[^\p{L}])(portugu[eé]s|portuguese|pt-?br|por)(?=$|[^\p{L}])/iu, 'pt'],
  [/(?:^|[^\p{L}])(japanese|japon[eé]s|jpn)(?=$|[^\p{L}])/iu, 'ja'],
  [/(?:^|[^\p{L}])(italian|italiano|ita)(?=$|[^\p{L}])/iu, 'it'],
  [/(?:^|[^\p{L}])(german|deutsch|alem[aá]n|ger|deu)(?=$|[^\p{L}])/iu, 'de'],
];

/** Códigos cortos de idioma al final del nombre: "Pelicula.es.srt" */
export const LANGUAGE_CODES: Record<string, string> = {
  es: 'es',
  spa: 'es',
  esp: 'es',
  lat: 'es-419',
  'es-419': 'es-419',
  'es-mx': 'es-419',
  en: 'en',
  eng: 'en',
  fr: 'fr',
  fre: 'fr',
  pt: 'pt',
  'pt-br': 'pt',
  por: 'pt',
  ja: 'ja',
  jpn: 'ja',
  it: 'it',
  ita: 'it',
  de: 'de',
  ger: 'de',
};
