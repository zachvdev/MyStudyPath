/* Minimal React 19 typings for this project (no @types/react offline).
   Hooks and the root API are typed; JSX elements are loose by design. */
declare module "react" {
  export type ReactNode = any;
  export type Key = string | number;
  export type SetState<T> = (v: T | ((prev: T) => T)) => void;
  export interface RefObject<T> { current: T }
  export function useState<T>(init: T | (() => T)): [T, SetState<T>];
  export function useEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useRef<T>(init: T): RefObject<T>;
  export function useMemo<T>(fn: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...a: any[]) => any>(fn: T, deps: readonly unknown[]): T;
  export function useId(): string;
  export function useReducer<S>(r: (s: S, a: any) => S, init: S): [S, (a: any) => void];
  export function useSyncExternalStore<T>(subscribe: (cb: () => void) => () => void, get: () => T): T;
  export const Fragment: any;
  export function memo<T>(c: T): T;
  export class Component<P = {}, S = {}> {
    constructor(props: P);
    props: Readonly<P>;
    state: Readonly<S>;
    setState(s: Partial<S> | ((prev: S) => Partial<S>)): void;
    render(): any;
  }
  const React: any;
  export default React;
}
declare module "react/jsx-runtime" {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
}
declare module "react-dom" {
  export function createPortal(children: any, container: Element): any;
}
declare module "react-dom/client" {
  export function createRoot(el: Element): { render(node: any): void; unmount(): void };
}
declare namespace JSX {
  type Element = any;
  interface IntrinsicElements { [name: string]: any }
  interface IntrinsicAttributes { key?: string | number }
  interface ElementChildrenAttribute { children: {} }
}
