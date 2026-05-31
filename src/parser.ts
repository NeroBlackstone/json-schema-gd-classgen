import { capitalize, sanitizeName } from "./constants";
import { mapJsonSchemaType } from "./mappings";
import type {
	GdClass,
	GdProperty,
	JsonSchemaDefinition,
	JsonSchemaProperty,
} from "./types";

export interface ParserResult {
	mainClass: GdClass;
	innerClasses: GdClass[];
	enums: {
		name: string;
		values: { name: string; value: string | number }[];
		description?: string;
	}[];
}

export class Parser {
	private classes = new Map<string, GdClass>();
	private enums = new Map<
		string,
		{
			name: string;
			values: { name: string; value: string | number }[];
			description?: string;
		}
	>();
	private defs: Record<string, JsonSchemaDefinition> = {};
	private rootClassName = "";

	parse(schema: JsonSchemaDefinition): ParserResult {
		this.classes.clear();
		this.enums.clear();
		this.defs = schema.$defs ?? {};
		this.rootClassName = schema.title ? sanitizeName(schema.title) : "Root";

		for (const [name, def] of Object.entries(this.defs)) {
			this.processDefinition(name, def, false);
		}
		this.processDefinition(this.rootClassName, schema, true);

		const mainClass = this.classes.get(this.rootClassName);
		const innerClasses = Array.from(this.classes.values()).filter(
			(c) => c !== mainClass,
		);

		return {
			mainClass: mainClass ?? {
				name: this.rootClassName,
				properties: [],
				enums: [],
			},
			innerClasses,
			enums: Array.from(this.enums.values()),
		};
	}

	private processDefinition(
		name: string,
		def: JsonSchemaDefinition,
		isRoot: boolean,
	): void {
		const className = sanitizeName(name);
		if (this.classes.has(className)) return;

		// Check if this is a type alias (simple type with no properties)
		const isTypeAlias = def.type !== undefined && !def.properties && !def.items;

		const gdClass: GdClass = {
			name: className,
			description: def.description ?? def.title,
			properties: [],
			enums: [],
			isRoot,
			...(isTypeAlias ? { baseType: this.mapSimpleType(def.type) } : {}),
		};
		
		if (!def.properties) {
			this.classes.set(className, gdClass);
			return;
		}

		const required = new Set(def.required ?? []);
		for (const [propName, propDef] of Object.entries(def.properties)) {
			if (propDef.type === "object" && propDef.properties) {
				const nestedClassName = this.processNestedObject(
					className,
					propName,
					propDef,
				);
				gdClass.properties.push({
					name: propName,
					type: nestedClassName,
					schemaType: "object",
					nullable: false,
					required: required.has(propName),
					description: propDef.description,
				});
				continue;
			}
			gdClass.properties.push(
				this.propertyToGdProperty(propName, propDef, required.has(propName)),
			);
		}
		this.classes.set(className, gdClass);
	}

	private processNestedObject(
		parentName: string,
		propName: string,
		def: JsonSchemaDefinition,
	): string {
		const className = `${parentName}${capitalize(propName)}`;
		if (this.classes.has(className)) return className;

		const gdClass: GdClass = {
			name: className,
			description: def.description ?? def.title,
			properties: [],
			enums: [],
			isRoot: false,
		};
		if (def.properties) {
			const required = new Set(def.required ?? []);
			for (const [subPropName, subPropDef] of Object.entries(def.properties)) {
				const gdProp = this.propertyToGdProperty(
					subPropName,
					subPropDef,
					required.has(subPropName),
				);
				if (
					subPropDef.type === "object" &&
					subPropDef.properties &&
					!this.classes.has(`${className}${capitalize(subPropName)}`)
				) {
					const innerClassName = this.processNestedObject(
						className,
						subPropName,
						subPropDef,
					);
					gdProp.type = innerClassName;
				}
				gdClass.properties.push(gdProp);
			}
		}
		this.classes.set(className, gdClass);
		return className;
	}

	private propertyToGdProperty(
		name: string,
		prop: JsonSchemaProperty,
		required: boolean,
	): GdProperty {
		if (prop.type === "array" && prop.items) {
			const items = prop.items;
			let itemType: string;
			if (!Array.isArray(items) && items.$ref !== undefined) {
				itemType = sanitizeName(items.$ref.split("/").pop() ?? "Variant");
			} else if (!Array.isArray(items)) {
				itemType = items.$ref
					? mapJsonSchemaType(items).type
					: items.type
						? mapJsonSchemaType(items).type
						: "Variant";
			} else {
				itemType = "Variant";
			}
			return {
				name,
				type: itemType === "Variant" ? "Array" : `Array[${itemType}]`,
				schemaType: "array",
				nullable: false,
				required,
				description: prop.description,
				default: prop.default,
			};
		}
		const { type, nullable, schemaType, baseType } = mapJsonSchemaType(prop);
		return {
			name,
			type,
			schemaType,
			nullable,
			required,
			description: prop.description,
			default: prop.default,
			minimum: prop.minimum,
			maximum: prop.maximum,
			minLength: prop.minLength,
			maxLength: prop.maxLength,
			pattern: prop.pattern,
			enumValues: prop.enum,
			$ref: prop.$ref,
			baseType,
		};
	}

	private mapSimpleType(type: string | string[] | undefined): string {
		if (type === undefined) return "Variant";
		if (Array.isArray(type)) type = type[0];
		switch (type) {
			case "string": return "String";
			case "integer":
			case "int64":
			case "uint64": return "int";
			case "number":
			case "float":
			case "double": return "float";
			case "boolean": return "bool";
			default: return "Variant";
		}
	}
}
