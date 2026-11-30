declare module '*.mjs' {
  export function runCheck(srcRoot?: string): unknown;
  export function loadExclusions(srcRoot?: string): { kind: string; path: string }[];
  export function inspectPage(page: string, srcRoot?: string): unknown;
}
