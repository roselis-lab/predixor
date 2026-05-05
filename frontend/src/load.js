/**
 * Read YAML from disk and return parsed object.
 * Only reads the path given; no arbitrary file browsing.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import yaml from 'yaml';

export function loadYamlFromPath(filePath) {
  const absolute = resolve(process.cwd(), filePath);
  const content = readFileSync(absolute, 'utf8');
  return yaml.parse(content);
}
