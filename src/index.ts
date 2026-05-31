import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { generate } from "./generator";
import type { JsonSchemaDefinition } from "./types";

interface CliOptions {
	input: string;
	output?: string;
}

function parseArgs(): CliOptions {
	const args = process.argv.slice(2);
	const options: CliOptions = { input: "" };

	for (let i = 0; i < args.length; i++) {
		if (args[i] === "-i" || args[i] === "--input") {
			options.input = args[++i] ?? "";
		} else if (args[i] === "-o" || args[i] === "--output") {
			options.output = args[++i];
		} else if (!options.input) {
			options.input = args[i] ?? "";
		}
	}

	return options;
}

async function main() {
	const options = parseArgs();

	if (!options.input) {
		console.error("Usage: bun index.ts -i <schema.json> [-o <output.gd>]");
		process.exit(1);
	}

	try {
		const schemaPath = resolve(options.input);
		const schemaContent = await readFile(schemaPath, "utf-8");
		const schema = JSON.parse(schemaContent) as JsonSchemaDefinition;

		const output = generate(schema);

		if (options.output) {
			const { writeFile } = await import("node:fs/promises");
			const outputPath = resolve(options.output);
			await mkdir(dirname(outputPath), { recursive: true });
			await writeFile(outputPath, output);
			console.log(`Generated: ${outputPath}`);
		} else {
			console.log(output);
		}
	} catch (error) {
		console.error(`Error: ${error}`);
		process.exit(1);
	}
}

main();
