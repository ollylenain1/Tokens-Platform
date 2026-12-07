declare module "culori" {
  export interface Color {
    mode: string;
    alpha?: number;
    [key: string]: string | number | undefined;
  }
  export function parse(value: string): Color | undefined;
  export function converter(mode: string): (value: string | Color) => Color | undefined;
  export function formatHex8(value: string | Color): string | undefined;
  export function formatCss(value: string | Color): string | undefined;
  export function clampGamut(mode: string): (value: string | Color) => Color | undefined;
}
