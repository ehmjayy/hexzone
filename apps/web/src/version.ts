declare const __HEXZONE_SPEC_VERSION__: string | undefined;

const HAS_SPEC_VERSION =
  typeof __HEXZONE_SPEC_VERSION__ === "string" && __HEXZONE_SPEC_VERSION__.length > 0;

export const SPEC_VERSION: string = HAS_SPEC_VERSION
  ? __HEXZONE_SPEC_VERSION__
  : "%HEXZONE_SPEC_VERSION%";
export const SPEC_VERSION_TAG: string = HAS_SPEC_VERSION
  ? `v${__HEXZONE_SPEC_VERSION__}`
  : "%HEXZONE_SPEC_VERSION_TAG%";
