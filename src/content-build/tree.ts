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
  readonly levels: readonly LevelTree[]
}

export interface ContentTree {
  readonly pairs: readonly PairTree[]
}
