/**
 * The hooks of the spec renderer (`render.ts`). A spec swaps them in for React's own
 * (`vi.mock('react', reactWithTestHooks)`), so the real components run, with their real hooks calls, without
 * a host: state lives in a fiber per place in the tree, effects run after each pass, and a state change
 * marks the tree for another pass. This file must not import `react`: it is loaded while `react` is mocked.
 */
type Cleanup = () => void
type EffectRun = () => void | Cleanup

interface Slot {
  value: unknown
  deps?: readonly unknown[] | undefined
  cleanup?: Cleanup | undefined
  pending?: EffectRun | undefined
}

export interface Fiber {
  readonly type: unknown
  readonly slots: Slot[]
  cursor: number
  seen: boolean
}

interface ContextLike {
  readonly _currentValue?: unknown
}

const state = {
  fiber: null as Fiber | null,
  dirty: false,
  ids: 0,
  contexts: new Map<unknown, unknown[]>(),
}

export const renderState = {
  enter(fiber: Fiber): Fiber | null {
    const before = state.fiber
    fiber.cursor = 0
    fiber.seen = true
    state.fiber = fiber
    return before
  },
  leave(before: Fiber | null): void {
    state.fiber = before
  },
  takeDirty(): boolean {
    const was = state.dirty
    state.dirty = false
    return was
  },
  markDirty(): void {
    state.dirty = true
  },
  provide<T>(context: unknown, value: unknown, run: () => T): T {
    const stack = state.contexts.get(context) ?? []
    state.contexts.set(context, stack)
    stack.push(value)
    try {
      return run()
    } finally {
      stack.pop()
    }
  },
}

function slot(make: () => Slot): Slot {
  const fiber = state.fiber
  if (fiber === null) throw new Error('a hook was called outside the spec renderer')
  const at = fiber.cursor
  fiber.cursor += 1
  const found = fiber.slots[at]
  if (found !== undefined) return found
  const made = make()
  fiber.slots[at] = made
  return made
}

const same = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean => a !== undefined && b !== undefined && a.length === b.length && a.every((value, i) => Object.is(value, b[i]))
const isUpdater = <T>(next: T | ((before: T) => T)): next is (before: T) => T => typeof next === 'function'

function useState<T>(initial: T | (() => T)): [T, (next: T | ((before: T) => T)) => void] {
  const held = slot(() => ({ value: isUpdater<T>(initial) ? (initial as () => T)() : initial }))
  const set = slot(() => ({
    value: (next: T | ((before: T) => T)): void => {
      const before = held.value as T
      const after = isUpdater(next) ? next(before) : next
      if (Object.is(before, after)) return
      held.value = after
      state.dirty = true
    },
  }))
  return [held.value as T, set.value as (next: T | ((before: T) => T)) => void]
}

function useReducer<S, A>(reducer: (before: S, action: A) => S, initial: S): [S, (action: A) => void] {
  const [value, set] = useState(initial)
  const dispatch = slot(() => ({ value: (action: A): void => set((before) => reducer(before, action)) }))
  return [value, dispatch.value as (action: A) => void]
}

function useRef<T>(initial: T): { current: T } {
  return slot(() => ({ value: { current: initial } })).value as { current: T }
}

function useMemo<T>(make: () => T, deps?: readonly unknown[]): T {
  const held = slot(() => ({ value: make(), deps }))
  if (!same(held.deps, deps)) {
    held.value = make()
    held.deps = deps
  }
  return held.value as T
}

function useCallback<T>(run: T, deps?: readonly unknown[]): T {
  return useMemo(() => run, deps)
}

function useEffect(run: EffectRun, deps?: readonly unknown[]): void {
  const held = slot(() => ({ value: null, pending: run, deps }))
  if (held.pending === undefined && !same(held.deps, deps)) held.pending = run
  held.deps = deps
}

function useContext<T>(context: ContextLike): T {
  const stack = state.contexts.get(context)
  return (stack !== undefined && stack.length > 0 ? stack[stack.length - 1] : context._currentValue) as T
}

function useId(): string {
  return slot(() => ({ value: `id-${(state.ids += 1)}` })).value as string
}

function useSyncExternalStore<T>(subscribe: (changed: () => void) => Cleanup, snapshot: () => T): T {
  useEffect(() => subscribe(() => renderState.markDirty()), [subscribe])
  return snapshot()
}

/** Runs the effects a pass left pending, and the cleanups of the ones they replace. */
export function runEffects(fiber: Fiber): void {
  for (const held of fiber.slots) {
    const run = held.pending
    if (run === undefined) continue
    held.pending = undefined
    held.cleanup?.()
    const cleanup = run()
    held.cleanup = typeof cleanup === 'function' ? cleanup : undefined
  }
}

export function unmount(fiber: Fiber): void {
  for (const held of fiber.slots) {
    held.cleanup?.()
    held.cleanup = undefined
    held.pending = undefined
  }
}

export const testHooks = { useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect: useEffect, useContext, useId, useSyncExternalStore }

/** The factory for `vi.mock('react', …)`: React as it is, with the hooks above. */
export async function reactWithTestHooks(original: () => Promise<unknown>): Promise<Record<string, unknown>> {
  const real = await original()
  return { ...(typeof real === 'object' && real !== null ? real : {}), ...testHooks }
}
