export const MINIMUM_RANKED_PLATFORMS = 2;

export type PlatformsByDefinition<Definition> = ReadonlyMap<Definition, ReadonlySet<string>>;

export function platformsByDefinition<Row, Definition>(
  rows: readonly Row[],
  definitionOf: (row: Row) => Definition,
  platformOf: (row: Row) => string,
): Map<Definition, Set<string>> {
  const groups = new Map<Definition, Set<string>>();
  for (const row of rows) {
    const definition = definitionOf(row);
    groups.set(definition, (groups.get(definition) ?? new Set()).add(platformOf(row)));
  }
  return groups;
}

export function openingDefinition<Definition>(
  newestFirst: readonly Definition[],
  platforms: PlatformsByDefinition<Definition>,
): Definition | undefined {
  const sizeOf = (definition: Definition) => platforms.get(definition)?.size ?? 0;
  const largest = Math.max(0, ...newestFirst.map(sizeOf));
  return (
    newestFirst.find((definition) => {
      const size = sizeOf(definition);
      return size >= MINIMUM_RANKED_PLATFORMS && size * 2 >= largest;
    }) ?? newestFirst.find((definition) => sizeOf(definition) === largest)
  );
}
