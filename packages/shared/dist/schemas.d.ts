import { z } from 'zod';
export declare const EntityTypeSchema: z.ZodEnum<["domain", "ip", "email", "username", "url", "org"]>;
export declare const EntitySchema: z.ZodObject<{
    id: z.ZodString;
    type: z.ZodEnum<["domain", "ip", "email", "username", "url", "org"]>;
    value: z.ZodString;
    meta: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "strip", z.ZodTypeAny, {
    id: string;
    type: "domain" | "ip" | "email" | "username" | "url" | "org";
    value: string;
    meta?: Record<string, unknown> | undefined;
}, {
    id: string;
    type: "domain" | "ip" | "email" | "username" | "url" | "org";
    value: string;
    meta?: Record<string, unknown> | undefined;
}>;
export declare const RelationSchema: z.ZodObject<{
    from: z.ZodString;
    to: z.ZodString;
    kind: z.ZodString;
    source: z.ZodString;
    confidence: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    from: string;
    to: string;
    kind: string;
    source: string;
    confidence: number;
}, {
    from: string;
    to: string;
    kind: string;
    source: string;
    confidence: number;
}>;
//# sourceMappingURL=schemas.d.ts.map