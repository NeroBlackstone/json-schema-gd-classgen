export interface JsonSchemaProperty {
	type?: string | string[];
	description?: string;
	format?: string;
	enum?: unknown[];
	const?: unknown;
	minimum?: number;
	maximum?: number;
	minLength?: number;
	maxLength?: number;
	pattern?: string;
	items?: JsonSchemaProperty | JsonSchemaProperty[];
	properties?: Record<string, JsonSchemaProperty>;
	required?: string[];
	additionalProperties?: boolean | JsonSchemaProperty;
	$ref?: string;
	anyOf?: JsonSchemaProperty[];
	oneOf?: JsonSchemaProperty[];
	allOf?: JsonSchemaProperty[];
	not?: JsonSchemaProperty;
	nullable?: boolean;
	default?: unknown;
}

export interface JsonSchemaDefinition {
	$id?: string;
	$schema?: string;
	title?: string;
	description?: string;
	type?: string | string[];
	properties?: Record<string, JsonSchemaProperty>;
	required?: string[];
	additionalProperties?: boolean | JsonSchemaProperty;
	$defs?: Record<string, JsonSchemaDefinition>;
	enum?: unknown[];
	anyOf?: JsonSchemaProperty[];
	oneOf?: JsonSchemaProperty[];
	allOf?: JsonSchemaProperty[];
	not?: JsonSchemaProperty;
	if?: JsonSchemaDefinition;
	then?: JsonSchemaDefinition;
	else?: JsonSchemaDefinition;
	dependentRequired?: Record<string, string[]>;
	dependentSchemas?: Record<string, JsonSchemaDefinition>;
}

export interface GdProperty {
	name: string;
	type: string;
	schemaType: string; // GDScript type hint: string, integer, number, boolean, object, array, dictionary
	baseType?: string; // For type aliases, the underlying primitive type (String, int, float, bool)
	nullable: boolean;
	required: boolean;
	description?: string;
	default?: unknown;
	minimum?: number;
	maximum?: number;
	minLength?: number;
	maxLength?: number;
	pattern?: string;
	enumValues?: unknown[];
	$ref?: string; // Track if property came from $ref (for class resolution)
}

export interface GdClass {
	name: string;
	extends?: string;
	description?: string;
	properties: GdProperty[];
	enums: GdEnum[];
	isRoot?: boolean;
	baseType?: string; // For type aliases, the underlying primitive type (String, int, float, bool)
}

export interface GdEnum {
	name: string;
	values: { name: string; value: string | number }[];
	description?: string;
}
