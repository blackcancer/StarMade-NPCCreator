/**
 * Ambient CommonJS type port for the pinned runtime JS entry point. This does not
 * replace/augment the upstream root-module declarations or skip library checks.
 * The query-qualified internal entry explicitly separates this runtime port
 * from saxes' defective root .d.ts without changing Node/browser resolution.
 * Only the event surface used by our catalog adapter is exposed. Actual events
 * are exercised by the malformed-XML, flag, CDATA and installed-config fixtures.
 */
declare module 'saxes/saxes.js?npcc-runtime-port-v1' {
  interface CatalogXmlTag { readonly name: string; readonly attributes: Readonly<Record<string, string>> }
  interface CatalogXmlEvents {
    readonly error: (error: Error) => void;
    readonly doctype: (value: string) => void;
    readonly xmldecl: (declaration: { readonly version: string; readonly encoding?: string }) => void;
    readonly opentag: (tag: CatalogXmlTag) => void;
    readonly closetag: (tag: CatalogXmlTag) => void;
    readonly text: (text: string) => void;
    readonly cdata: (text: string) => void;
  }
  export class SaxesParser {
    constructor(options: { readonly xmlns: false });
    on<Event extends keyof CatalogXmlEvents>(event: Event, handler: CatalogXmlEvents[Event]): void;
    write(xml: string): this;
    close(): this;
  }
}
