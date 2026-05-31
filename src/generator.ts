import { Parser } from "./parser";
import { Renderer } from "./renderer";
import type {
	GdClass,
	GdEnum,
	JsonSchemaDefinition,
} from "./types";

export interface GeneratorResult {
	mainClass: GdClass;
	innerClasses: GdClass[];
	enums: GdEnum[];
}

export class Generator {
	private parser = new Parser();
	private renderer = new Renderer();

	generateStruct(schema: JsonSchemaDefinition): GeneratorResult {
		return this.parser.parse(schema);
	}

	generate(schema: JsonSchemaDefinition): string {
		const result = this.generateStruct(schema);
		return this.renderer.render(result);
	}
}

export function generate(schema: JsonSchemaDefinition): string {
	return new Generator().generate(schema);
}

export function generateStruct(schema: JsonSchemaDefinition): GeneratorResult {
	return new Generator().generateStruct(schema);
}