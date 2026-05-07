export function topoSort(segments: any[], graph: Map<string, string[]>) {
  const visited = new Set<string>()
  const temp = new Set<string>()
  const result: string[] = []

    function visit(node: string) {
    if (temp.has(node)) {
        throw new Error(`Cycle detected at ${node}`)
    }

    if (visited.has(node)) return

    temp.add(node)

    const deps = graph.get(node) || []

    for (const d of deps) {
        visit(d)
    }

    temp.delete(node)
    visited.add(node)

    result.push(node)
    }

  for (const s of segments) {
    visit(s.id)
  }

  return result
}