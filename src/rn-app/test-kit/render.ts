/**
 * A renderer for specs: it runs the real components (with the hooks of `hooks.ts`) down to the host
 * elements, which stay plain nodes with their props. A spec finds a node by its `testID`, calls the handler
 * the component gave it (`onPress`, `onChange`) and reads what is drawn after. Nothing is laid out or
 * painted: what is pinned is which elements a component draws, with which texts and which handlers.
 */
import { Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderState, runEffects, unmount, type Fiber } from './hooks.js'

export interface HostNode {
  readonly type: string
  readonly props: Readonly<Record<string, unknown>>
  readonly children: readonly Drawn[]
}
export type Drawn = HostNode | string

const TEXT_PROPS = ['label', 'title', 'subtitle', 'body', 'text', 'description', 'value', 'placeholder', 'accessibilityLabel'] as const
const CONTEXT = Symbol.for('react.context')
const MAX_PASSES = 50

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null
const isComponent = (type: unknown): type is (props: unknown) => ReactNode => typeof type === 'function'
const isHost = (node: Drawn): node is HostNode => typeof node !== 'string'

export interface Screen {
  /** Draws again when a state changed since the last pass. */
  readonly flush: () => void
  /** Lets every pending promise answer, drawing after each round, until nothing changes. */
  readonly settle: () => Promise<void>
  readonly nodes: () => readonly HostNode[]
  readonly find: (testID: string) => HostNode | null
  readonly get: (testID: string) => HostNode
  readonly ofType: (type: string) => readonly HostNode[]
  /** Every text on screen: the strings drawn and the text props of the host elements. */
  readonly text: () => string
  readonly unmount: () => void
}

export function render(element: ReactElement): Screen {
  const fibers = new Map<string, Fiber>()
  let drawn: readonly Drawn[] = []

  const draw = (node: ReactNode, path: string): Drawn[] => {
    if (node === null || node === undefined || typeof node === 'boolean') return []
    if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return [String(node)]
    if (Array.isArray(node)) return node.flatMap((child: ReactNode, i) => draw(child, `${path}/${isValidElement(child) && child.key !== null ? `k:${child.key}` : i}`))
    if (!isValidElement(node)) throw new Error(`the spec renderer cannot draw ${String(node)}`)
    const type: unknown = node.type
    const props = isRecord(node.props) ? node.props : {}
    const children = props['children'] as ReactNode
    if (type === Fragment) return draw(children, `${path}/f`)
    if (typeof type === 'string') {
      const { children: _children, ...rest } = props
      // An element handed to a host as a prop (the right of a row) is drawn too, after its children.
      const slots = Object.entries(rest).flatMap(([name, value]) => (isValidElement(value) ? draw(value, `${path}/${type}@${name}`) : []))
      return [{ type, props: rest, children: [...draw(children, `${path}/${type}`), ...slots] }]
    }
    if (isRecord(type) && type['$$typeof'] === CONTEXT) return renderState.provide(type, props['value'], () => draw(children, `${path}/c`))
    if (!isComponent(type)) throw new Error('the spec renderer draws functions, hosts, fragments and context providers only')
    // As in React, another key is another component: its state starts again.
    const key = `${path}/${type.name}${node.key === null ? '' : `#${node.key}`}`
    let fiber = fibers.get(key)
    if (fiber !== undefined && fiber.type !== type) {
      unmount(fiber)
      fiber = undefined
    }
    if (fiber === undefined) {
      fiber = { type, slots: [], cursor: 0, seen: true }
      fibers.set(key, fiber)
    }
    const before = renderState.enter(fiber)
    let out: ReactNode
    try {
      out = type(props)
    } finally {
      renderState.leave(before)
    }
    return draw(out, key)
  }

  const pass = (): void => {
    for (let n = 0; n < MAX_PASSES; n += 1) {
      renderState.takeDirty()
      for (const fiber of fibers.values()) fiber.seen = false
      drawn = draw(element, '')
      for (const [key, fiber] of fibers) {
        if (fiber.seen) continue
        unmount(fiber)
        fibers.delete(key)
      }
      for (const fiber of [...fibers.values()]) runEffects(fiber)
      if (!renderState.takeDirty()) return
    }
    throw new Error('the spec renderer did not come to rest: a component sets state on every pass')
  }

  const walk = (list: readonly Drawn[]): HostNode[] => list.filter(isHost).flatMap((node) => [node, ...walk(node.children)])
  const flush = (): void => {
    if (renderState.takeDirty()) pass()
  }
  pass()
  const screen: Screen = {
    flush,
    settle: async () => {
      for (let quiet = 0; quiet < 3; ) {
        await new Promise<void>((resolve) => setImmediate(resolve))
        if (renderState.takeDirty()) {
          pass()
          quiet = 0
        } else quiet += 1
      }
    },
    nodes: () => walk(drawn),
    find: (testID) => walk(drawn).find((node) => node.props['testID'] === testID) ?? null,
    get: (testID) => {
      const found = screen.find(testID)
      if (found === null) throw new Error(`nothing on screen has the testID ${testID}; on screen: ${walk(drawn).map((node) => node.props['testID']).filter((id) => id !== undefined).join(', ')}`)
      return found
    },
    ofType: (type) => walk(drawn).filter((node) => node.type === type),
    text: () => {
      const said = (list: readonly Drawn[]): string[] =>
        list.flatMap((node) => {
          if (!isHost(node)) return [node]
          const action = node.props['action']
          const own = TEXT_PROPS.flatMap((name) => (typeof node.props[name] === 'string' ? [String(node.props[name])] : []))
          return [...own, ...(isRecord(action) && typeof action['label'] === 'string' ? [action['label']] : []), ...said(node.children)]
        })
      return said(drawn).join(' | ')
    },
    unmount: () => {
      for (const fiber of fibers.values()) unmount(fiber)
      fibers.clear()
    },
  }
  return screen
}

/** Calls a handler a component gave a host element (`onPress`, `onChange`), as the host would. */
export function fire(node: HostNode, handler: string, ...args: readonly unknown[]): void {
  const run = node.props[handler]
  if (typeof run !== 'function') throw new Error(`the ${node.type} has no ${handler}`)
  Reflect.apply(run, undefined, args)
}

/** Presses the button of an empty state (`action`). */
export function fireAction(node: HostNode): void {
  const action = node.props['action']
  if (!isRecord(action) || typeof action['onPress'] !== 'function') throw new Error(`the ${node.type} offers no action`)
  Reflect.apply(action['onPress'], undefined, [])
}
