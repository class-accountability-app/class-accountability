// A few at a time (0078). One after the other, a slow phone network or a slow
// Google answer held up everybody behind it, and a run that takes too long is
// stopped with the rest unsent. All at once would ask too much of the database.
// One that fails is logged by name and the others go on.
export async function inGroups<T>(
  items: readonly T[],
  size: number,
  run: (item: T) => Promise<void>,
  failed: (error: unknown) => void,
): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]
      try {
        await run(item)
      } catch (error) {
        failed(error)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
}
