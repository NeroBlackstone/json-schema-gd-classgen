import { GD_BUILTIN_CLASSES, GD_KEYWORDS } from "./keywords";

export const EXTENDS_RESOURCE = "extends Resource";
export const HEADER = ["# Auto-generated from JSON Schema", "# DO NOT EDIT", ""];

/** Escape reserved keywords or builtin classes */
export function safeName(name: string): string {
	if (GD_KEYWORDS.includes(name) || GD_BUILTIN_CLASSES.has(name)) {
		return `_${name}`;
	}
	return name;
}

/** PascalCase, remove special chars */
export function sanitizeName(name: string): string {
	return name
		.replace(/\s+/g, "")
		.replace(/[^a-zA-Z0-9_]/g, "")
		.split(/[-_]/)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join("");
}

export function capitalize(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1);
}