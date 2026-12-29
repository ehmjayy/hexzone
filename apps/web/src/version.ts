declare const __HEXZONE_SPEC_VERSION__: string | undefined;

const RAW_SPEC_VERSION =
  typeof __HEXZONE_SPEC_VERSION__ === "string" && __HEXZONE_SPEC_VERSION__.length > 0
    ? __HEXZONE_SPEC_VERSION__
    : "%HEXZONE_SPEC_VERSION%";

export const SPEC_VERSION: string = RAW_SPEC_VERSION;
export const SPEC_VERSION_TAG = `v${RAW_SPEC_VERSION}`;
