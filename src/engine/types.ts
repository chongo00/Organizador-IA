// Tipos compartidos del motor de organización.

export type CategoryId =
  | 'peliculas'
  | 'series'
  | 'anime'
  | 'documentales'
  | 'shows'
  | 'videos'
  | 'musica'
  | 'imagenes'
  | 'documentos'
  | 'libros'
  | 'comics'
  | 'subtitulos'
  | 'comprimidos'
  | 'programas'
  | 'proyectos'
  | 'otros';

export interface FileEntry {
  /** Ruta absoluta */
  abs: string;
  /** Ruta relativa a la raíz, con "/" como separador */
  rel: string;
  name: string;
  /** Extensión en minúsculas, sin punto */
  ext: string;
  /** Nombre sin extensión */
  stem: string;
  size: number;
  mtimeMs: number;
}

export interface DirNode {
  abs: string;
  rel: string;
  name: string;
  files: FileEntry[];
  dirs: DirNode[];
  /** Carpeta que se mueve completa (programas, proyectos de código) */
  bundle?: 'programas' | 'proyectos';
  /** Cantidad total de archivos (recursivo) */
  totalFiles: number;
  totalSize: number;
  hasVideo: boolean;
}

export interface ParsedName {
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  episodeEnd?: number;
  /** Episodio decimal (ej. 7.5) */
  episodeLabel?: string;
  part?: number;
  episodeTitle?: string;
  /**
   * Interpretación alternativa cuando el nombre lleva un número suelto al inicio o al final
   * ("Hunter x Hunter 03", "03 Kaifuku...", "1"). El planificador decide si es un episodio
   * comparando con los archivos vecinos.
   */
  numbered?: { title: string; number: number; position: 'leading' | 'trailing' | 'only' };
  /** Versión que puso este programa: "(versión 2)" */
  version?: number;
  /** Contador de copia de Windows/navegador: "archivo (2)" */
  copyIndex?: number;
  /** Palabra clave de episodio sin número ("Episodio") */
  bareEpisodeKeyword?: boolean;
  quality?: string;
  language?: string;
  releaseGroup?: string;
  /** Tiene etiquetas técnicas típicas de una descarga (720p, WEBRip, x265...) */
  hasReleaseTags: boolean;
  isDocumentary: boolean;
  isSpecial: boolean;
  isSample: boolean;
  animeHint: boolean;
}

/** 'write' escribe (o borra, si no lleva texto) el aviso de episodios que faltan */
export type OpKind = 'move' | 'move-dir' | 'trash' | 'write';

export interface PlanOp {
  id: string;
  kind: OpKind;
  from: string;
  to: string;
  /** Tamaño en bytes (para mostrar y detectar duplicados) */
  size: number;
  note?: string;
  /** Solo en 'write': el texto del aviso. Sin texto, el aviso viejo se borra */
  content?: string;
}

export type UnitKind =
  | 'movie'
  | 'series'
  | 'video'
  | 'folder'
  | 'file-group'
  | 'file'
  | 'junk'
  | 'duplicate';

export interface PlanUnit {
  id: string;
  kind: UnitKind;
  category: CategoryId;
  title: string;
  year?: number;
  /** Colección / saga (solo películas) */
  collection?: string;
  /** Carpeta destino relativa a la raíz */
  destRel: string;
  /** Resumen (ej. "2 temporadas · 24 episodios") */
  detail?: string;
  ops: PlanOp[];
  /** Archivos que ya están en su sitio */
  unchanged: number;
  /** Series: resumen de lo que falta ("faltan 3 episodios") */
  missing?: string;
  /** Datos usados por la IA */
  samples?: string[];
  source?: 'offline' | 'ia';
}

export type RootProfile =
  | { type: 'mixed' }
  | { type: 'dedicated'; category: CategoryId; single?: boolean };

export interface Plan {
  id: string;
  root: string;
  rootName: string;
  createdAt: number;
  profile: RootProfile;
  units: PlanUnit[];
  /** Carpetas vacías que se eliminarán al terminar */
  emptyDirs: string[];
  stats: {
    files: number;
    bytes: number;
    ops: number;
    renamed: number;
    unchanged: number;
    junk: number;
    duplicates: number;
    /** Avisos de episodios que faltan que se escribirán o borrarán */
    notes: number;
  };
  warnings: string[];
  ai?: { provider: string; model: string; improved: number; error?: string };
}

export interface OrganizeOptions {
  episodeTitles: boolean;
  collections: boolean;
  separateAnime: boolean;
  seasonFolders: 'auto' | 'always';
  trashJunk: boolean;
  removeEmptyDirs: boolean;
  /** Deja "Faltan episodios.txt" en cada serie a la que le falten episodios */
  missingEpisodesNote: boolean;
}

export const DEFAULT_OPTIONS: OrganizeOptions = {
  episodeTitles: true,
  collections: true,
  separateAnime: true,
  seasonFolders: 'auto',
  trashJunk: true,
  removeEmptyDirs: true,
  missingEpisodesNote: true,
};

export interface ProgressEvent {
  phase: 'scan' | 'plan' | 'ai' | 'execute' | 'cleanup' | 'undo' | 'done';
  current: number;
  total: number;
  message: string;
}

export interface OpResult {
  opId: string;
  status: 'ok' | 'fixed' | 'skipped' | 'failed';
  from: string;
  to: string;
  message?: string;
}

export interface ExecutionResult {
  journalId: string;
  root: string;
  done: number;
  fixed: number;
  skipped: number;
  failed: number;
  removedDirs: number;
  /** Avisos "Faltan episodios.txt" escritos */
  notes: number;
  durationMs: number;
  issues: OpResult[];
  cancelled: boolean;
}

export interface HistoryEntry {
  id: string;
  root: string;
  createdAt: number;
  ops: number;
  undone: boolean;
  summary: string;
}
