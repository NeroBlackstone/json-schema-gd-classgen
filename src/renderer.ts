import { safeName } from "./constants";
import type { GdClass, GdProperty } from "./types";

/** Add ## prefix to each line of comment (GDScript doc comment) */
function comment(desc: string, indent = ""): string[] {
	return desc.split("\n").map((line) => `${indent}## ${line}`);
}

export class Renderer {
	// Store all classes for looking up defaults() parameters
	private allClasses: GdClass[] = [];

	/**
	 * Generate a default value literal for a property type.
	 * - Object type with known class: call ClassName.defaults() or new ClassName()
	 * - Dictionary type: {}
	 * - Array type: []
	 * - String type: ""
	 * - Number types: 0
	 * - Boolean type: false
	 * - Other: null
	 */
	private getTypeDefaultValue(prop: GdProperty): string {
		if (
			prop.schemaType === "object" &&
			this.allClasses.some((c) => c.name === prop.type)
		) {
			return `${prop.type}.defaults()`;
		}
		if (prop.schemaType === "dictionary") return "{}";
		if (prop.schemaType === "array") return "[]";
		if (prop.schemaType === "string") return '""';
		if (prop.schemaType === "integer" || prop.schemaType === "number")
			return "0";
		if (prop.schemaType === "boolean") return "false";
		return "null";
	}

	private hasValidation(prop: GdProperty): boolean {
		return (
			prop.minimum !== undefined ||
			prop.maximum !== undefined ||
			prop.minLength !== undefined ||
			prop.maxLength !== undefined ||
			prop.pattern !== undefined ||
			prop.enumValues !== undefined
		);
	}

	private getDefaultValue(prop: GdProperty): string | undefined {
		// For class reference ($ref) types, never assign inline
		if (prop.schemaType === "object") return undefined;

		if (prop.default !== undefined) {
			if (prop.default === null) return "null";
			if (
				(prop.default as any)?.constructor === Object &&
				Object.keys(prop.default as any).length === 0
			) {
				return "{}";
			}
			return JSON.stringify(prop.default);
		}
		// Get default value based on type
		if (prop.schemaType === "string") return '""';
		if (prop.schemaType === "integer" || prop.schemaType === "number")
			return "0";
		if (prop.schemaType === "boolean") return "false";
		if (prop.schemaType === "array") return "[]";
		if (prop.schemaType === "dictionary") return "{}";
		return undefined;
	}

	private needsSetterGuard(prop: GdProperty): boolean {
		// Non-nullable object types need null guard
		return prop.schemaType === "object" && !prop.nullable;
	}

	private isNullable(prop: GdProperty): boolean {
		return prop.nullable;
	}

	render(result: {
		mainClass: GdClass;
		innerClasses: GdClass[];
		enums: {
			name: string;
			values: { name: string; value: string | number }[];
			description?: string;
		}[];
	}): string {
		const lines: string[] = [
			"# Auto-generated from JSON Schema",
			"# DO NOT EDIT",
			"",
		];
		for (const gdEnum of result.enums) {
			lines.push(...this.renderEnum(gdEnum), "");
		}

		// Store all classes for looking up defaults() parameters
		this.allClasses = [result.mainClass, ...result.innerClasses];

		// Collect all generated class names
		const knownClasses = new Set<string>();
		knownClasses.add(result.mainClass.name);
		for (const ic of result.innerClasses) {
			knownClasses.add(ic.name);
		}

		// First pass: collect classes that have defaults() method
		const classesWithDefaults = new Set<string>();
		for (const cls of [result.mainClass, ...result.innerClasses]) {
			if (cls.properties.some((p) => p.default !== undefined)) {
				classesWithDefaults.add(cls.name);
			}
		}

		// Build params map for all classes (including inner classes)
		const defaultsNeedsParams = new Map<string, boolean>();
		for (const cls of [result.mainClass, ...result.innerClasses]) {
			if (classesWithDefaults.has(cls.name)) {
				const hasRequiredParams =
					cls.properties.filter(
						(p) => p.name !== "_meta" && p.default === undefined,
					).length > 0;
				defaultsNeedsParams.set(cls.name, hasRequiredParams);
			}
		}

		lines.push(
			...this.renderClass(
				result.mainClass,
				false,
				knownClasses,
				classesWithDefaults,
				defaultsNeedsParams,
			),
		);
		for (const gdClass of result.innerClasses) {
			lines.push(
				...this.renderClass(
					gdClass,
					true,
					knownClasses,
					classesWithDefaults,
					defaultsNeedsParams,
				),
			);
		}
		return lines.join("\n");
	}

	private renderEnum(gdEnum: {
		name: string;
		values: { name: string; value: string | number }[];
		description?: string;
	}): string[] {
		const lines: string[] = [];
		if (gdEnum.description) lines.push(...comment(gdEnum.description));
		lines.push(`enum ${gdEnum.name} {`);
		for (const val of gdEnum.values) {
			lines.push(`\t${val.name} = ${JSON.stringify(val.value)},`);
		}
		lines.push("}");
		return lines;
	}

	private renderClass(
		gdClass: GdClass,
		isInner: boolean,
		knownClasses: Set<string>,
		classesWithDefaults: Set<string>,
		defaultsNeedsParams: Map<string, boolean>,
	): string[] {
		const lines: string[] = [];
		const className = safeName(gdClass.name);
		const isReserved = isInner || className.startsWith("_");

		if (isReserved) {
			lines.push("");
			if (gdClass.description) lines.push(...comment(gdClass.description));
			lines.push(
				`class ${className}:`,
				"\textends Resource",
				"",
				"## Auto-generated properties",
			);
		} else {
			lines.push(`class_name ${className}`);
			if (gdClass.description) lines.push(...comment(gdClass.description));
			lines.push("extends Resource", "", "## Auto-generated properties");
		}

		const indent = isInner ? "\t" : "";
		for (const prop of gdClass.properties) {
			const propName = safeName(prop.name);
			if (prop.description) lines.push(...comment(prop.description, indent));
			const hasValidation = this.hasValidation(prop);
			const needsGuard = this.needsSetterGuard(prop);
			const defaultVal = this.getDefaultValue(prop);

			// Build setter if needed for validation or null guard
			if (hasValidation || needsGuard) {
				lines.push(`${indent}var ${propName}: ${prop.type}:`);
				lines.push(`${indent}\tset(value):`);
				lines.push(
					...this.renderSetter(prop, propName, `${indent}\t`, needsGuard),
				);
			} else if (defaultVal !== undefined) {
				lines.push(`${indent}var ${propName}: ${prop.type} = ${defaultVal}`);
			} else {
				lines.push(`${indent}var ${propName}: ${prop.type}`);
			}
		}

		if (gdClass.properties.length > 0) {
			lines.push(...this.renderInit(gdClass, indent));
			lines.push(
				...this.renderDefaults(
					gdClass,
					indent,
					knownClasses,
					classesWithDefaults,
					defaultsNeedsParams,
				),
			);
			lines.push(...this.renderFromDict(gdClass, indent, knownClasses));
		}
		return lines;
	}

	private renderInit(gdClass: GdClass, indent: string): string[] {
		const lines: string[] = [];
		const params = gdClass.properties.map(
			(prop) => `p_${safeName(prop.name)}: ${prop.type}`,
		);
		lines.push("", `${indent}func _init(${params.join(", ")}):`);
		for (const prop of gdClass.properties) {
			const propName = safeName(prop.name);
			lines.push(`${indent}\t${propName} = p_${propName}`);
		}
		return lines;
	}

	private renderDefaults(
		gdClass: GdClass,
		indent: string,
		knownClasses: Set<string>,
		classesWithDefaults: Set<string>,
		defaultsNeedsParams: Map<string, boolean>,
	): string[] {
		const lines: string[] = [];
		const className = safeName(gdClass.name);

		// Properties that need to be passed as parameters (no explicit default value)
		// For object types with known classes, we'll check if nested defaults() can handle it
		const needsParam = gdClass.properties.filter((prop) => {
			// Has explicit default - no param needed
			if (prop.default !== undefined) return false;

			// Object type with known class - may be handled by nested defaults()
			if (
				prop.schemaType === "object" &&
				knownClasses.has(prop.type) &&
				classesWithDefaults.has(prop.type)
			) {
				// If the nested class's defaults() needs params, we pass the object itself
				// Otherwise, we can call the nested class's defaults()
				return defaultsNeedsParams.get(prop.type) ?? true;
			}

			// No explicit default - needs param
			return true;
		});
		const needsParamNames = new Set(needsParam.map((p) => p.name));

		// Properties with explicit defaults (excluding those that need params)
		const withDefaults = gdClass.properties.filter(
			(prop) => prop.default !== undefined && !needsParamNames.has(prop.name),
		);

		// No properties with defaults and no nested defaults() - skip this method
		if (withDefaults.length === 0 && needsParam.length === 0) {
			return [];
		}

		// Params: required ones first, then optional ones that need params
		const requiredParams = gdClass.properties
			.filter((p) => p.default === undefined && !needsParamNames.has(p.name))
			.map((p) => `p_${safeName(p.name)}: ${p.type}`);
		const paramProps = [
			...gdClass.properties.filter((p) => needsParamNames.has(p.name)),
		];
		const optionalParams = paramProps.map(
			(p) => `p_${safeName(p.name)}: ${p.type}`,
		);
		const allParams = [...requiredParams, ...optionalParams];

		lines.push(
			"",
			`${indent}static func defaults(${allParams.join(", ")}) -> ${className}:`,
		);

		// Helper to generate default value for a property type
		const getDefaultForType = (schemaType: string): string => {
			switch (schemaType) {
				case "string":
					return '""';
				case "integer":
				case "number":
					return "0";
				case "boolean":
					return "false";
				case "array":
					return "[]";
				case "dictionary":
				case "object":
					return "{}";
				default:
					return "null";
			}
		};

		// Helper to get parameters for a class's defaults() call
		// Only include properties that are actually in the defaults() parameter list
		const getDefaultsArgs = (className: string): string[] => {
			// Find the class definition
			const cls = [...this.allClasses].find((c) => c.name === className);
			if (!cls) return [];

			// Determine which properties need params in this class's defaults()
			// Rule: property needs param if it has no explicit default AND can't be handled by nested defaults()
			const classNeedsParam = cls.properties.filter((p) => {
				// Has explicit default - no param needed
				if (p.default !== undefined) return false;

				// Object type with known class - check if that class's defaults() needs params
				if (
					p.schemaType === "object" &&
					knownClasses.has(p.type) &&
					classesWithDefaults.has(p.type)
				) {
					return defaultsNeedsParams.get(p.type) ?? false;
				}

				// No explicit default and not handled by nested defaults() - needs param
				return true;
			});
			const classNeedsParamNames = new Set(classNeedsParam.map((p) => p.name));

			return cls.properties
				.filter((p) => classNeedsParamNames.has(p.name))
				.map((p) => {
					// Check if property has explicit default
					if (p.default !== undefined) {
						if (p.default === null) return "null";
						if (
							(p.default as any)?.constructor === Object &&
							Object.keys(p.default as any).length === 0
						) {
							return "{}";
						}
						return JSON.stringify(p.default);
					}
					// Check if object type with known class that has defaults()
					if (
						p.schemaType === "object" &&
						knownClasses.has(p.type) &&
						classesWithDefaults.has(p.type)
					) {
						const nestedDefaultsNeedsParams =
							defaultsNeedsParams.get(p.type) ?? true;
						if (!nestedDefaultsNeedsParams) {
							const nestedDefaultsArgs = cls.properties
								.filter((np) => {
									if (np.default !== undefined) return false;
									if (
										np.schemaType === "object" &&
										knownClasses.has(np.type) &&
										classesWithDefaults.has(np.type)
									) {
										return defaultsNeedsParams.get(np.type) ?? true;
									}
									return true;
								})
								.map((np) => {
									if (np.default !== undefined) {
										if (np.default === null) return "null";
										if (
											(np.default as any)?.constructor === Object &&
											Object.keys(np.default as any).length === 0
										)
											return "{}";
										return JSON.stringify(np.default);
									}
									return `p_${safeName(np.name)}`;
								});
							return `${p.type}.defaults(${nestedDefaultsArgs.join(", ")})`;
						}
					}
					// Fall back to type-based default
					return this.getTypeDefaultValue(p);
				});
		};

		// Build the arguments for .new()
		const args = gdClass.properties.map((prop) => {
			const propName = safeName(prop.name);

			// Has explicit default - use it
			if (prop.default !== undefined) {
				if (prop.default === null) return "null";
				if (
					(prop.default as any)?.constructor === Object &&
					Object.keys(prop.default as any).length === 0
				) {
					return "{}";
				}
				return JSON.stringify(prop.default);
			}

			// No explicit default - check if this property needs to be passed as param
			if (needsParamNames.has(prop.name)) {
				// Object type with known class - may call nested defaults() or use param
				if (
					prop.schemaType === "object" &&
					knownClasses.has(prop.type) &&
					classesWithDefaults.has(prop.type)
				) {
					// Check if nested defaults() can handle this without params
					const nestedDefaultsNeedsParams =
						defaultsNeedsParams.get(prop.type) ?? true;
					if (!nestedDefaultsNeedsParams) {
						const defaultsArgs = getDefaultsArgs(prop.type);
						return `${prop.type}.defaults(${defaultsArgs.join(", ")})`;
					}
				}
				return `p_${propName}`;
			}

			// Object type with known class - call .defaults() if available, else null
			if (prop.schemaType === "object" && knownClasses.has(prop.type)) {
				if (classesWithDefaults.has(prop.type)) {
					const defaultsArgs = getDefaultsArgs(prop.type);
					return `${prop.type}.defaults(${defaultsArgs.join(", ")})`;
				}
				// Class exists but no defaults() method - pass null
				return "null";
			}

			// Should not reach here for properties with defaults, but for safety:
			return `p_${propName}`;
		});

		lines.push(`${indent}\treturn ${className}.new(${args.join(", ")})`);

		return lines;
	}

	private renderFromDict(
		gdClass: GdClass,
		indent: string,
		knownClasses: Set<string>,
	): string[] {
		const lines: string[] = [];
		const className = safeName(gdClass.name);

		lines.push(
			"",
			`${indent}static func from_dict(data: Dictionary) -> ${className}:`,
		);

		// Build the constructor arguments from the dictionary
		const args: string[] = [];
		for (const prop of gdClass.properties) {
			const propName = safeName(prop.name);
			const keyName = JSON.stringify(prop.name);

			// Check if this is a type alias (known class but has no properties)
			// Type aliases are $ref definitions that are just primitive types (no nested object structure)
			const targetClass = this.allClasses.find((c) => c.name === prop.type);
			const isTypeAlias =
				knownClasses.has(prop.type) &&
				(!targetClass || targetClass.properties.length === 0);

			// Check if data has this key
			if (isTypeAlias) {
				// Type alias - extract the value directly from dict
				// Use baseType to determine the default value
				const baseType = prop.baseType ?? targetClass?.baseType;
				let defaultVal = "null";
				if (baseType === "String") defaultVal = '""';
				else if (baseType === "int") defaultVal = "0";
				else if (baseType === "float") defaultVal = "0.0";
				else if (baseType === "bool") defaultVal = "false";

				lines.push(
					`${indent}\tvar ${propName}Val: ${prop.type} = data.get(${keyName}, ${defaultVal})`,
				);
				args.push(`${propName}Val`);
			} else if (prop.schemaType === "object" && knownClasses.has(prop.type)) {
				// Nested object - recursively call from_dict
				lines.push(`${indent}\tvar ${propName}Val: ${prop.type}`);
				lines.push(
					`${indent}\tif data.has(${keyName}) and data[${keyName}] is Dictionary:`,
				);
				lines.push(
					`${indent}\t\t${propName}Val = ${prop.type}.from_dict(data[${keyName}])`,
				);
				lines.push(`${indent}\telse:`);
				lines.push(`${indent}\t\t${propName}Val = ${prop.type}.defaults()`);
				args.push(`${propName}Val`);
			} else if (
				prop.schemaType === "array" &&
				prop.type.startsWith("Array[")
			) {
				// Array type - pass as-is
				lines.push(
					`${indent}\tvar ${propName}Val: ${prop.type} = data.get(${keyName}, [])`,
				);
				args.push(`${propName}Val`);
			} else if (prop.type === "String") {
				lines.push(
					`${indent}\tvar ${propName}Val: String = data.get(${keyName}, "")`,
				);
				args.push(`${propName}Val`);
			} else if (prop.type === "int") {
				lines.push(
					`${indent}\tvar ${propName}Val: int = data.get(${keyName}, 0)`,
				);
				args.push(`${propName}Val`);
			} else if (prop.type === "float") {
				lines.push(
					`${indent}\tvar ${propName}Val: float = data.get(${keyName}, 0.0)`,
				);
				args.push(`${propName}Val`);
			} else if (prop.type === "bool") {
				lines.push(
					`${indent}\tvar ${propName}Val: bool = data.get(${keyName}, false)`,
				);
				args.push(`${propName}Val`);
			} else if (prop.type === "Dictionary") {
				lines.push(
					`${indent}\tvar ${propName}Val: Dictionary = data.get(${keyName}, {})`,
				);
				args.push(`${propName}Val`);
			} else {
				// Variant type
				lines.push(
					`${indent}\tvar ${propName}Val: Variant = data.get(${keyName}, null)`,
				);
				args.push(`${propName}Val`);
			}
		}

		lines.push(`${indent}\treturn ${className}.new(${args.join(", ")})`);
		return lines;
	}

	private renderSetter(
		prop: GdProperty,
		propName: string,
		indent: string,
		needsGuard: boolean,
	): string[] {
		const lines: string[] = [];
		const setterIndent = `${indent}\t`;
		const contentIndent = `${indent}\t\t`;

		// Null guard for non-nullable object types
		if (needsGuard) {
			lines.push(
				`${setterIndent}if value == null:`,
				`${contentIndent}push_error("Cannot set null to non-nullable property ${propName}")`,
			);
			lines.push(`${contentIndent}return`);
		}

		// Enum validation
		if (prop.enumValues !== undefined && prop.enumValues.length > 0) {
			const validValues = prop.enumValues.filter((v) => v !== null);
			if (validValues.length > 0) {
				const enumCheck = validValues
					.map((v) => `value == ${JSON.stringify(v)}`)
					.join(" or ");
				lines.push(
					`${setterIndent}if ${enumCheck}:`,
					`${contentIndent}${propName} = value`,
					`${setterIndent}else:`,
					`${contentIndent}push_error("Invalid value for ${propName}")`,
				);
				return lines;
			}
		}

		// Range/length/pattern validation
		const checks: string[] = [];
		if (prop.minimum !== undefined) checks.push(`value < ${prop.minimum}`);
		if (prop.maximum !== undefined) checks.push(`value > ${prop.maximum}`);
		if (prop.minLength !== undefined)
			checks.push(`value.length() < ${prop.minLength}`);
		if (prop.maxLength !== undefined)
			checks.push(`value.length() > ${prop.maxLength}`);
		if (prop.pattern !== undefined) {
			const escaped = prop.pattern.replace(/\\/g, "\\\\");
			checks.push(`not value.match("${escaped}")`);
		}
		if (checks.length > 0)
			lines.push(
				`${setterIndent}if ${checks.join(" or ")}:`,
				`${contentIndent}push_error("Invalid value for ${propName}")`,
			);
		lines.push(`${setterIndent}${propName} = value`);
		return lines;
	}
}
