/** The content directory as plain data: each file with its path (for messages) and its parsed JSON. */
export interface SourceFile {
  /** Path under `content/`, for messages. */
  readonly file: string
  readonly json: unknown
}

export interface LevelTree {
  /** The level directory name, lower-case (`a1`). */
  readonly level: string
  readonly index: SourceFile
  readonly units: readonly SourceFile[]
  readonly idioms: SourceFile | null
}

export interface PairTree {
  readonly pair: string
  readonly lock: SourceFile | null
  readonly idMap: SourceFile | null
  readonly placement: SourceFile | null
  /** The pair's grammar spine; absent for a pair that has none (its lessons then need no tag). */
  readonly grammar?: SourceFile | null
  /** The files of `stories/`; absent for a pair that has none. */
  readonly stories?: readonly SourceFile[]
  readonly levels: readonly LevelTree[]
}

export interface ContentTree {
  readonly pairs: readonly PairTree[]
}
