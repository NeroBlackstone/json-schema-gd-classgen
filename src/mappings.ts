import type { JsonSchemaProperty } from "./types";

/**
 * Maps JSON Schema type to GDScript type
 */
export function mapJsonSchemaType(
  prop: JsonSchemaProperty,
  isArray = false,
): { type: string; nullable: boolean; schemaType: string; baseType?: string } {
  // Handle nullable
  let nullable = prop.nullable ?? false;
  if (Array.isArray(prop.type) && prop.type.includes("null")) {
    nullable = true;
  }

  // Handle $ref
  if (prop.$ref) {
    const refName = extractRefName(prop.$ref);
    // Check if this is a type alias (has a base type from original schema)
    // The baseType will be determined by the referenced schema's type
    return { type: refName, nullable, schemaType: "object", baseType: prop.type as string };
  }

  // Handle anyOf - prefer first non-null type
  if (prop.anyOf && prop.anyOf.length > 0) {
    const nonNull = prop.anyOf.find(
      (a) => !a.type || (Array.isArray(a.type) && !a.type.includes("null")),
    );
    if (nonNull) {
      const result = mapJsonSchemaType(nonNull, isArray);
      // Check if anyOf includes null type, which means this prop is nullable
      const hasNullType = prop.anyOf.some(
        (a) => a.type === "null" || (Array.isArray(a.type) && a.type.includes("null")),
      );
      const isNullable = nullable || hasNullType;
      // Preserve parent's default and nullable
      if (prop.default !== undefined) {
        return { ...result, nullable: isNullable };
      }
      return { ...result, nullable: isNullable };
    }
  }

  // Handle oneOf
  if (prop.oneOf && prop.oneOf.length > 0) {
    const first = prop.oneOf[0];
    if (first) return mapJsonSchemaType(first, isArray);
  }

  // Handle allOf - take first, but preserve nullable from parent
  if (prop.allOf && prop.allOf.length > 0) {
    const first = prop.allOf[0];
    if (first) {
      const result = mapJsonSchemaType(first, isArray);
      // Only override to "dictionary" for inline object types (not $ref class references)
      if (nullable && result.schemaType === "object" && !first.$ref) {
        return { ...result, schemaType: "dictionary" };
      }
      return result;
    }
  }

  // Handle enum - only string enum generates GDScript enum
  if (prop.enum && prop.enum.length > 0) {
    return { type: "Variant", nullable, schemaType: "enum" };
  }

  // Handle const
  if (prop.const !== undefined) {
    const constType = typeof prop.const;
    if (constType === "string") return { type: "String", nullable, schemaType: "string" };
    if (constType === "number") return { type: "int", nullable, schemaType: "integer" };
    if (constType === "boolean") return { type: "bool", nullable, schemaType: "boolean" };
  }

  // Handle array
  if (isArray || prop.type === "array") {
    return { type: "Array", nullable, schemaType: "array" };
  }

  // Handle object
  if (prop.type === "object" || prop.properties || prop.additionalProperties) {
    return { type: "Dictionary", nullable, schemaType: "dictionary" };
  }

  // Handle simple types
  const type = prop.type;
  if (type === "string" || type === undefined) return { type: "String", nullable, schemaType: "string" };
  if (type === "integer" || type === "int64" || type === "uint64") return { type: "int", nullable, schemaType: "integer" };
  if (type === "number" || type === "float" || type === "double") return { type: "float", nullable, schemaType: "number" };
  if (type === "boolean") return { type: "bool", nullable, schemaType: "boolean" };
  if (Array.isArray(type)) {
    // Prefer string over others
    if (type.includes("string")) return { type: "String", nullable, schemaType: "string" };
    if (type.includes("integer")) return { type: "int", nullable, schemaType: "integer" };
    if (type.includes("number")) return { type: "float", nullable, schemaType: "number" };
    if (type.includes("boolean")) return { type: "bool", nullable, schemaType: "boolean" };
  }

  return { type: "Variant", nullable, schemaType: "object" };
}

function extractRefName(ref: string): string {
  // Handle #/$defs/Name or #/definitions/Name
  const parts = ref.split("/");
  return parts.at(-1) ?? "";
}

export function isSimpleType(type: string | string[]): boolean {
  if (Array.isArray(type)) {
    return type.length === 1 && type[0] !== undefined && ["string", "integer", "number", "boolean"].includes(type[0]);
  }
  return ["string", "integer", "number", "boolean", "array"].includes(type);
}