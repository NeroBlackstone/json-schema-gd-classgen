import { expect, test } from "bun:test";
import { generateStruct } from "../src/generator";
import type { JsonSchemaDefinition } from "../src/types";

test("basic.json - simple object", () => {
	const schema: JsonSchemaDefinition = {
		title: "Person",
		type: "object",
		properties: {
			firstName: { type: "string" },
			lastName: { type: "string" },
			age: { type: "integer" },
		},
	};

	const result = generateStruct(schema);

	expect(result.mainClass.name).toBe("Person");
	expect(result.mainClass.properties).toHaveLength(3);
	expect(result.mainClass.properties[0].name).toBe("firstName");
	expect(result.mainClass.properties[0].type).toBe("String");
	expect(result.mainClass.properties[2].name).toBe("age");
	expect(result.mainClass.properties[2].type).toBe("int");
	expect(result.innerClasses).toHaveLength(0);
});

test("nested.json - nested object becomes inner class", () => {
	const schema: JsonSchemaDefinition = {
		title: "ComplexObject",
		type: "object",
		properties: {
			name: { type: "string" },
			age: { type: "integer" },
			address: {
				type: "object",
				properties: {
					street: { type: "string" },
					city: { type: "string" },
				},
				required: ["street", "city"],
			},
		},
		required: ["name", "age"],
	};

	const result = generateStruct(schema);

	expect(result.mainClass.name).toBe("ComplexObject");
	expect(result.mainClass.properties[2].name).toBe("address");
	expect(result.mainClass.properties[2].type).toBe("ComplexObjectAddress");
	expect(result.innerClasses).toHaveLength(1);
	expect(result.innerClasses[0].name).toBe("ComplexObjectAddress");
	expect(result.innerClasses[0].properties).toHaveLength(2);
});

test("array.json - $defs with $ref", () => {
	const schema: JsonSchemaDefinition = {
		title: "Arrays",
		type: "object",
		properties: {
			fruits: { type: "array", items: { type: "string" } },
			vegetables: { type: "array", items: { $ref: "#/$defs/veggie" } },
		},
		$defs: {
			veggie: {
				type: "object",
				properties: {
					veggieName: { type: "string" },
					veggieLike: { type: "boolean" },
				},
				required: ["veggieName", "veggieLike"],
			},
		},
	};

	const result = generateStruct(schema);

	expect(result.mainClass.name).toBe("Arrays");
	expect(result.mainClass.properties[0].type).toBe("Array[String]");
	expect(result.mainClass.properties[1].type).toBe("Array[Veggie]");
	expect(result.innerClasses).toHaveLength(1);
	expect(result.innerClasses[0].name).toBe("Veggie");
});

test("enum.json - all enums become Variant", () => {
	const schema: JsonSchemaDefinition = {
		title: "EnumeratedValues",
		type: "object",
		properties: {
			data: { enum: [42, true, "hello", null, [1, 2, 3]] },
		},
	};

	const result = generateStruct(schema);

	expect(result.mainClass.properties[0].type).toBe("Variant");
	expect(result.enums).toHaveLength(0);
});

test("required properties are not nullable", () => {
	const schema: JsonSchemaDefinition = {
		title: "Test",
		type: "object",
		properties: {
			name: { type: "string" },
			age: { type: "integer" },
		},
		required: ["name"],
	};

	const result = generateStruct(schema);

	expect(result.mainClass.properties[0].required).toBe(true);
	expect(result.mainClass.properties[1].required).toBe(false);
});

test("description is captured", () => {
	const schema: JsonSchemaDefinition = {
		title: "Person",
		type: "object",
		properties: {
			firstName: { type: "string", description: "The person's first name." },
		},
	};

	const result = generateStruct(schema);

	expect(result.mainClass.properties[0].description).toBe("The person's first name.");
});

test("array with simple items", () => {
	const schema: JsonSchemaDefinition = {
		title: "Hobbies",
		type: "object",
		properties: {
			hobbies: { type: "array", items: { type: "string" } },
		},
	};

	const result = generateStruct(schema);

	expect(result.mainClass.properties[0].type).toBe("Array[String]");
});