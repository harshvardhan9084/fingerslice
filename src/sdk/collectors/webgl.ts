/**
 * WebGL collector: GPU vendor/renderer strings + static parameters hash.
 *
 * The renderer string is the anchor signal of the whole matcher (highest
 * weight: cross-browser stable, reports the actual GPU, TRD Section 3).
 * Static GL parameters add entropy that survives GPU-string aliasing on
 * some platforms.
 */

import { sha256Hex } from "./hash";

export interface WebGLResult {
  vendor: string | null;
  renderer: string | null;
  paramsHash: string | null;
}

export async function collectWebGL(): Promise<WebGLResult> {
  let gl: WebGLRenderingContext | null = null;
  try {
    const canvas = document.createElement("canvas");
    gl = (canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
  } catch {
    return { vendor: null, renderer: null, paramsHash: null };
  }
  if (!gl) return { vendor: null, renderer: null, paramsHash: null };

  let vendor: string | null = null;
  let renderer: string | null = null;
  try {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (dbg) {
      vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) as string | null;
      renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) as string | null;
    }
    if (!vendor) vendor = (gl.getParameter(gl.VENDOR) as string) ?? null;
    if (!renderer) renderer = (gl.getParameter(gl.RENDERER) as string) ?? null;
  } catch {
    // keep nulls
  }

  let paramsHash: string | null = null;
  try {
    const namedParams = [
      gl.MAX_TEXTURE_SIZE,
      gl.MAX_VIEWPORT_DIMS,
      gl.MAX_VERTEX_ATTRIBS,
      gl.MAX_VERTEX_UNIFORM_VECTORS,
      gl.MAX_VARYING_VECTORS,
      gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS,
      gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS,
      gl.MAX_TEXTURE_IMAGE_UNITS,
      gl.MAX_RENDERBUFFER_SIZE,
      gl.MAX_CUBE_MAP_TEXTURE_SIZE,
      gl.ALIASED_LINE_WIDTH_RANGE,
      gl.ALIASED_POINT_SIZE_RANGE,
    ] as const;
    const parts: string[] = [];
    for (const p of namedParams) {
      try {
        const v = gl.getParameter(p);
        if (v === null || v === undefined) continue;
        parts.push(
          `${p}:${Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as Float32Array | Int32Array).join(",") : String(v)}`,
        );
      } catch {
        // param unsupported in this context
      }
    }
    // GL version + shading language version are stable per GPU/stack combo.
    parts.push(String(gl.getParameter(gl.VERSION)));
    parts.push(String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION)));
    paramsHash = await sha256Hex(parts.join("|"));
  } catch {
    paramsHash = null;
  }

  return { vendor, renderer, paramsHash };
}
